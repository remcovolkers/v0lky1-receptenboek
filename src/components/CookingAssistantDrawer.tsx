import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Check,
  FileText,
  RotateCcw,
  Send,
  Settings,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import { Recipe } from '../types/recipe';
import {
  askCookingAssistant,
  AssistantChatMessage,
  CHAT_SESSION_MAX_AGE_MS,
  MAX_CHAT_TURNS,
  MAX_USER_MESSAGE_LEN,
} from '../utils/aiAssistant';
import { CookingAssistantContext } from '../utils/cookingContext';
import {
  PreviewProposalResult,
  previewRecipeProposal,
  RecipeDiffItem,
  RecipeProposal,
} from '../utils/recipeOverrides';

interface ChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  proposal?: RecipeProposal | null;
  proposalStatus?: 'pending' | 'applied' | 'dismissed';
  appliedSnapshot?: {
    targetTitle: string;
    targetVariantLabel: string | null;
    diffItems: RecipeDiffItem[];
  };
}

interface CookingAssistantDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  context: CookingAssistantContext;
  activeRecipe: Recipe;
  onOpenAiSettings: () => void;
  onOpenPrintPreview: () => void;
  onProposalApplied: (summary: string, targetRecipeId: string) => void;
  initialPrompt?: string | null;
  onConsumeInitialPrompt?: () => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

const SESSION_KEY_PREFIX = 'receptenboek:v1:assistant-chat:';

interface PersistedChatSession {
  updatedAt: number;
  turns: ChatTurn[];
}

function loadSessionTurns(recipeId: string): ChatTurn[] {
  try {
    const key = `${SESSION_KEY_PREFIX}${recipeId}`;
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    // Achterwaartse compatibiliteit met eerdere platte arrays
    if (Array.isArray(parsed)) {
      return (parsed as ChatTurn[]).slice(-MAX_CHAT_TURNS);
    }
    if (
      parsed &&
      typeof parsed === 'object' &&
      Array.isArray((parsed as PersistedChatSession).turns)
    ) {
      const session = parsed as PersistedChatSession;
      if (
        typeof session.updatedAt === 'number' &&
        Date.now() - session.updatedAt > CHAT_SESSION_MAX_AGE_MS
      ) {
        window.sessionStorage.removeItem(key);
        return [];
      }
      return session.turns.slice(-MAX_CHAT_TURNS);
    }
    return [];
  } catch {
    return [];
  }
}

function saveSessionTurns(recipeId: string, turns: ChatTurn[]): void {
  try {
    const key = `${SESSION_KEY_PREFIX}${recipeId}`;
    if (turns.length === 0) {
      window.sessionStorage.removeItem(key);
    } else {
      const payload: PersistedChatSession = {
        updatedAt: Date.now(),
        turns: turns.slice(-MAX_CHAT_TURNS),
      };
      window.sessionStorage.setItem(key, JSON.stringify(payload));
    }
  } catch {
    // Negeer sessionStorage-fouten
  }
}

export function CookingAssistantDrawer({
  isOpen,
  onClose,
  context,
  activeRecipe,
  onOpenAiSettings,
  onOpenPrintPreview,
  onProposalApplied,
  initialPrompt,
  onConsumeInitialPrompt,
  returnFocusRef,
}: CookingAssistantDrawerProps) {
  const {
    aiConfig,
    isAiConfigured,
    getEffectiveRecipeById,
    getBaseRecipeById,
    applyRecipeProposalOverride,
  } = usePantry();

  const [turns, setTurns] = useState<ChatTurn[]>(() =>
    loadSessionTurns(activeRecipe.id)
  );
  const [quickReplies, setQuickReplies] = useState<string[]>([]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorState, setErrorState] = useState<{
    message: string;
    canOpenSettings: boolean;
    retryable: boolean;
  } | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(
    () => typeof navigator === 'undefined' || navigator.onLine !== false
  );

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);

  const isCoarsePointer =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    setTurns(loadSessionTurns(activeRecipe.id));
    setQuickReplies([]);
    setErrorState(null);
    setInputValue('');
  }, [activeRecipe.id]);

  useEffect(() => {
    saveSessionTurns(activeRecipe.id, turns);
  }, [activeRecipe.id, turns]);

  useEffect(() => {
    if (!isOpen) {
      abortRef.current?.abort();
      abortRef.current = null;
      setIsLoading(false);
      return;
    }
    if (initialPrompt && initialPrompt.trim().length > 0) {
      setInputValue(initialPrompt.trimStart());
      onConsumeInitialPrompt?.();
    }
  }, [isOpen, initialPrompt, onConsumeInitialPrompt]);

  useEffect(() => {
    if (!isOpen) return;
    isNearBottomRef.current = true;
    const el = scrollAreaRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [isOpen, turns, isLoading, errorState]);

  useEffect(() => {
    if (!isOpen) return;
    const el = scrollAreaRef.current;
    if (!el) return;

    const handleScroll = () => {
      const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
      isNearBottomRef.current = distFromBottom < 80;
    };
    el.addEventListener('scroll', handleScroll, { passive: true });

    const vv = typeof window !== 'undefined' ? window.visualViewport : null;
    let rafId: number | null = null;
    const keepAnchored = () => {
      if (!isNearBottomRef.current) return;
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        const area = scrollAreaRef.current;
        if (area && isNearBottomRef.current) {
          area.scrollTop = area.scrollHeight;
        }
      });
    };
    vv?.addEventListener('resize', keepAnchored);
    window.addEventListener('resize', keepAnchored);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      el.removeEventListener('scroll', handleScroll);
      vv?.removeEventListener('resize', keepAnchored);
      window.removeEventListener('resize', keepAnchored);
    };
  }, [isOpen]);

  useDialogFocusTrap({
    isOpen,
    onClose,
    dialogRef,
    initialFocusRef:
      !isCoarsePointer && isAiConfigured ? inputRef : closeButtonRef,
    returnFocusRef,
  });

  const evaluateProposal = (proposal: RecipeProposal): {
    targetTitle: string;
    targetVariantLabel: string | null;
    preview: PreviewProposalResult;
  } | null => {
    const targetEffective = getEffectiveRecipeById(proposal.targetRecipeId);
    const targetBase = getBaseRecipeById(proposal.targetRecipeId);
    if (!targetEffective || !targetBase) return null;
    const preview = previewRecipeProposal(
      targetEffective,
      targetBase,
      proposal,
      context.personen
    );
    const variantOpt =
      preview.targetVariantId && targetEffective.varianten
        ? targetEffective.varianten.opties.find(
            (o) => o.id === preview.targetVariantId
          )
        : null;
    return {
      targetTitle: targetEffective.titel,
      targetVariantLabel: variantOpt?.label ?? null,
      preview,
    };
  };

  const sendMessagesToGemini = async (nextTurns: ChatTurn[]) => {
    if (!isAiConfigured) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setErrorState(null);
    setQuickReplies([]);

    let lastPendingProposalIdx = -1;
    for (let i = nextTurns.length - 1; i >= 0; i--) {
      if (
        nextTurns[i].role === 'model' &&
        nextTurns[i].proposal &&
        nextTurns[i].proposalStatus === 'pending'
      ) {
        lastPendingProposalIdx = i;
        break;
      }
    }

    const apiMessages: AssistantChatMessage[] = nextTurns.map((t, idx) => {
      if (t.role !== 'model' || !t.proposal) {
        return { role: t.role, text: t.text };
      }
      if (idx === lastPendingProposalIdx) {
        return {
          role: t.role,
          text: `${t.text}\n\n[Laatste openstaande receptvoorstel JSON: ${JSON.stringify(
            t.proposal
          )}]`,
        };
      }
      const statusText =
        t.proposalStatus === 'applied'
          ? 'toegepast'
          : t.proposalStatus === 'dismissed'
          ? 'genegeerd'
          : 'bekeken';
      return {
        role: t.role,
        text: `${t.text}\n\n[Eerder voorstel (${statusText}): ${t.proposal.summary}]`,
      };
    });

    const result = await askCookingAssistant({
      config: aiConfig,
      context,
      messages: apiMessages,
      signal: controller.signal,
    });

    if (controller.signal.aborted) return;
    setIsLoading(false);

    if (!result.ok) {
      if (result.code === 'aborted') return;
      setErrorState({
        message: result.message,
        canOpenSettings:
          result.code === 'unauthorized' ||
          result.code === 'forbidden' ||
          result.code === 'not_configured',
        retryable: result.retryable,
      });
      return;
    }

    const modelTurn: ChatTurn = {
      id: `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'model',
      text: result.reply,
      proposal: result.recipeProposal,
      proposalStatus: result.recipeProposal ? 'pending' : undefined,
    };
    setTurns((prev) => [...prev, modelTurn].slice(-MAX_CHAT_TURNS));
    setQuickReplies(result.quickReplies);
  };

  const handleSendText = async (rawText: string) => {
    const clean = rawText.trim().slice(0, MAX_USER_MESSAGE_LEN);
    if (!clean || isLoading || !isAiConfigured) return;

    const userTurn: ChatTurn = {
      id: `u-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: clean,
    };
    const nextTurns = [...turns, userTurn].slice(-MAX_CHAT_TURNS);
    setTurns(nextTurns);
    setInputValue('');
    await sendMessagesToGemini(nextTurns);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void handleSendText(inputValue);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void handleSendText(inputValue);
    }
  };

  const handleResetChat = () => {
    abortRef.current?.abort();
    setIsLoading(false);
    setTurns([]);
    setQuickReplies([]);
    setErrorState(null);
    setInputValue('');
  };

  const handleApplyProposal = (
    turnId: string,
    proposal: RecipeProposal,
    evaluated: {
      targetTitle: string;
      targetVariantLabel: string | null;
      preview: PreviewProposalResult;
    }
  ) => {
    if (!evaluated.preview.ok) return;
    const res = applyRecipeProposalOverride(
      proposal.targetRecipeId,
      evaluated.preview,
      proposal.summary
    );
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turnId
          ? {
              ...t,
              proposalStatus: 'applied',
              appliedSnapshot: {
                targetTitle: evaluated.targetTitle,
                targetVariantLabel: evaluated.targetVariantLabel,
                diffItems: evaluated.preview.diffItems,
              },
            }
          : t
      )
    );
    onProposalApplied(res.summary, proposal.targetRecipeId);
  };

  const handleDismissProposal = (turnId: string) => {
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turnId ? { ...t, proposalStatus: 'dismissed' } : t
      )
    );
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="drawer-panel assistant-drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cooking-assistant-title"
        tabIndex={-1}
      >
        <div className="drawer-header">
          <div className="drawer-title-group">
            <h2 id="cooking-assistant-title" className="assistant-drawer-title">
              <Sparkles size={18} aria-hidden="true" />
              <span>Kookassistent</span>
            </h2>
            <span className="drawer-subtitle">{context.subtitle}</span>
          </div>
          <div className="drawer-header-actions">
            {turns.length > 0 && (
              <button
                type="button"
                className="icon-action-btn"
                onClick={handleResetChat}
                aria-label="Start nieuw gesprek"
                title="Nieuw gesprek"
              >
                <RotateCcw size={18} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              className="icon-action-btn"
              onClick={() => {
                onClose();
                onOpenAiSettings();
              }}
              aria-label="Kookassistent instellingen"
              title="AI-instellingen & sleutel"
            >
              <Settings size={18} aria-hidden="true" />
            </button>
            <button
              ref={closeButtonRef}
              type="button"
              className="icon-action-btn"
              onClick={onClose}
              aria-label="Sluit kookassistent"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div
          ref={scrollAreaRef}
          className="drawer-body assistant-drawer-body"
          tabIndex={0}
          role="region"
          aria-label="Gesprek met kookassistent"
        >
          {!isAiConfigured ? (
            <div className="assistant-setup-card">
              <div className="assistant-setup-badge">
                <Sparkles size={16} aria-hidden="true" />
                <span>Nog één keer instellen</span>
              </div>
              <h3>Directe kookhulp in elk recept</h3>
              <p>
                Koppel je eigen <strong>Gemini Auth Key</strong> (zonder eigen
                server) om midden in het recept vragen te stellen, vervangers uit je
                voorraadkast te vinden en stappen blijvend aan te passen.
              </p>
              <p className="assistant-setup-context-note">
                Huidige context klaar: <strong>{context.mealTitle}</strong> (
                {context.subtitle}).
              </p>
              <button
                type="button"
                className="btn btn-primary assistant-setup-cta"
                onClick={() => {
                  onClose();
                  onOpenAiSettings();
                }}
              >
                <Settings size={17} aria-hidden="true" />
                <span>Kookassistent instellen</span>
              </button>
              <p className="assistant-offline-tip">
                Liever offline of zonder AI? Onderaan het recept kun je altijd
                handmatig een persoonlijke kooknotitie opslaan.
              </p>
            </div>
          ) : (
            <>
              <div className="assistant-context-card">
                <p className="assistant-context-line">
                  Ik kijk mee met <strong>{context.mealTitle}</strong> (
                  {context.personen} pers. · Voorraad {context.kitchenName} ·{' '}
                  {context.phaseLabel}).
                </p>
                {context.currentStep && (
                  <p className="assistant-context-step">
                    Huidige stap {context.currentStep.stap}:{' '}
                    <strong>{context.currentStep.titel}</strong>
                  </p>
                )}
              </div>

              {!isOnline && (
                <div className="status-banner status-banner--warn" role="status">
                  Je bent offline — live kookhulp werkt zodra je weer bereik hebt.
                  Je opgeslagen aanpassingen en kooknotities blijven gewoon werken.
                </div>
              )}

              {turns.length === 0 && (
                <div className="assistant-starter-block">
                  <p className="assistant-starter-label">Snel starten:</p>
                  <div className="assistant-chips-row">
                    {context.starterChips.map((chip) => (
                      <button
                        key={chip.id}
                        type="button"
                        className="assistant-chip-btn"
                        disabled={isLoading || !isOnline}
                        onClick={() => void handleSendText(chip.prompt)}
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {turns.length > 0 && (
                <ul className="assistant-message-list" aria-live="polite">
                  {turns.map((turn) => {
                    const evaluated =
                      turn.role === 'model' &&
                      turn.proposal &&
                      turn.proposalStatus !== 'applied'
                        ? evaluateProposal(turn.proposal)
                        : null;
                    const displayTargetTitle =
                      turn.appliedSnapshot?.targetTitle ?? evaluated?.targetTitle;
                    const displayVariantLabel =
                      turn.appliedSnapshot?.targetVariantLabel ??
                      evaluated?.targetVariantLabel ??
                      null;
                    const displayDiffItems =
                      turn.appliedSnapshot?.diffItems ??
                      evaluated?.preview.diffItems ??
                      [];
                    const showProposalCard =
                      turn.role === 'model' &&
                      Boolean(turn.proposal) &&
                      Boolean(displayTargetTitle);

                    return (
                      <li
                        key={turn.id}
                        className={`assistant-msg assistant-msg--${turn.role}`}
                      >
                        <div className="assistant-bubble">{turn.text}</div>

                        {showProposalCard && turn.proposal && (
                          <div
                            className={`assistant-proposal-card${
                              turn.proposalStatus === 'applied'
                                ? ' assistant-proposal-card--applied'
                                : turn.proposalStatus === 'dismissed'
                                ? ' assistant-proposal-card--dismissed'
                                : ''
                            }`}
                          >
                            <div className="assistant-proposal-head">
                              <span className="assistant-proposal-kicker">
                                Voorstel voor {displayTargetTitle}
                                {displayVariantLabel
                                  ? ` (${displayVariantLabel})`
                                  : ''}
                              </span>
                              <strong className="assistant-proposal-summary">
                                {turn.proposal.summary}
                              </strong>
                            </div>

                            {displayDiffItems.length > 0 && (
                              <ul className="assistant-diff-list">
                                {displayDiffItems.map((diff, idx) => (
                                  <li key={idx} className="assistant-diff-item">
                                    <span className="assistant-diff-label">
                                      {diff.label}
                                    </span>
                                    {diff.before && (
                                      <p className="assistant-diff-before">
                                        <span className="sr-only">Was: </span>
                                        {diff.before}
                                      </p>
                                    )}
                                    {diff.after && (
                                      <p className="assistant-diff-after">
                                        <span className="sr-only">Wordt: </span>
                                        {diff.after}
                                      </p>
                                    )}
                                    {diff.scaledHint && (
                                      <p className="assistant-diff-scaled">
                                        {diff.scaledHint}
                                      </p>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            )}

                            {turn.proposalStatus !== 'applied' && evaluated && (
                              <>
                                {evaluated.preview.ok ? (
                                  <p className="assistant-validation-ok">
                                    <Check size={14} aria-hidden="true" />
                                    <span>Voldoet aan recept- &amp; schaalregels</span>
                                  </p>
                                ) : (
                                  <div
                                    className="assistant-validation-errors"
                                    role="alert"
                                  >
                                    <p className="assistant-validation-err-title">
                                      <AlertCircle size={15} aria-hidden="true" />
                                      <span>Voorstel geblokkeerd (receptregels):</span>
                                    </p>
                                    <ul>
                                      {evaluated.preview.errors.map((err, i) => (
                                        <li key={i}>{err}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}

                                {evaluated.preview.warnings.length > 0 && (
                                  <div className="assistant-validation-warn">
                                    {evaluated.preview.warnings.map((w, i) => (
                                      <p key={i}>{w}</p>
                                    ))}
                                    <button
                                      type="button"
                                      className="btn btn-outline btn-compact assistant-a4-link"
                                      onClick={() => {
                                        onClose();
                                        onOpenPrintPreview();
                                      }}
                                    >
                                      <FileText size={14} aria-hidden="true" />
                                      <span>Controleer A4-voorbeeld</span>
                                    </button>
                                  </div>
                                )}
                              </>
                            )}

                            {turn.proposalStatus === 'applied' ? (
                              <p className="assistant-proposal-done">
                                <Check size={15} aria-hidden="true" />
                                <span>
                                  Toegepast op het recept (uitproberen actief —
                                  zichtbaar met &ldquo;Toon origineel&rdquo;)
                                </span>
                              </p>
                            ) : turn.proposalStatus === 'dismissed' ? (
                              <p className="assistant-proposal-muted">
                                Voorstel genegeerd.
                              </p>
                            ) : evaluated?.preview.ok ? (
                              <div className="assistant-proposal-actions">
                                <button
                                  type="button"
                                  className="btn btn-primary"
                                  onClick={() =>
                                    handleApplyProposal(
                                      turn.id,
                                      turn.proposal!,
                                      evaluated
                                    )
                                  }
                                >
                                  <Check size={16} aria-hidden="true" />
                                  <span>
                                    {evaluated.preview.hasBodyChanges
                                      ? 'Pas aan om uit te proberen'
                                      : 'Sla kooknotitie op'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline"
                                  onClick={() => {
                                    setInputValue('Pas het voorstel iets aan: ');
                                    inputRef.current?.focus();
                                  }}
                                >
                                  Bijsturen
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline"
                                  onClick={() => handleDismissProposal(turn.id)}
                                >
                                  Negeer
                                </button>
                              </div>
                            ) : evaluated ? (
                              <div className="assistant-proposal-actions">
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  disabled={isLoading}
                                  onClick={() =>
                                    void handleSendText(
                                      `Herstel je receptvoorstel zodat het voldoet aan de regels. Foutmelding: ${evaluated.preview.errors.join(
                                        ' '
                                      )}`
                                    )
                                  }
                                >
                                  <Wrench size={15} aria-hidden="true" />
                                  <span>Laat assistent herstellen</span>
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline"
                                  onClick={() => handleDismissProposal(turn.id)}
                                >
                                  Negeer
                                </button>
                              </div>
                            ) : null}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {isLoading && (
                <div className="assistant-loading-box" role="status" aria-live="polite">
                  <span>Kookassistent denkt mee…</span>
                  <button
                    type="button"
                    className="btn btn-outline btn-compact assistant-cancel-btn"
                    onClick={() => {
                      abortRef.current?.abort();
                      setIsLoading(false);
                    }}
                  >
                    Annuleren
                  </button>
                </div>
              )}

              {errorState && (
                <div className="status-banner status-banner--error" role="alert">
                  <div className="sync-error-row">
                    <AlertCircle size={17} aria-hidden="true" />
                    <span>{errorState.message}</span>
                  </div>
                  <div className="assistant-error-actions">
                    {errorState.retryable && turns.length > 0 && (
                      <button
                        type="button"
                        className="btn btn-outline btn-compact"
                        onClick={() => void sendMessagesToGemini(turns)}
                      >
                        Opnieuw proberen
                      </button>
                    )}
                    {errorState.canOpenSettings && (
                      <button
                        type="button"
                        className="btn btn-outline btn-compact"
                        onClick={() => {
                          onClose();
                          onOpenAiSettings();
                        }}
                      >
                        Sleutel controleren
                      </button>
                    )}
                  </div>
                </div>
              )}

              {!isLoading && quickReplies.length > 0 && (
                <div
                  className="assistant-chips-row assistant-chips-row--replies"
                  aria-label="Snelle vervolgopties"
                >
                  {quickReplies.map((reply) => (
                    <button
                      key={reply}
                      type="button"
                      className="assistant-chip-btn"
                      disabled={!isOnline}
                      onClick={() => void handleSendText(reply)}
                    >
                      {reply}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {isAiConfigured && (
          <form
            className="drawer-footer assistant-composer"
            onSubmit={handleSubmit}
          >
            <label htmlFor="cooking-assistant-input" className="sr-only">
              Stel een vraag aan de kookassistent
            </label>
            <textarea
              ref={inputRef}
              id="cooking-assistant-input"
              className="assistant-textarea"
              rows={2}
              maxLength={MAX_USER_MESSAGE_LEN}
              placeholder="Bijv. saus is te dun, vervanger voor room, of pas stap 2 blijvend aan…"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={isLoading || !isOnline}
            />
            <button
              type="submit"
              className="btn btn-primary assistant-send-btn"
              disabled={
                isLoading || !isOnline || inputValue.trim().length === 0
              }
              aria-label="Verstuur vraag aan kookassistent"
            >
              <Send size={18} aria-hidden="true" />
              <span className="assistant-send-label">Verstuur</span>
            </button>
          </form>
        )}
      </div>
    </div>,
    document.body
  );
}
