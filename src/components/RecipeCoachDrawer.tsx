import { FormEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Check,
  ChevronDown,
  Plus,
  RotateCcw,
  Send,
  Settings,
  ShoppingBasket,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import { Recipe } from '../types/recipe';
import {
  askRecipeCoach,
  AssistantChatMessage,
  CHAT_SESSION_MAX_AGE_MS,
  MAX_CHAT_TURNS,
  MAX_USER_MESSAGE_LEN,
  RecipeCoachContext,
} from '../utils/aiAssistant';
import { validateFullRecipe } from '../utils/recipeValidation';
import { formatGroceryDisplay } from '../utils/scaling';
import { formatOverviewCostDisplay, getRecipeOverviewMetrics } from '../utils/variants';

interface CoachChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  newRecipe?: Recipe | null;
  recipeStatus?: 'pending' | 'saved' | 'dismissed';
  savedRecipeId?: string;
  savedRecipeTitle?: string;
}

interface PersistedCoachSession {
  updatedAt: number;
  turns: CoachChatTurn[];
}

const COACH_SESSION_KEY = 'receptenboek:v1:recipe-coach-chat';

function loadCoachSessionTurns(): CoachChatTurn[] {
  try {
    const raw = window.sessionStorage.getItem(COACH_SESSION_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return (parsed as CoachChatTurn[]).slice(-MAX_CHAT_TURNS);
    }
    if (
      parsed &&
      typeof parsed === 'object' &&
      Array.isArray((parsed as PersistedCoachSession).turns)
    ) {
      const session = parsed as PersistedCoachSession;
      if (
        typeof session.updatedAt === 'number' &&
        Date.now() - session.updatedAt > CHAT_SESSION_MAX_AGE_MS
      ) {
        window.sessionStorage.removeItem(COACH_SESSION_KEY);
        return [];
      }
      return session.turns.slice(-MAX_CHAT_TURNS);
    }
    return [];
  } catch {
    return [];
  }
}

function saveCoachSessionTurns(turns: CoachChatTurn[]): void {
  try {
    if (turns.length === 0) {
      window.sessionStorage.removeItem(COACH_SESSION_KEY);
    } else {
      const payload: PersistedCoachSession = {
        updatedAt: Date.now(),
        turns: turns.slice(-MAX_CHAT_TURNS),
      };
      window.sessionStorage.setItem(COACH_SESSION_KEY, JSON.stringify(payload));
    }
  } catch {
    // Negeer sessionStorage-fouten
  }
}

interface CoachStarterChip {
  id: string;
  label: string;
  prompt: string;
}

export function RecipeCoachDrawer() {
  const navigate = useNavigate();
  const {
    isCoachOpen,
    coachOptions,
    coachReturnFocusRef,
    closeRecipeCoach,
    openPantryDrawer,
    effectiveRecipes,
    getEffectiveRecipeById,
    catalog,
    activePantryIds,
    activeKitchen,
    aiConfig,
    isAiConfigured,
    syncConfig,
    addCustomRecipe,
    toggleRecipeOnShoppingList,
    isRecipeOnShoppingList,
  } = usePantry();

  const [turns, setTurns] = useState<CoachChatTurn[]>(() =>
    loadCoachSessionTurns()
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
    saveCoachSessionTurns(turns);
  }, [turns]);

  useEffect(() => {
    if (!isCoachOpen) {
      abortRef.current?.abort();
      abortRef.current = null;
      setIsLoading(false);
      return;
    }
    const seedPrompt =
      coachOptions?.initialPrompt?.trim() ||
      (coachOptions?.seedSearchQuery?.trim()
        ? `Bedenk een lekker recept voor ${coachOptions.seedSearchQuery.trim()}`
        : '');
    if (seedPrompt) {
      setInputValue(seedPrompt);
    }
  }, [isCoachOpen, coachOptions]);

  useEffect(() => {
    if (!isCoachOpen) return;
    isNearBottomRef.current = true;
    const el = scrollAreaRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [isCoachOpen, turns, isLoading, errorState]);

  useEffect(() => {
    if (!isCoachOpen) return;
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
  }, [isCoachOpen]);

  useDialogFocusTrap({
    isOpen: isCoachOpen,
    onClose: closeRecipeCoach,
    dialogRef,
    initialFocusRef:
      !isCoarsePointer && isAiConfigured ? inputRef : closeButtonRef,
    returnFocusRef: coachReturnFocusRef,
  });

  const preferredCategory = coachOptions?.preferredCategory ?? null;
  const preferredCuisine = coachOptions?.preferredCuisine ?? null;
  const seedSearchQuery = coachOptions?.seedSearchQuery?.trim() || null;

  const inPantryLabels = useMemo(() => {
    const labels: string[] = [];
    for (const id of activePantryIds) {
      const item = catalog.byId.get(id);
      if (item) {
        labels.push(item.label);
      }
    }
    return labels.sort((a, b) => a.localeCompare(b, 'nl'));
  }, [activePantryIds, catalog]);

  const coachContext = useMemo<RecipeCoachContext>(
    () => ({
      kitchenName: activeKitchen.name,
      inPantryLabels,
      existingRecipeTitles: effectiveRecipes.map((r) => r.titel),
      preferredCategory,
      preferredCuisine,
      seedSearchQuery,
    }),
    [
      activeKitchen.name,
      inPantryLabels,
      effectiveRecipes,
      preferredCategory,
      preferredCuisine,
      seedSearchQuery,
    ]
  );

  const starterChips = useMemo<CoachStarterChip[]>(() => {
    if (preferredCategory) {
      return [
        {
          id: 'cat-ideas',
          label: `3 ideeën voor ${preferredCategory}`,
          prompt: `Geef 3 concrete, verschillende voorstellen binnen de categorie ${preferredCategory} die goed aansluiten bij mijn voorraadkast.`,
        },
        {
          id: 'cat-pantry',
          label: 'Koken met mijn voorraad',
          prompt: `Wat kan ik maken in de categorie ${preferredCategory} met zo min mogelijk extra boodschappen uit mijn voorraadkast?`,
        },
        {
          id: 'cat-quick',
          label: 'Snel klaar (< 30 min)',
          prompt: `Geef 3 snelle doordeweekse ideeën (effort Laag, binnen 30 min) voor ${preferredCategory}.`,
        },
      ];
    }
    if (preferredCuisine) {
      return [
        {
          id: 'cuisine-ideas',
          label: `3 ideeën (${preferredCuisine})`,
          prompt: `Geef 3 smaakvolle voorstellen uit de ${preferredCuisine} keuken vanaf de basis, passend bij mijn voorraadkast.`,
        },
        {
          id: 'cuisine-pantry',
          label: 'Koken met mijn voorraad',
          prompt: `Welke gerechten uit de ${preferredCuisine} keuken kan ik maken met zo min mogelijk extra boodschappen?`,
        },
        {
          id: 'cuisine-quick',
          label: 'Snel doordeweeks (< 30 min)',
          prompt: `Geef 3 snelle doordeweekse ideeën (effort Laag) uit de ${preferredCuisine} keuken.`,
        },
      ];
    }
    if (seedSearchQuery) {
      return [
        {
          id: 'seed-ideas',
          label: `3 ideeën met "${seedSearchQuery}"`,
          prompt: `Geef 3 verschillende gerechtvoorstellen rond "${seedSearchQuery}" (verspreid over effort levels) met geschatte extra kosten.`,
        },
        {
          id: 'seed-direct',
          label: `Schrijf direct "${seedSearchQuery}" uit`,
          prompt: `Werk direct een volledig, smaakvol recept vanaf de basis uit voor "${seedSearchQuery}" zodat ik het meteen kan toevoegen aan mijn receptenboek.`,
        },
        {
          id: 'pantry-ideas',
          label: 'Koken met mijn voorraad',
          prompt:
            'Geef 3 concrete gerechtvoorstellen op basis van wat ik nu op voorraad heb, met lage extra boodschappenkosten.',
        },
      ];
    }
    return [
      {
        id: 'pantry',
        label: 'Koken met mijn voorraad',
        prompt:
          'Wat kan ik lekker koken met wat ik nu in mijn voorraadkast heb? Geef 3 concrete voorstellen met zo min mogelijk extra boodschappen.',
      },
      {
        id: 'weeknight',
        label: 'Snel doordeweeks (< 25 min)',
        prompt:
          'Geef 3 smaakvolle, snelle doordeweekse gerechten (effort Laag, max 25-30 min, weinig afwas).',
      },
      {
        id: 'weekend',
        label: 'Weekend / goed uitpakken',
        prompt:
          'Geef 3 echte weekendgerechten waar ik even voor mag uitpakken (effort Gemiddeld of Hoog, vanaf de basis).',
      },
    ];
  }, [preferredCategory, preferredCuisine, seedSearchQuery]);

  const subtitleText = preferredCategory
    ? `${preferredCategory} · Voorraad ${activeKitchen.name}`
    : preferredCuisine
    ? `${preferredCuisine} · Voorraad ${activeKitchen.name}`
    : `Nieuwe gerechten · Voorraad ${activeKitchen.name}`;

  const sendMessagesToCoach = async (nextTurns: CoachChatTurn[]) => {
    if (!isAiConfigured) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setErrorState(null);
    setQuickReplies([]);

    let lastPendingRecipeIdx = -1;
    for (let i = nextTurns.length - 1; i >= 0; i--) {
      if (
        nextTurns[i].role === 'model' &&
        nextTurns[i].newRecipe &&
        nextTurns[i].recipeStatus === 'pending'
      ) {
        lastPendingRecipeIdx = i;
        break;
      }
    }

    const apiMessages: AssistantChatMessage[] = nextTurns.map((t, idx) => {
      if (t.role !== 'model' || !t.newRecipe) {
        return { role: t.role, text: t.text };
      }
      if (idx === lastPendingRecipeIdx) {
        return {
          role: t.role,
          text: `${t.text}\n\n[Laatste openstaande receptvoorstel JSON: ${JSON.stringify(
            t.newRecipe
          )}]`,
        };
      }
      const statusText =
        t.recipeStatus === 'saved'
          ? 'toegevoegd aan receptenboek'
          : t.recipeStatus === 'dismissed'
          ? 'genegeerd'
          : 'bekeken';
      return {
        role: t.role,
        text: `${t.text}\n\n[Eerder voorgesteld recept (${statusText}): ${t.newRecipe.titel} (${t.newRecipe.categorie})]`,
      };
    });

    const result = await askRecipeCoach({
      config: aiConfig,
      context: coachContext,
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

    const modelTurn: CoachChatTurn = {
      id: `cm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'model',
      text: result.reply,
      newRecipe: result.newRecipe,
      recipeStatus: result.newRecipe ? 'pending' : undefined,
    };
    setTurns((prev) => [...prev, modelTurn].slice(-MAX_CHAT_TURNS));
    setQuickReplies(result.quickReplies);
  };

  const handleSendText = async (rawText: string) => {
    const clean = rawText.trim().slice(0, MAX_USER_MESSAGE_LEN);
    if (!clean || isLoading || !isAiConfigured) return;

    const userTurn: CoachChatTurn = {
      id: `cu-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      role: 'user',
      text: clean,
    };
    const nextTurns = [...turns, userTurn].slice(-MAX_CHAT_TURNS);
    setTurns(nextTurns);
    setInputValue('');
    await sendMessagesToCoach(nextTurns);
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

  const handleSaveRecipe = (turnId: string, draftRecipe: Recipe) => {
    const validation = validateFullRecipe(draftRecipe);
    if (!validation.valid) return;
    const saved = addCustomRecipe(draftRecipe, { source: 'kookcoach' });
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turnId
          ? {
              ...t,
              recipeStatus: 'saved',
              savedRecipeId: saved.id,
              savedRecipeTitle: saved.titel,
            }
          : t
      )
    );
  };

  const handleDismissRecipe = (turnId: string) => {
    setTurns((prev) =>
      prev.map((t) =>
        t.id === turnId ? { ...t, recipeStatus: 'dismissed' } : t
      )
    );
  };

  if (!isCoachOpen) return null;

  return createPortal(
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          closeRecipeCoach();
        }
      }}
    >
      <div
        ref={dialogRef}
        className="drawer-panel assistant-drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="recipe-coach-title"
        tabIndex={-1}
      >
        <div className="drawer-header">
          <div className="drawer-title-group">
            <h2 id="recipe-coach-title" className="assistant-drawer-title">
              <Sparkles size={18} aria-hidden="true" />
              <span>Kookcoach</span>
            </h2>
            <span className="drawer-subtitle">{subtitleText}</span>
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
                closeRecipeCoach();
                openPantryDrawer({ initialView: 'ai' });
              }}
              aria-label="Kookcoach instellingen"
              title="AI-instellingen & sleutel"
            >
              <Settings size={18} aria-hidden="true" />
            </button>
            <button
              ref={closeButtonRef}
              type="button"
              className="icon-action-btn"
              onClick={closeRecipeCoach}
              aria-label="Sluit kookcoach"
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
          aria-label="Gesprek met kookcoach"
        >
          {!isAiConfigured ? (
            <div className="assistant-setup-card">
              <div className="assistant-setup-badge">
                <Sparkles size={16} aria-hidden="true" />
                <span>Nog één keer instellen</span>
              </div>
              <h3>Samen nieuwe gerechten bedenken</h3>
              <p>
                Koppel je eigen <strong>Gemini Auth Key</strong> (zonder eigen
                server) om met de Kookcoach te sparren op basis van je voorraad
                en gekozen gerechten met 1 tik op te slaan in je receptenboek.
              </p>
              <p className="assistant-setup-context-note">
                Actieve voorraadkast: <strong>{activeKitchen.name}</strong> (
                {inPantryLabels.length} producten op voorraad).
              </p>
              <button
                type="button"
                className="btn btn-primary assistant-setup-cta"
                onClick={() => {
                  closeRecipeCoach();
                  openPantryDrawer({ initialView: 'ai' });
                }}
              >
                <Settings size={17} aria-hidden="true" />
                <span>Kookcoach instellen</span>
              </button>
            </div>
          ) : (
            <>
              <div className="assistant-context-card">
                <p className="assistant-context-line">
                  Ik denk mee met voorraad <strong>{activeKitchen.name}</strong>{' '}
                  ({inPantryLabels.length} producten in huis
                  {preferredCategory
                    ? ` · focus: ${preferredCategory}`
                    : preferredCuisine
                    ? ` · keuken: ${preferredCuisine}`
                    : ''}
                  ).
                </p>
                <p className="assistant-context-step">
                  We sparren eerst; zeg wanneer een idee je aanspreekt, dan
                  schrijf ik het volledige recept uit om op te slaan.
                </p>
              </div>

              {!isOnline && (
                <div className="status-banner status-banner--warn" role="status">
                  Je bent offline — nieuwe recepten bedenken werkt zodra je
                  weer verbinding hebt.
                </div>
              )}

              {turns.length === 0 && (
                <div className="assistant-starter-block">
                  <p className="assistant-starter-label">Snel starten:</p>
                  <div className="assistant-chips-row">
                    {starterChips.map((chip) => (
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
                    const draft = turn.role === 'model' ? turn.newRecipe : null;
                    const validation = draft ? validateFullRecipe(draft) : null;
                    const metrics = draft
                      ? getRecipeOverviewMetrics(
                          draft,
                          catalog,
                          activePantryIds
                        )
                      : null;
                    const totalIngredients = draft
                      ? draft.boodschappen.reduce(
                          (sum, g) => sum + g.items.length,
                          0
                        )
                      : 0;
                    const savedRecipe = turn.savedRecipeId
                      ? getEffectiveRecipeById(turn.savedRecipeId) ?? draft
                      : null;
                    const isSavedOnList = turn.savedRecipeId
                      ? isRecipeOnShoppingList(turn.savedRecipeId)
                      : false;

                    return (
                      <li
                        key={turn.id}
                        className={`assistant-msg assistant-msg--${turn.role}`}
                      >
                        <div className="assistant-bubble">{turn.text}</div>

                        {draft && validation && metrics && (
                          <div
                            className={`assistant-proposal-card coach-recipe-card${
                              turn.recipeStatus === 'saved'
                                ? ' assistant-proposal-card--applied'
                                : turn.recipeStatus === 'dismissed'
                                ? ' assistant-proposal-card--dismissed'
                                : ''
                            }`}
                          >
                            <div className="assistant-proposal-head">
                              <span className="assistant-proposal-kicker">
                                Nieuw recept · {draft.categorie}
                                {draft.keukens && draft.keukens.length > 0
                                  ? ` · ${draft.keukens.join(' & ')}`
                                  : ''}
                              </span>
                              <strong className="assistant-proposal-summary">
                                {draft.titel}
                              </strong>
                              <p className="coach-recipe-meta">
                                {draft.effort} · {draft.bereidingstijd} ·{' '}
                                {draft.basisPersonen} pers. ·{' '}
                                {formatOverviewCostDisplay(metrics)}
                              </p>
                              <p className="coach-recipe-counts">
                                {totalIngredients}{' '}
                                {totalIngredients === 1
                                  ? 'ingrediënt'
                                  : 'ingrediënten'}{' '}
                                · {draft.miseEnPlace.length} mise-en-place ·{' '}
                                {draft.bereidingswijze.length}{' '}
                                {draft.bereidingswijze.length === 1
                                  ? 'stap'
                                  : 'stappen'}
                              </p>
                            </div>

                            <details className="coach-recipe-details">
                              <summary className="coach-recipe-details-summary">
                                <span>Bekijk ingrediënten &amp; bereiding</span>
                                <ChevronDown
                                  size={16}
                                  className="details-chevron"
                                  aria-hidden="true"
                                />
                              </summary>
                              <div className="coach-recipe-details-body">
                                <div className="coach-recipe-details-col">
                                  <p className="coach-recipe-subhead">
                                    Ingrediënten ({draft.basisPersonen} pers.)
                                  </p>
                                  <ul className="coach-recipe-list">
                                    {draft.boodschappen.flatMap((group) =>
                                      group.items.map((item, idx) => {
                                        const fmt = formatGroceryDisplay(
                                          item,
                                          draft.basisPersonen,
                                          draft.basisPersonen
                                        );
                                        return (
                                          <li
                                            key={`${group.afdeling}-${item.name}-${idx}`}
                                          >
                                            {fmt.quantityText
                                              ? `${fmt.quantityText} `
                                              : ''}
                                            {fmt.nameText}
                                            {fmt.noteText
                                              ? ` (${fmt.noteText})`
                                              : ''}
                                          </li>
                                        );
                                      })
                                    )}
                                  </ul>
                                </div>
                                <div className="coach-recipe-details-col">
                                  <p className="coach-recipe-subhead">
                                    Bereidingswijze
                                  </p>
                                  <ol className="coach-recipe-steps">
                                    {draft.bereidingswijze.map((step) => (
                                      <li key={step.stap}>
                                        <strong>{step.titel}:</strong>{' '}
                                        {step.tekst}
                                      </li>
                                    ))}
                                  </ol>
                                </div>
                              </div>
                            </details>

                            {turn.recipeStatus !== 'saved' && (
                              <>
                                {validation.valid ? (
                                  <p className="assistant-validation-ok">
                                    <Check size={14} aria-hidden="true" />
                                    <span>
                                      Voldoet aan alle recept- &amp; schaalregels
                                    </span>
                                  </p>
                                ) : (
                                  <div
                                    className="assistant-validation-errors"
                                    role="alert"
                                  >
                                    <p className="assistant-validation-err-title">
                                      <AlertCircle
                                        size={15}
                                        aria-hidden="true"
                                      />
                                      <span>
                                        Recept voldoet nog niet aan de regels:
                                      </span>
                                    </p>
                                    <ul>
                                      {validation.errors.map((err, i) => (
                                        <li key={i}>{err}</li>
                                      ))}
                                    </ul>
                                  </div>
                                )}
                                {validation.warnings.length > 0 && (
                                  <div className="assistant-validation-warn">
                                    {validation.warnings.map((w, i) => (
                                      <p key={i}>{w}</p>
                                    ))}
                                  </div>
                                )}
                              </>
                            )}

                            {turn.recipeStatus === 'saved' &&
                            turn.savedRecipeId ? (
                              <div className="coach-saved-box">
                                <p className="assistant-proposal-done">
                                  <Check size={15} aria-hidden="true" />
                                  <span>
                                    Toegevoegd aan je receptenboek
                                    {syncConfig
                                      ? ' — synct automatisch mee via Gist'
                                      : ' (lokaal opgeslagen)'}
                                  </span>
                                </p>
                                <div className="assistant-proposal-actions">
                                  <button
                                    type="button"
                                    className="btn btn-primary"
                                    onClick={() => {
                                      const targetId = turn.savedRecipeId!;
                                      closeRecipeCoach();
                                      navigate(`/recept/${targetId}`);
                                    }}
                                  >
                                    <span>Open recept</span>
                                    <ArrowRight size={15} aria-hidden="true" />
                                  </button>
                                  {savedRecipe && (
                                    <button
                                      type="button"
                                      className={`btn btn-outline${
                                        isSavedOnList
                                          ? ' btn-outline--active'
                                          : ''
                                      }`}
                                      onClick={() =>
                                        toggleRecipeOnShoppingList(savedRecipe)
                                      }
                                    >
                                      {isSavedOnList ? (
                                        <>
                                          <Check size={15} aria-hidden="true" />
                                          <span>Op boodschappenlijst</span>
                                        </>
                                      ) : (
                                        <>
                                          <ShoppingBasket
                                            size={15}
                                            aria-hidden="true"
                                          />
                                          <span>Zet op boodschappenlijst</span>
                                        </>
                                      )}
                                    </button>
                                  )}
                                </div>
                              </div>
                            ) : turn.recipeStatus === 'dismissed' ? (
                              <p className="assistant-proposal-muted">
                                Voorstel genegeerd.
                              </p>
                            ) : validation.valid ? (
                              <div className="assistant-proposal-actions">
                                <button
                                  type="button"
                                  className="btn btn-primary"
                                  onClick={() =>
                                    handleSaveRecipe(turn.id, draft)
                                  }
                                >
                                  <Plus size={16} aria-hidden="true" />
                                  <span>Voeg toe aan receptenboek</span>
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline"
                                  onClick={() => {
                                    setInputValue('Pas het recept iets aan: ');
                                    inputRef.current?.focus();
                                  }}
                                >
                                  Bijsturen
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline"
                                  onClick={() => handleDismissRecipe(turn.id)}
                                >
                                  Negeer
                                </button>
                              </div>
                            ) : (
                              <div className="assistant-proposal-actions">
                                <button
                                  type="button"
                                  className="btn btn-secondary"
                                  disabled={isLoading}
                                  onClick={() =>
                                    void handleSendText(
                                      `Herstel je receptvoorstel zodat het 100% voldoet aan de receptregels. Foutmelding: ${validation.errors.join(
                                        ' '
                                      )}`
                                    )
                                  }
                                >
                                  <Wrench size={15} aria-hidden="true" />
                                  <span>Laat Kookcoach herstellen</span>
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline"
                                  onClick={() => handleDismissRecipe(turn.id)}
                                >
                                  Negeer
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {isLoading && (
                <div
                  className="assistant-loading-box"
                  role="status"
                  aria-live="polite"
                >
                  <span>Kookcoach denkt mee…</span>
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
                        onClick={() => void sendMessagesToCoach(turns)}
                      >
                        Opnieuw proberen
                      </button>
                    )}
                    {errorState.canOpenSettings && (
                      <button
                        type="button"
                        className="btn btn-outline btn-compact"
                        onClick={() => {
                          closeRecipeCoach();
                          openPantryDrawer({ initialView: 'ai' });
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
            <label htmlFor="recipe-coach-input" className="sr-only">
              Stel een vraag aan de kookcoach
            </label>
            <textarea
              ref={inputRef}
              id="recipe-coach-input"
              className="assistant-textarea"
              rows={2}
              maxLength={MAX_USER_MESSAGE_LEN}
              placeholder="Bijv. iets met zalm (< 25 min), of kies voorstel 1…"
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
              aria-label="Verstuur bericht naar kookcoach"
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
