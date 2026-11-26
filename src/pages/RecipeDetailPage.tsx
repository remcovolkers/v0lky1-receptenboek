import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Eye,
  EyeOff,
  FileText,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  ShoppingBag,
  Sun,
  Users,
} from 'lucide-react';
import { EffortBadge } from '../components/EffortBadge';
import { PrintCard } from '../components/PrintCard';
import { PrintPreviewModal } from '../components/PrintPreviewModal';
import {
  getOrderedGroceryGroups,
  getRecipeById,
  makeGroceryKey,
} from '../data/recipes';
import { useWakeLock } from '../hooks/useWakeLock';
import { RecipeLocalState } from '../types/recipe';
import {
  buildClipboardShoppingList,
  formatEuro,
  formatGroceryDisplay,
  MAX_PERSONEN,
  MIN_PERSONEN,
} from '../utils/scaling';
import {
  getDefaultRecipeState,
  loadRecipeState,
  saveRecipeState,
} from '../utils/storage';

interface LocationState {
  fromSearch?: string;
}

export function RecipeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const fromSearch = (location.state as LocationState | null)?.fromSearch ?? '';
  const recipe = id ? getRecipeById(id) : undefined;

  const [state, setState] = useState<RecipeLocalState>(() =>
    recipe
      ? loadRecipeState(recipe.id, recipe.basisPersonen)
      : getDefaultRecipeState(4)
  );
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedJustNow, setCopiedJustNow] = useState(false);
  const [showPrintPreview, setShowPrintPreview] = useState(false);

  const previewTriggerRef = useRef<HTMLButtonElement | null>(null);
  const wakeLock = useWakeLock();

  const closePrintPreview = useCallback(() => setShowPrintPreview(false), []);

  useEffect(() => {
    if (!recipe) return;
    setState(loadRecipeState(recipe.id, recipe.basisPersonen));
    setFeedback(null);
  }, [recipe]);

  useEffect(() => {
    if (!recipe) return;
    saveRecipeState(recipe.id, state);
  }, [recipe, state]);

  useEffect(() => {
    if (!recipe) {
      document.title = 'Recept niet gevonden — Receptenboek';
      return;
    }
    document.title = `${recipe.titel} (${state.personen} pers.) — Receptenboek`;
  }, [recipe, state.personen]);

  useEffect(() => {
    if (wakeLock.statusMessage) {
      setFeedback(wakeLock.statusMessage);
    }
  }, [wakeLock.statusMessage]);

  const orderedGroups = useMemo(
    () => (recipe ? getOrderedGroceryGroups(recipe, state.hidePantry) : []),
    [recipe, state.hidePantry]
  );

  const allGroups = useMemo(
    () => (recipe ? getOrderedGroceryGroups(recipe, false) : []),
    [recipe]
  );

  if (!recipe) {
    return (
      <section className="empty-state">
        <h1>Recept niet gevonden</h1>
        <p>
          Dit recept staat niet (meer) in je receptenboek. Ga terug naar het
          overzicht om een ander gerecht te kiezen.
        </p>
        <Link to="/" className="btn btn-primary">
          <ArrowLeft size={18} aria-hidden="true" />
          <span>Terug naar alle recepten</span>
        </Link>
      </section>
    );
  }

  const isScaled = state.personen !== recipe.basisPersonen;
  const checkedGroceriesSet = new Set(state.checkedGroceries);
  const checkedMiseSet = new Set(state.checkedMiseEnPlace);
  const checkedStepsSet = new Set(state.checkedSteps);

  const totalPantryCount = allGroups.reduce(
    (sum, group) => sum + group.items.filter((item) => item.inVoorraad).length,
    0
  );

  const visibleGroceryKeys: string[] = [];
  for (const group of orderedGroups) {
    for (const item of group.items) {
      visibleGroceryKeys.push(makeGroceryKey(group.afdeling, item.name, item.note));
    }
  }
  const checkedVisibleCount = visibleGroceryKeys.filter((key) =>
    checkedGroceriesSet.has(key)
  ).length;

  const totalProgressChecks =
    state.checkedGroceries.length +
    state.checkedMiseEnPlace.length +
    state.checkedSteps.length;

  const updatePersonen = (delta: number) => {
    setState((prev) => ({
      ...prev,
      personen: Math.min(
        MAX_PERSONEN,
        Math.max(MIN_PERSONEN, prev.personen + delta)
      ),
    }));
  };

  const toggleGrocery = (key: string) => {
    setState((prev) => {
      const exists = prev.checkedGroceries.includes(key);
      return {
        ...prev,
        checkedGroceries: exists
          ? prev.checkedGroceries.filter((k) => k !== key)
          : [...prev.checkedGroceries, key],
      };
    });
  };

  const toggleMise = (index: number) => {
    setState((prev) => {
      const exists = prev.checkedMiseEnPlace.includes(index);
      return {
        ...prev,
        checkedMiseEnPlace: exists
          ? prev.checkedMiseEnPlace.filter((i) => i !== index)
          : [...prev.checkedMiseEnPlace, index],
      };
    });
  };

  const toggleStep = (stapNummer: number) => {
    setState((prev) => {
      const exists = prev.checkedSteps.includes(stapNummer);
      return {
        ...prev,
        checkedSteps: exists
          ? prev.checkedSteps.filter((n) => n !== stapNummer)
          : [...prev.checkedSteps, stapNummer],
      };
    });
  };

  const resetGroceries = () => {
    setState((prev) => ({ ...prev, checkedGroceries: [] }));
    setFeedback('Boodschappenvinkjes zijn gereset.');
  };

  const resetAllChecks = () => {
    setState((prev) => ({
      ...prev,
      checkedGroceries: [],
      checkedMiseEnPlace: [],
      checkedSteps: [],
    }));
    setFeedback('Alle vinkjes voor dit recept zijn gereset.');
  };

  const handleCopyGroceries = async () => {
    const groupsToCopy = getOrderedGroceryGroups(recipe, true);
    const listText = buildClipboardShoppingList(
      recipe,
      groupsToCopy,
      state.personen,
      checkedGroceriesSet,
      makeGroceryKey
    );

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(listText);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = listText;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedJustNow(true);
      setFeedback(
        `Boodschappenlijst voor ${state.personen} ${
          state.personen === 1 ? 'persoon' : 'personen'
        } gekopieerd (zonder standaard voorraad en afgevinkte items).`
      );
      window.setTimeout(() => setCopiedJustNow(false), 2500);
    } catch {
      setFeedback(
        'Kon niet automatisch kopiëren — kopieer de lijst eventueel handmatig.'
      );
    }
  };

  const triggerPrint = () => {
    setShowPrintPreview(false);
    window.setTimeout(() => {
      window.print();
    }, 60);
  };

  return (
    <>
      <div className="screen-only">
        <div className="back-row">
          <Link to={{ pathname: '/', search: fromSearch }} className="back-link">
            <ArrowLeft size={18} aria-hidden="true" />
            <span>Alle recepten</span>
          </Link>
        </div>

        <section className="recipe-header-card">
          <div className="recipe-header-top">
            <span className="category-eyebrow">{recipe.categorie}</span>
            <EffortBadge effort={recipe.effort} showDescription />
          </div>

          <h1 className="recipe-detail-title">{recipe.titel}</h1>

          <div className="recipe-meta-bar">
            <span className="meta-item">
              <Clock size={17} aria-hidden="true" />
              <span>{recipe.bereidingstijd}</span>
            </span>
            <span className="meta-item">
              <ShoppingBag size={17} aria-hidden="true" />
              <span>
                ~{formatEuro(recipe.extraKostenSchatting)} extra
                {isScaled ? ` (basis ${recipe.basisPersonen} pers.)` : ''}
              </span>
            </span>
            <span className="meta-item">
              <Users size={17} aria-hidden="true" />
              <span>Basis: {recipe.basisPersonen} pers.</span>
            </span>
          </div>

          <div className="action-toolbar">
            <button
              type="button"
              className="btn btn-primary"
              onClick={triggerPrint}
            >
              <Printer size={18} aria-hidden="true" />
              <span>Print A4</span>
            </button>

            <button
              ref={previewTriggerRef}
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowPrintPreview(true)}
              aria-haspopup="dialog"
            >
              <FileText size={18} aria-hidden="true" />
              <span>Voorbeeld</span>
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              aria-pressed={wakeLock.isActive}
              onClick={() => void wakeLock.toggle()}
            >
              <Sun size={18} aria-hidden="true" />
              <span>{wakeLock.isActive ? 'Blijft aan' : 'Scherm aan'}</span>
            </button>
          </div>

          {feedback && (
            <div className="status-banner" role="status" aria-live="polite">
              {feedback}
            </div>
          )}
        </section>

        <section className="scaler-card" aria-label="Aantal personen schalen">
          <div className="scaler-label-group">
            <span className="scaler-title">Aantal personen</span>
            <span className="scaler-hint">
              {isScaled
                ? `Geschaald van ${recipe.basisPersonen} naar ${state.personen} personen.`
                : 'Hoeveelheden staan op het basisrecept.'}
            </span>
          </div>

          <div className="scaler-controls">
            <button
              type="button"
              className="btn btn-secondary btn-icon"
              onClick={() => updatePersonen(-1)}
              disabled={state.personen <= MIN_PERSONEN}
              aria-label="Minder personen"
            >
              <Minus size={18} aria-hidden="true" />
            </button>

            <output
              className="scaler-value"
              data-testid="personen-count"
              aria-live="polite"
            >
              {state.personen} {state.personen === 1 ? 'persoon' : 'personen'}
            </output>

            <button
              type="button"
              className="btn btn-secondary btn-icon"
              onClick={() => updatePersonen(1)}
              disabled={state.personen >= MAX_PERSONEN}
              aria-label="Meer personen"
            >
              <Plus size={18} aria-hidden="true" />
            </button>

            {isScaled && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() =>
                  setState((prev) => ({
                    ...prev,
                    personen: recipe.basisPersonen,
                  }))
                }
              >
                <RotateCcw size={16} aria-hidden="true" />
                <span>Basis ({recipe.basisPersonen})</span>
              </button>
            )}
          </div>
        </section>

        <div className="recipe-columns">
          <aside className="recipe-sidebar" aria-label="Boodschappen en keukengerei">
            <section className="section-card">
              <div className="section-header">
                <h2>Boodschappen</h2>
                <span className="progress-pill">
                  {checkedVisibleCount} / {visibleGroceryKeys.length} afgevinkt
                </span>
              </div>

              <div className="pantry-toggle-row">
                <button
                  type="button"
                  className="btn btn-secondary"
                  aria-pressed={state.hidePantry}
                  onClick={() =>
                    setState((prev) => ({
                      ...prev,
                      hidePantry: !prev.hidePantry,
                    }))
                  }
                >
                  {state.hidePantry ? (
                    <Eye size={17} aria-hidden="true" />
                  ) : (
                    <EyeOff size={17} aria-hidden="true" />
                  )}
                  <span>
                    {state.hidePantry
                      ? `Toon voorraad (${totalPantryCount})`
                      : `Verberg voorraad (${totalPantryCount})`}
                  </span>
                </button>

                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleCopyGroceries()}
                >
                  {copiedJustNow ? (
                    <Check size={17} aria-hidden="true" />
                  ) : (
                    <Copy size={17} aria-hidden="true" />
                  )}
                  <span>{copiedJustNow ? 'Gekopieerd!' : 'Kopieer lijst'}</span>
                </button>

                {state.checkedGroceries.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={resetGroceries}
                  >
                    <RotateCcw size={16} aria-hidden="true" />
                    <span>Reset lijst</span>
                  </button>
                )}
              </div>

              {orderedGroups.length === 0 ? (
                <p className="scaler-hint">
                  Alle ingrediënten voor dit recept staan al in je standaard
                  voorraadkast.
                </p>
              ) : (
                orderedGroups.map((group) => (
                  <div key={group.afdeling} className="grocery-group">
                    <h3 className="grocery-section-heading">{group.afdeling}</h3>
                    <ul className="check-list">
                      {group.items.map((item) => {
                        const key = makeGroceryKey(
                          group.afdeling,
                          item.name,
                          item.note
                        );
                        const isChecked = checkedGroceriesSet.has(key);
                        const formatted = formatGroceryDisplay(
                          item,
                          recipe.basisPersonen,
                          state.personen
                        );

                        return (
                          <li key={key}>
                            <label
                              className={`check-row${
                                isChecked ? ' check-row--checked' : ''
                              }`}
                            >
                              <input
                                type="checkbox"
                                className="check-input"
                                checked={isChecked}
                                onChange={() => toggleGrocery(key)}
                              />
                              <span className="check-content">
                                <span className="check-text">
                                  {formatted.quantityText ? (
                                    <>
                                      <span className="qty-strong">
                                        {formatted.quantityText}
                                      </span>{' '}
                                      {formatted.nameText}
                                    </>
                                  ) : (
                                    formatted.nameText
                                  )}
                                  {formatted.noteText ? (
                                    <span className="ingredient-note">
                                      {' '}
                                      ({formatted.noteText})
                                    </span>
                                  ) : null}
                                </span>
                                {item.inVoorraad && (
                                  <span className="pantry-pill">Voorraad</span>
                                )}
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))
              )}
            </section>

            <section className="section-card">
              <div className="section-header">
                <h2>Keukengerei</h2>
              </div>
              <ul className="utensil-list">
                {recipe.keukengerei.map((tool) => (
                  <li key={tool} className="utensil-item">
                    <span className="utensil-bullet" aria-hidden="true" />
                    <span>{tool}</span>
                  </li>
                ))}
              </ul>
            </section>
          </aside>

          <div className="recipe-main-col">
            <section className="section-card">
              <div className="section-header">
                <h2>Mise-en-place</h2>
                <span className="progress-pill">
                  {state.checkedMiseEnPlace.length} / {recipe.miseEnPlace.length}{' '}
                  klaar
                </span>
              </div>

              <ul className="check-list">
                {recipe.miseEnPlace.map((prep, index) => {
                  const isChecked = checkedMiseSet.has(index);
                  return (
                    <li key={prep}>
                      <label
                        className={`check-row${
                          isChecked ? ' check-row--checked' : ''
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="check-input"
                          checked={isChecked}
                          onChange={() => toggleMise(index)}
                        />
                        <span className="check-text">{prep}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>

            <section className="section-card">
              <div className="section-header">
                <h2>Bereidingswijze</h2>
                <span className="progress-pill">
                  {state.checkedSteps.length} / {recipe.bereidingswijze.length}{' '}
                  stappen
                </span>
              </div>

              <ol className="steps-list">
                {recipe.bereidingswijze.map((step) => {
                  const isDone = checkedStepsSet.has(step.stap);
                  return (
                    <li
                      key={step.stap}
                      className={`step-card${isDone ? ' step-card--done' : ''}`}
                    >
                      <label className="step-label">
                        <input
                          type="checkbox"
                          className="check-input"
                          checked={isDone}
                          onChange={() => toggleStep(step.stap)}
                          aria-label={`Stap ${step.stap}: ${step.titel}`}
                        />
                        <span className="step-number" aria-hidden="true">
                          {step.stap}
                        </span>
                        <span className="step-body">
                          <span className="step-title" style={{ display: 'block' }}>
                            {step.titel}
                          </span>
                          <span className="step-text">{step.tekst}</span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ol>

              {totalProgressChecks > 0 && (
                <div className="reset-footer-row">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={resetAllChecks}
                  >
                    <RotateCcw size={16} aria-hidden="true" />
                    <span>Reset alle vinkjes ({totalProgressChecks})</span>
                  </button>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>

      {/* Verborgen op scherm; wordt exact de 1-pagina A4-printkaart onder @media print */}
      <div className="print-only-sheet" aria-hidden="true">
        <PrintCard recipe={recipe} personen={state.personen} />
      </div>

      <PrintPreviewModal
        isOpen={showPrintPreview}
        onClose={closePrintPreview}
        onPrint={triggerPrint}
        recipe={recipe}
        personen={state.personen}
        returnFocusRef={previewTriggerRef}
      />
    </>
  );
}
