import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Minus,
  Package,
  PackagePlus,
  Pin,
  Plus,
  RotateCcw,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Sun,
  Trash2,
  Undo2,
  Utensils,
  X,
} from 'lucide-react';
import {
  CookedPantryConfirmSelection,
  CookedPantryDrawer,
} from '../components/CookedPantryDrawer';
import {
  FinishShoppingConfirmSelection,
  FinishShoppingDrawer,
} from '../components/FinishShoppingDrawer';
import { ShoppingRecipePickerDrawer } from '../components/ShoppingRecipePickerDrawer';
import { usePantry } from '../context/PantryContext';
import { useWakeLock } from '../hooks/useWakeLock';
import { getShortRecipeTitle } from '../utils/compose';
import { buildPostCookPantryChecklist } from '../utils/pantry';
import { formatEuro, MAX_PERSONEN, MIN_PERSONEN } from '../utils/scaling';
import {
  buildFinishShoppingPlan,
  buildShoppingListClipboardText,
  guessShoppingListSection,
  ResolvedShoppingEntry,
  SHOPPING_LIST_SECTIONS,
  ShoppingListSection,
} from '../utils/shoppingList';
import { getRecipeVariants } from '../utils/variants';

export function ShoppingListPage() {
  const {
    catalog,
    activePantryIds,
    shoppingList,
    shoppingListState,
    shoppingListEntryCount,
    pinnedIds,
    openPantryDrawer,
    setActiveRecipeContext,
    removeShoppingEntry,
    updateShoppingEntryPersonen,
    updateShoppingEntryVariant,
    addPinnedRecipesToShoppingList,
    addCustomShoppingItem,
    removeCustomShoppingItem,
    toggleCheckedShoppingItem,
    toggleForceBuyShoppingItem,
    clearCheckedShoppingItems,
    clearEntireShoppingList,
    canUndoClearShoppingList,
    undoClearShoppingList,
    completeShoppingToPantry,
    applyPostCookPantryUpdate,
    lastPantryCycleUndo,
    undoLastPantryCycleAction,
  } = usePantry();

  const wakeLock = useWakeLock();

  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isFinishDrawerOpen, setIsFinishDrawerOpen] = useState(false);
  const [cookingEntry, setCookingEntry] = useState<ResolvedShoppingEntry | null>(
    null
  );
  const [showPantryCheck, setShowPantryCheck] = useState(false);
  // Op mobiel (< 1024px) standaard compact ingeklapt zodat 'Nog te halen' direct boven de vouw staat
  const [dishesExpandedOnMobile, setDishesExpandedOnMobile] = useState(false);
  const [customLabel, setCustomLabel] = useState('');
  const [customSection, setCustomSection] = useState<ShoppingListSection>('Overig');
  const [sectionManuallyChosen, setSectionManuallyChosen] = useState(false);
  const [copiedJustNow, setCopiedJustNow] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [feedbackKind, setFeedbackKind] = useState<'info' | 'clear' | 'cycle'>(
    'info'
  );

  const pickerTriggerRef = useRef<HTMLButtonElement | null>(null);
  const pantryTriggerRef = useRef<HTMLButtonElement | null>(null);
  const finishTriggerRef = useRef<HTMLButtonElement | null>(null);
  const cookedTriggerRef = useRef<HTMLButtonElement | null>(null);
  const customInputRef = useRef<HTMLInputElement | null>(null);
  const undoButtonRef = useRef<HTMLButtonElement | null>(null);
  const toBuyHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const dishesHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const pantryCheckToggleRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    document.title = 'Boodschappenlijst — Receptenboek';
  }, []);

  // Koppel alle ingrediënten van deze boodschappenlijst aan de "Deze lijst"-filterchip in PantryDrawer
  useEffect(() => {
    if (shoppingList.pantryIdsForDrawer.length === 0) {
      setActiveRecipeContext(null);
      return;
    }
    const dishCount = shoppingList.resolvedEntries.length;
    setActiveRecipeContext({
      title: `Boodschappenlijst (${dishCount} ${
        dishCount === 1 ? 'gerecht' : 'gerechten'
      })`,
      pantryIds: shoppingList.pantryIdsForDrawer,
      chipLabel: 'Deze lijst',
      introHint:
        'Zet aan wat je vast in huis hebt; in de supermarkt vink je af op je boodschappenlijst.',
    });
    return () => {
      setActiveRecipeContext(null);
    };
  }, [
    shoppingList.pantryIdsForDrawer,
    shoppingList.resolvedEntries.length,
    setActiveRecipeContext,
  ]);

  useEffect(() => {
    const trimmed = customLabel.trim();
    if (!trimmed) {
      setSectionManuallyChosen(false);
      return;
    }
    if (!sectionManuallyChosen && trimmed.length >= 2) {
      setCustomSection(guessShoppingListSection(trimmed, catalog));
    }
  }, [customLabel, sectionManuallyChosen, catalog]);

  const hasEntries = shoppingListEntryCount > 0;
  const hasCustomItems = shoppingListState.customItems.length > 0;
  const isEmptyList = !hasEntries && !hasCustomItems;
  const allInStockOnly =
    hasEntries && shoppingList.totalToBuyCount === 0;
  const allCheckedInCart =
    shoppingList.totalToBuyCount > 0 && shoppingList.remainingToBuyCount === 0;

  const finishPlan = useMemo(
    () => buildFinishShoppingPlan(shoppingList, catalog, activePantryIds),
    [shoppingList, catalog, activePantryIds]
  );

  const cookingChecklist = useMemo(() => {
    if (!cookingEntry) return null;
    return buildPostCookPantryChecklist(
      [cookingEntry.activePrimaryRecipe, ...cookingEntry.addons],
      cookingEntry.entry.personen,
      catalog,
      activePantryIds
    );
  }, [cookingEntry, catalog, activePantryIds]);

  const showCycleUndo =
    lastPantryCycleUndo !== null &&
    (lastPantryCycleUndo.kind === 'shopping-complete' ||
      lastPantryCycleUndo.kind === 'post-cook');

  // Als alles voor de gekozen gerechten al in huis is, klap gerechten op mobiel open zodat 'Gekookt' direct zichtbaar is
  useEffect(() => {
    if (allInStockOnly) {
      setDishesExpandedOnMobile(true);
    }
  }, [allInStockOnly]);

  const focusSoon = (getter: () => HTMLElement | null) => {
    window.requestAnimationFrame(() => {
      getter()?.focus();
    });
  };

  const handleCopyList = async () => {
    const text = buildShoppingListClipboardText(shoppingList);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedJustNow(true);
      setFeedbackKind('info');
      setFeedback('Boodschappenlijst gekopieerd naar je klembord.');
      window.setTimeout(() => setCopiedJustNow(false), 2500);
    } catch {
      setFeedbackKind('info');
      setFeedback('Kon niet automatisch kopiëren — kopieer de lijst eventueel handmatig.');
    }
  };

  const handleAddCustomSubmit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = customLabel.trim();
    if (!trimmed) return;
    const res = addCustomShoppingItem(trimmed, customSection);
    if (!res) return;
    setCustomLabel('');
    setSectionManuallyChosen(false);
    setFeedbackKind('info');
    setFeedback(`"${trimmed}" toegevoegd onder ${customSection}.`);
    // Wacht 1 frame zodat ook bij overgang van lege staat -> gevulde staat focus op het invoerveld blijft
    focusSoon(() => customInputRef.current);
  };

  const handleAddPinned = () => {
    const added = addPinnedRecipesToShoppingList();
    if (added > 0) {
      setFeedbackKind('info');
      setFeedback(
        `${added} vastgezet${added === 1 ? ' recept' : 'te recepten'} op je boodschappenlijst gezet.`
      );
      focusSoon(() => toBuyHeadingRef.current);
    }
  };

  const handleRemoveEntry = (entryId: string, title: string) => {
    removeShoppingEntry(entryId);
    setFeedbackKind('info');
    setFeedback(`${title} verwijderd van je boodschappenlijst.`);
    focusSoon(() => dishesHeadingRef.current ?? pickerTriggerRef.current);
  };

  const handleRemoveCustomItem = (itemId: string, label: string) => {
    removeCustomShoppingItem(itemId);
    setFeedbackKind('info');
    setFeedback(`"${label}" verwijderd van je boodschappenlijst.`);
    focusSoon(() => toBuyHeadingRef.current ?? customInputRef.current);
  };

  const handleMoveBackToPantry = (itemKey: string, label: string) => {
    toggleForceBuyShoppingItem(itemKey);
    setFeedbackKind('info');
    setFeedback(`${label} teruggeplaatst onder Al op voorraad.`);
    focusSoon(() => toBuyHeadingRef.current ?? pantryCheckToggleRef.current);
  };

  const handleForceBuyFromPantry = (itemKey: string, label: string) => {
    toggleForceBuyShoppingItem(itemKey);
    setFeedbackKind('info');
    setFeedback(`${label} toegevoegd aan Nog te halen.`);
    focusSoon(() => pantryCheckToggleRef.current ?? toBuyHeadingRef.current);
  };

  const handleClearList = () => {
    clearEntireShoppingList();
    setShowPantryCheck(false);
    setDishesExpandedOnMobile(false);
    setFeedbackKind('clear');
    setFeedback('Boodschappenlijst leeggemaakt.');
    focusSoon(() => undoButtonRef.current ?? pickerTriggerRef.current);
  };

  const handleUndoClear = () => {
    undoClearShoppingList();
    setFeedbackKind('info');
    setFeedback('Boodschappenlijst hersteld.');
    focusSoon(() => toBuyHeadingRef.current);
  };

  const handleConfirmFinishShopping = (
    selection: FinishShoppingConfirmSelection
  ) => {
    const result = completeShoppingToPantry({
      turnOnIds: selection.turnOnIds,
      newCustomItems: selection.newCustomItems,
      checkedItemKeys: finishPlan.checkedItemKeys,
      checkedCustomItemIds: finishPlan.checkedCustomItemIds,
      checkedForceBuyKeys: finishPlan.checkedForceBuyKeys,
      clearAllEntries: selection.clearAllEntries,
    });
    setIsFinishDrawerOpen(false);
    setFeedbackKind('cycle');
    setFeedback(result.summary);
    focusSoon(() => undoButtonRef.current ?? toBuyHeadingRef.current);
  };

  const handleConfirmCookedDish = (selection: CookedPantryConfirmSelection) => {
    if (!cookingEntry) return;
    const result = applyPostCookPantryUpdate({
      turnOffIds: selection.turnOffIds,
      turnOnIds: selection.turnOnIds,
      removeShoppingEntryId: selection.removeFromShoppingList
        ? cookingEntry.entry.id
        : undefined,
    });
    setCookingEntry(null);
    setFeedbackKind('cycle');
    setFeedback(result.summary);
    focusSoon(() => undoButtonRef.current ?? dishesHeadingRef.current);
  };

  const handleUndoCycleAction = () => {
    const undone = undoLastPantryCycleAction();
    if (!undone) return;
    setFeedbackKind('info');
    setFeedback('Wijziging ongedaan gemaakt.');
    focusSoon(() => toBuyHeadingRef.current ?? pickerTriggerRef.current);
  };

  const compactDishesSummary = shoppingList.resolvedEntries
    .map((r) => {
      const short = getShortRecipeTitle(r.baseRecipe.titel);
      return `${short} (${r.entry.personen}p)`;
    })
    .join(' · ');

  return (
    <div className="shopping-page">
      <div className="back-row">
        <Link to="/" className="back-link">
          <ArrowLeft size={18} aria-hidden="true" />
          <span>Alle recepten</span>
        </Link>
      </div>

      <section className="recipe-header-card shopping-header-card">
        <div className="recipe-header-top">
          <span className="category-eyebrow">WEEKPLANNING &amp; SUPERMARKT</span>
          {!isEmptyList && (
            <span
              className={`progress-pill${
                shoppingList.remainingToBuyCount === 0 ? ' progress-pill--done' : ''
              }`}
            >
              {allInStockOnly
                ? 'Alles al op voorraad'
                : allCheckedInCart
                ? 'Alles in karretje!'
                : `Nog ${shoppingList.remainingToBuyCount} te halen${
                    shoppingList.checkedToBuyCount > 0
                      ? ` · ${shoppingList.checkedToBuyCount} afgevinkt`
                      : ''
                  }`}
            </span>
          )}
        </div>

        <h1 className="recipe-detail-title">Boodschappenlijst</h1>

        {!isEmptyList ? (
          <div className="recipe-meta-bar">
            <span className="meta-item">
              <ShoppingCart size={17} aria-hidden="true" />
              <span>
                {shoppingListEntryCount}{' '}
                {shoppingListEntryCount === 1 ? 'gerecht' : 'gerechten'}
                {hasCustomItems
                  ? ` + ${shoppingListState.customItems.length} los`
                  : ''}
              </span>
            </span>

            {hasEntries && (
              <span
                className={`meta-item${
                  allInStockOnly || allCheckedInCart ? ' meta-item--free' : ''
                }`}
              >
                <ShoppingBag size={17} aria-hidden="true" />
                <span>
                  {allInStockOnly
                    ? '€ 0,00 — Alles in huis'
                    : allCheckedInCart
                    ? `Richtprijs ~${formatEuro(shoppingList.estimatedCost)} · alles in karretje`
                    : `Richtprijs ~${formatEuro(shoppingList.estimatedCost)} extra`}
                </span>
              </span>
            )}

            {shoppingList.pantryCheckCount > 0 && (
              <span className="meta-item">
                <Package size={17} aria-hidden="true" />
                <span>{shoppingList.pantryCheckCount} op voorraad</span>
              </span>
            )}
          </div>
        ) : (
          <p className="shopping-header-intro">
            Stel één overzichtelijke boodschappenlijst samen uit meerdere gerechten,
            automatisch gegroepeerd op supermarktafdeling en afgestemd op je voorraadkast.
          </p>
        )}

        <div className="action-toolbar shopping-action-toolbar">
          {!isEmptyList ? (
            <>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleCopyList()}
              >
                {copiedJustNow ? (
                  <Check size={18} aria-hidden="true" />
                ) : (
                  <Copy size={18} aria-hidden="true" />
                )}
                <span>{copiedJustNow ? 'Gekopieerd!' : 'Kopieer lijst'}</span>
              </button>

              <button
                ref={pickerTriggerRef}
                type="button"
                className="btn btn-secondary"
                aria-haspopup="dialog"
                onClick={() => setIsPickerOpen(true)}
              >
                <Plus size={18} aria-hidden="true" />
                <span>Gerecht toevoegen</span>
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

              <button
                ref={pantryTriggerRef}
                type="button"
                className="btn btn-secondary"
                aria-haspopup="dialog"
                onClick={() =>
                  openPantryDrawer({
                    initialFilter:
                      shoppingList.pantryIdsForDrawer.length > 0 ? 'recipe' : 'all',
                    returnFocusRef: pantryTriggerRef,
                  })
                }
              >
                <SlidersHorizontal size={17} aria-hidden="true" />
                <span>Voorraad aanpassen</span>
              </button>
            </>
          ) : (
            <>
              <button
                ref={pickerTriggerRef}
                type="button"
                className="btn btn-primary"
                aria-haspopup="dialog"
                onClick={() => setIsPickerOpen(true)}
              >
                <Plus size={18} aria-hidden="true" />
                <span>Gerecht toevoegen</span>
              </button>

              {pinnedIds.length > 0 && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={handleAddPinned}
                >
                  <Pin size={17} aria-hidden="true" />
                  <span>
                    Zet {pinnedIds.length} vastgezet
                    {pinnedIds.length === 1 ? ' recept' : 'te recepten'} op lijst
                  </span>
                </button>
              )}

              <Link to="/" className="btn btn-secondary">
                <span>Naar receptenoverzicht</span>
              </Link>
            </>
          )}
        </div>

        {(feedback || canUndoClearShoppingList || showCycleUndo) && (
          <div className="status-banner shopping-status-banner" role="status" aria-live="polite">
            <span>
              {feedback ??
                (canUndoClearShoppingList
                  ? 'Boodschappenlijst leeggemaakt.'
                  : lastPantryCycleUndo?.summary)}
            </span>
            {canUndoClearShoppingList && (feedbackKind === 'clear' || !feedback) ? (
              <button
                ref={undoButtonRef}
                type="button"
                className="btn btn-secondary shopping-undo-btn"
                onClick={handleUndoClear}
              >
                <Undo2 size={16} aria-hidden="true" />
                <span>Ongedaan maken</span>
              </button>
            ) : showCycleUndo && (feedbackKind === 'cycle' || !feedback) ? (
              <button
                ref={undoButtonRef}
                type="button"
                className="btn btn-secondary shopping-undo-btn"
                onClick={handleUndoCycleAction}
              >
                <Undo2 size={16} aria-hidden="true" />
                <span>Ongedaan maken</span>
              </button>
            ) : null}
          </div>
        )}
      </section>

      {isEmptyList ? (
        <section className="section-card shopping-custom-card" aria-label="Los boodschappenitem toevoegen">
          <div className="section-header">
            <h2>Of begin met een los item</h2>
          </div>
          <p className="grocery-helper-note">
            Ook handig voor niet-recept boodschappen zoals WC-papier, appels of bier.
          </p>
          <form className="shopping-custom-form" onSubmit={handleAddCustomSubmit}>
            <div className="shopping-custom-field">
              <label htmlFor="shopping-custom-input" className="sr-only">
                Los boodschappenitem
              </label>
              <input
                ref={customInputRef}
                id="shopping-custom-input"
                type="text"
                className="shopping-custom-input"
                placeholder="Bijv. WC-papier, appels, bier..."
                value={customLabel}
                onChange={(event) => setCustomLabel(event.target.value)}
              />
            </div>
            <div className="shopping-custom-controls">
              <label htmlFor="shopping-custom-section" className="sr-only">
                Supermarktafdeling
              </label>
              <select
                id="shopping-custom-section"
                className="pantry-section-select shopping-section-select"
                value={customSection}
                onChange={(event) => {
                  setCustomSection(event.target.value as ShoppingListSection);
                  setSectionManuallyChosen(true);
                }}
              >
                {SHOPPING_LIST_SECTIONS.map((sec) => (
                  <option key={sec} value={sec}>
                    {sec}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="btn btn-secondary"
                disabled={customLabel.trim().length === 0}
              >
                <Plus size={17} aria-hidden="true" />
                <span>Toevoegen</span>
              </button>
            </div>
          </form>
        </section>
      ) : (
        <div className="shopping-columns">
          <section
            className="section-card shopping-dishes-section"
            aria-label="Gekozen gerechten"
          >
            <div className="section-header">
              <h2 ref={dishesHeadingRef} tabIndex={-1}>
                Gekozen gerechten ({shoppingListEntryCount})
              </h2>
              {shoppingListEntryCount > 0 && (
                <button
                  type="button"
                  className="btn btn-ghost shopping-collapse-mobile-btn"
                  aria-expanded={dishesExpandedOnMobile}
                  onClick={() => setDishesExpandedOnMobile((v) => !v)}
                >
                  <span>{dishesExpandedOnMobile ? 'Klap in' : 'Aanpassen'}</span>
                  {dishesExpandedOnMobile ? (
                    <ChevronUp size={17} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={17} aria-hidden="true" />
                  )}
                </button>
              )}
            </div>

            {!dishesExpandedOnMobile && shoppingListEntryCount > 0 && (
              <p className="shopping-dishes-mobile-summary">
                {compactDishesSummary}
              </p>
            )}

            <div
              className={`shopping-entries-wrap${
                !dishesExpandedOnMobile ? ' shopping-entries-wrap--collapsed-mobile' : ''
              }`}
            >
              {shoppingList.resolvedEntries.length === 0 ? (
                <p className="grocery-helper-note">
                  Nog geen gerechten gekozen — je hebt alleen eigen losse items op je lijst.
                </p>
              ) : (
                <ul className="shopping-entry-list">
                  {shoppingList.resolvedEntries.map((resolved) => {
                    const variants = resolved.hasVariants
                      ? getRecipeVariants(resolved.baseRecipe)
                      : [];

                    return (
                      <li key={resolved.entry.id} className="shopping-entry-card">
                        <div className="shopping-entry-top">
                          <div className="shopping-entry-title-wrap">
                            <Link
                              to={resolved.recipeUrl}
                              className="shopping-entry-link"
                            >
                              <span className="shopping-entry-link-text">
                                {resolved.displayTitle}
                                <ArrowUpRight
                                  size={15}
                                  className="shopping-entry-link-icon"
                                  aria-hidden="true"
                                />
                              </span>
                            </Link>
                            {resolved.addons.length > 0 && (
                              <span className="shopping-entry-sub">
                                Samengesteld gerecht
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            className="btn btn-ghost btn-icon shopping-entry-remove-btn"
                            aria-label={`Verwijder ${resolved.baseRecipe.titel} van boodschappenlijst`}
                            title="Verwijderen van lijst"
                            onClick={() =>
                              handleRemoveEntry(
                                resolved.entry.id,
                                resolved.baseRecipe.titel
                              )
                            }
                          >
                            <X size={18} aria-hidden="true" />
                          </button>
                        </div>

                        <div className="shopping-entry-controls">
                          <div
                            className="shopping-entry-scaler"
                            role="group"
                            aria-label={`Aantal personen voor ${resolved.baseRecipe.titel}`}
                          >
                            <button
                              type="button"
                              className="btn btn-secondary btn-icon shopping-scaler-btn"
                              disabled={resolved.entry.personen <= MIN_PERSONEN}
                              aria-label={`Minder personen voor ${resolved.baseRecipe.titel}`}
                              onClick={() =>
                                updateShoppingEntryPersonen(
                                  resolved.entry.id,
                                  resolved.entry.personen - 1
                                )
                              }
                            >
                              <Minus size={16} aria-hidden="true" />
                            </button>
                            <span className="shopping-scaler-value">
                              {resolved.entry.personen} pers.
                            </span>
                            <button
                              type="button"
                              className="btn btn-secondary btn-icon shopping-scaler-btn"
                              disabled={resolved.entry.personen >= MAX_PERSONEN}
                              aria-label={`Meer personen voor ${resolved.baseRecipe.titel}`}
                              onClick={() =>
                                updateShoppingEntryPersonen(
                                  resolved.entry.id,
                                  resolved.entry.personen + 1
                                )
                              }
                            >
                              <Plus size={16} aria-hidden="true" />
                            </button>
                          </div>

                          <button
                            type="button"
                            className="btn btn-secondary shopping-cooked-btn"
                            aria-haspopup="dialog"
                            aria-label={`Gekookt — werk voorraad bij voor ${resolved.baseRecipe.titel}`}
                            onClick={(event) => {
                              cookedTriggerRef.current = event.currentTarget;
                              setCookingEntry(resolved);
                            }}
                          >
                            <Utensils size={15} aria-hidden="true" />
                            <span>Gekookt</span>
                          </button>

                          {resolved.hasVariants && (
                            <label className="shopping-variant-select-wrap">
                              <span className="sr-only">
                                Uitvoering voor {resolved.baseRecipe.titel}
                              </span>
                              <select
                                className="pantry-section-select shopping-variant-select"
                                value={resolved.variantId}
                                onChange={(event) =>
                                  updateShoppingEntryVariant(
                                    resolved.entry.id,
                                    event.target.value
                                  )
                                }
                              >
                                {variants.map((v) => (
                                  <option key={v.id} value={v.id}>
                                    {v.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </section>

          <section
            className="section-card shopping-custom-card shopping-custom-section"
            aria-label="Los item toevoegen"
          >
            <div className="section-header">
              <h2>Los item toevoegen</h2>
            </div>
            <form className="shopping-custom-form" onSubmit={handleAddCustomSubmit}>
              <div className="shopping-custom-field">
                <label htmlFor="shopping-custom-input" className="sr-only">
                  Los boodschappenitem toevoegen
                </label>
                <input
                  ref={customInputRef}
                  id="shopping-custom-input"
                  type="text"
                  className="shopping-custom-input"
                  placeholder="Bijv. WC-papier, appels, bier..."
                  value={customLabel}
                  onChange={(event) => setCustomLabel(event.target.value)}
                />
              </div>
              <div className="shopping-custom-controls">
                <label htmlFor="shopping-custom-section" className="sr-only">
                  Afdeling voor los item
                </label>
                <select
                  id="shopping-custom-section"
                  className="pantry-section-select shopping-section-select"
                  value={customSection}
                  onChange={(event) => {
                    setCustomSection(event.target.value as ShoppingListSection);
                    setSectionManuallyChosen(true);
                  }}
                >
                  {SHOPPING_LIST_SECTIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="btn btn-secondary"
                  disabled={customLabel.trim().length === 0}
                >
                  <Plus size={17} aria-hidden="true" />
                  <span>Toevoegen</span>
                </button>
              </div>
            </form>
          </section>

          <div className="shopping-list-col">
            <section className="section-card" aria-label="Boodschappen om te halen">
              <div className="section-header">
                <h2 ref={toBuyHeadingRef} tabIndex={-1}>
                  Nog te halen
                </h2>
                <div className="shopping-list-header-actions">
                  {shoppingList.checkedToBuyCount > 0 && (
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => {
                        clearCheckedShoppingItems();
                        setFeedbackKind('info');
                        setFeedback('Alle winkelvinkjes gewist.');
                        focusSoon(() => toBuyHeadingRef.current);
                      }}
                    >
                      <RotateCcw size={16} aria-hidden="true" />
                      <span>Vinkjes wissen</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost shopping-clear-btn"
                    onClick={handleClearList}
                  >
                    <Trash2 size={16} aria-hidden="true" />
                    <span>Lijst leegmaken</span>
                  </button>
                </div>
              </div>

              <p className="grocery-helper-note">
                Vink af wat in je winkelwagen ligt — daarna vul je met één tik je voorraadkast aan.
              </p>

              {shoppingList.checkedToBuyCount > 0 && (
                <div
                  className={`shopping-finish-bar${
                    allCheckedInCart ? ' shopping-finish-bar--ready' : ''
                  }`}
                >
                  <div className="shopping-finish-copy">
                    <strong>
                      {allCheckedInCart
                        ? 'Alles in karretje!'
                        : `${shoppingList.checkedToBuyCount} in karretje`}
                    </strong>
                    <span>
                      {allCheckedInCart
                        ? 'Zet je gekochte producten direct op voorraad.'
                        : 'Alvast op voorraad zetten? De rest blijft gewoon staan.'}
                    </span>
                  </div>
                  <button
                    ref={finishTriggerRef}
                    type="button"
                    className={`btn ${
                      allCheckedInCart ? 'btn-primary' : 'btn-secondary'
                    } shopping-finish-btn`}
                    aria-haspopup="dialog"
                    onClick={() => setIsFinishDrawerOpen(true)}
                  >
                    <PackagePlus size={17} aria-hidden="true" />
                    <span>
                      Klaar met winkelen ({shoppingList.checkedToBuyCount})
                    </span>
                  </button>
                </div>
              )}

              {shoppingList.toBuyGroups.length === 0 ? (
                <div className="shopping-all-stocked-box">
                  <p>
                    <strong>
                      Alles voor deze gerechten staat al in je voorraadkast — klaar om te koken!
                    </strong>{' '}
                    Tik op &ldquo;Gekookt&rdquo; bij een gerecht zodra je het gemaakt hebt, of check hieronder grote hoeveelheden.
                  </p>
                </div>
              ) : (
                shoppingList.toBuyGroups.map((group) => (
                  <div key={group.afdeling} className="grocery-group">
                    <h3 className="grocery-section-heading">{group.afdeling}</h3>
                    <ul className="check-list">
                      {group.items.map((item) => (
                        <li key={item.key} className="shopping-item-row-wrap">
                          <label
                            className={`check-row shopping-check-row${
                              item.isChecked ? ' check-row--checked' : ''
                            }`}
                          >
                            <input
                              type="checkbox"
                              className="check-input"
                              checked={item.isChecked}
                              onChange={() =>
                                toggleCheckedShoppingItem(
                                  item.key,
                                  item.quantitySignature
                                )
                              }
                            />
                            <span className="check-content">
                              <span className="check-text">
                                {item.quantityText ? (
                                  <>
                                    <span className="qty-strong">
                                      {item.quantityText}
                                    </span>{' '}
                                    {item.displayName}
                                  </>
                                ) : (
                                  item.displayName
                                )}
                              </span>
                              <span className="shopping-item-meta-line">
                                {item.sourceTitles.length > 0 && (
                                  <span className="shopping-source-tag">
                                    {item.sourceTitles.join(' · ')}
                                  </span>
                                )}
                                {item.wasQuantityChanged && (
                                  <span className="shopping-changed-pill">
                                    Aangepast
                                  </span>
                                )}
                                {item.isForcedToBuy && (
                                  <span className="pantry-pill">Toch halen</span>
                                )}
                              </span>
                            </span>
                          </label>

                          {item.isForcedToBuy && (
                            <button
                              type="button"
                              className="btn btn-ghost shopping-inline-action-btn"
                              onClick={() =>
                                handleMoveBackToPantry(item.key, item.displayName)
                              }
                              title="Terugplaatsen naar Al op voorraad"
                            >
                              <span>Op voorraad</span>
                            </button>
                          )}

                          {item.isCustom && item.customItemId && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon shopping-custom-delete-btn"
                              aria-label={`Verwijder los item ${item.displayName}`}
                              title="Verwijderen"
                              onClick={() =>
                                handleRemoveCustomItem(
                                  item.customItemId!,
                                  item.displayName
                                )
                              }
                            >
                              <Trash2 size={16} aria-hidden="true" />
                            </button>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))
              )}
            </section>

            {shoppingList.pantryCheckCount > 0 && (
              <section
                className="section-card shopping-pantry-check-card"
                aria-label="Al op voorraad — even checken"
              >
                <button
                  ref={pantryCheckToggleRef}
                  type="button"
                  className="shopping-pantry-toggle"
                  aria-expanded={showPantryCheck}
                  onClick={() => setShowPantryCheck((prev) => !prev)}
                >
                  <span className="shopping-pantry-toggle-text">
                    <span className="shopping-pantry-toggle-title">
                      Al op voorraad — even checken ({shoppingList.pantryCheckCount})
                    </span>
                    <span className="shopping-pantry-toggle-sub">
                      Staat in je voorraadkast · tik &ldquo;Toch halen&rdquo; als je voor deze week te weinig hebt
                    </span>
                  </span>
                  <span className="shopping-pantry-toggle-icon" aria-hidden="true">
                    {showPantryCheck ? (
                      <ChevronUp size={20} />
                    ) : (
                      <ChevronDown size={20} />
                    )}
                  </span>
                </button>

                {showPantryCheck && (
                  <ul className="shopping-pantry-check-list">
                    {shoppingList.pantryCheckItems.map((item) => (
                      <li key={item.key} className="shopping-pantry-check-row">
                        <div className="shopping-pantry-check-info">
                          <span className="shopping-pantry-check-name">
                            {item.displayName}
                          </span>
                          <span className="shopping-pantry-check-detail">
                            {item.quantityText ? `Nodig: ${item.quantityText}` : 'Naar smaak / voor bakken'}
                            {item.sourceTitles.length > 0
                              ? ` · ${item.sourceTitles.join(' · ')}`
                              : ''}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-secondary shopping-force-buy-btn"
                          onClick={() =>
                            handleForceBuyFromPantry(item.key, item.displayName)
                          }
                        >
                          <Plus size={16} aria-hidden="true" />
                          <span>Toch halen</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>
        </div>
      )}

      <ShoppingRecipePickerDrawer
        isOpen={isPickerOpen}
        onClose={() => setIsPickerOpen(false)}
        returnFocusRef={pickerTriggerRef}
      />

      <FinishShoppingDrawer
        isOpen={isFinishDrawerOpen}
        onClose={() => setIsFinishDrawerOpen(false)}
        plan={finishPlan}
        mode="shopping-list"
        hasEntries={hasEntries}
        onConfirm={handleConfirmFinishShopping}
        returnFocusRef={finishTriggerRef}
      />

      {cookingEntry && cookingChecklist && (
        <CookedPantryDrawer
          isOpen={Boolean(cookingEntry)}
          onClose={() => setCookingEntry(null)}
          title={
            cookingEntry.variantLabel
              ? `${cookingEntry.displayTitle} (${cookingEntry.variantLabel})`
              : cookingEntry.displayTitle
          }
          personen={cookingEntry.entry.personen}
          checklist={cookingChecklist}
          isOnShoppingList={true}
          onConfirm={handleConfirmCookedDish}
          returnFocusRef={cookedTriggerRef}
        />
      )}
    </div>
  );
}
