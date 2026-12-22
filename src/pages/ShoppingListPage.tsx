import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Minus,
  PackagePlus,
  Pin,
  Plus,
  RotateCcw,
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
import { KitchenSwitcher } from '../components/KitchenSwitcher';
import { OverflowMenu, OverflowMenuItem } from '../components/OverflowMenu';
import { ShoppingRecipePickerDrawer } from '../components/ShoppingRecipePickerDrawer';
import { usePantry } from '../context/PantryContext';
import { useWakeLock } from '../hooks/useWakeLock';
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
    activeKitchen,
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
  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const finishTriggerRef = useRef<HTMLButtonElement | null>(null);
  const cookedTriggerRef = useRef<HTMLButtonElement | null>(null);
  const customInputRef = useRef<HTMLInputElement | null>(null);
  const undoButtonRef = useRef<HTMLButtonElement | null>(null);
  const toBuyHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const dishesHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const pantryCheckToggleRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    document.title = 'Boodschappen — Receptenboek';
  }, []);

  useEffect(() => {
    setFeedback(null);
    setFeedbackKind('info');
    setShowPantryCheck(false);
    setCookingEntry(null);
  }, [activeKitchen.id]);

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
  const allInStockOnly = hasEntries && shoppingList.totalToBuyCount === 0;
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
      setFeedback(
        'Kon niet automatisch kopiëren — kopieer de lijst eventueel handmatig.'
      );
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
    focusSoon(() => customInputRef.current);
  };

  const handleAddPinned = () => {
    const added = addPinnedRecipesToShoppingList();
    if (added > 0) {
      setFeedbackKind('info');
      setFeedback(
        `${added} vastgezet${
          added === 1 ? ' recept' : 'te recepten'
        } op je boodschappenlijst gezet.`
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

  const overflowItems: OverflowMenuItem[] = [
    {
      id: 'wakelock',
      label: wakeLock.isActive ? 'Scherm aan (actief)' : 'Scherm wakker houden',
      icon: <Sun size={16} />,
      active: wakeLock.isActive,
      onSelect: () => void wakeLock.toggle(),
    },
    {
      id: 'copy',
      label: copiedJustNow ? 'Lijst gekopieerd!' : 'Kopieer lijst',
      icon: copiedJustNow ? <Check size={16} /> : <Copy size={16} />,
      onSelect: () => void handleCopyList(),
    },
    {
      id: 'pantry',
      label: 'Voorraad aanpassen',
      icon: <SlidersHorizontal size={16} />,
      onSelect: () =>
        openPantryDrawer({
          initialFilter:
            shoppingList.pantryIdsForDrawer.length > 0 ? 'recipe' : 'all',
          returnFocusRef: menuTriggerRef,
        }),
    },
    ...(shoppingList.checkedToBuyCount > 0
      ? [
          {
            id: 'clear-checks',
            label: 'Vinkjes wissen',
            icon: <RotateCcw size={16} />,
            onSelect: () => {
              clearCheckedShoppingItems();
              setFeedbackKind('info');
              setFeedback('Alle winkelvinkjes gewist.');
              focusSoon(() => toBuyHeadingRef.current);
            },
          },
        ]
      : []),
    {
      id: 'clear-all',
      label: 'Lijst leegmaken',
      icon: <Trash2 size={16} />,
      danger: true,
      onSelect: handleClearList,
    },
  ];

  const summaryLeft = allInStockOnly
    ? 'Alles in huis · € 0,00'
    : allCheckedInCart
    ? `Alles in karretje · ~${formatEuro(shoppingList.estimatedCost)}`
    : `${shoppingList.remainingToBuyCount} te halen${
        hasEntries ? ` · ~${formatEuro(shoppingList.estimatedCost)}` : ''
      }`;

  return (
    <div
      className={`shopping-page${
        shoppingList.checkedToBuyCount > 0 ? ' shopping-page--has-floating-cta' : ''
      }`}
    >
      <header className="editorial-page-head shopping-editorial-head">
        <h1 className="editorial-page-title">Boodschappen</h1>

        <div className="shopping-head-actions">
          <button
            ref={pickerTriggerRef}
            type="button"
            className="btn btn-outline btn-compact shopping-add-dish-btn"
            aria-haspopup="dialog"
            onClick={() => setIsPickerOpen(true)}
          >
            <Plus size={16} strokeWidth={2} aria-hidden="true" />
            <span>Gerecht</span>
          </button>

          {!isEmptyList && (
            <OverflowMenu
              items={overflowItems}
              ariaLabel="Meer acties voor boodschappenlijst"
              triggerRef={menuTriggerRef}
            />
          )}
        </div>
      </header>

      <KitchenSwitcher
        className="page-kitchen-switcher"
        ariaLabel={`Kies boodschappenlijst (actief: ${activeKitchen.name})`}
      />

      {!isEmptyList && (
        <div className="shopping-summary-strip">
          <span
            className={`shopping-summary-left${
              allInStockOnly || allCheckedInCart ? ' editorial-in-stock-text' : ''
            }`}
          >
            {summaryLeft}
          </span>

          {shoppingListEntryCount > 0 && (
            <button
              type="button"
              className="shopping-dishes-toggle-link"
              aria-expanded={dishesExpandedOnMobile}
              onClick={() => setDishesExpandedOnMobile((v) => !v)}
            >
              <span>
                {shoppingListEntryCount}{' '}
                {shoppingListEntryCount === 1 ? 'gerecht' : 'gerechten'}
              </span>
              {dishesExpandedOnMobile ? (
                <ChevronUp size={15} aria-hidden="true" />
              ) : (
                <ChevronDown size={15} aria-hidden="true" />
              )}
            </button>
          )}
        </div>
      )}

      {(feedback || canUndoClearShoppingList || showCycleUndo) && (
        <div
          className="status-banner shopping-status-banner"
          role="status"
          aria-live="polite"
        >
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
              <Undo2 size={15} aria-hidden="true" />
              <span>Ongedaan maken</span>
            </button>
          ) : showCycleUndo && (feedbackKind === 'cycle' || !feedback) ? (
            <button
              ref={undoButtonRef}
              type="button"
              className="btn btn-secondary shopping-undo-btn"
              onClick={handleUndoCycleAction}
            >
              <Undo2 size={15} aria-hidden="true" />
              <span>Ongedaan maken</span>
            </button>
          ) : null}
        </div>
      )}

      {isEmptyList ? (
        <div className="shopping-empty-editorial">
          <p className="editorial-inline-note">
            Kies één of meer gerechten of voeg direct een los item toe. Je
            voorraadkast telt automatisch mee.
          </p>

          <div className="shopping-empty-actions">
            <button
              type="button"
              className="btn btn-primary"
              aria-haspopup="dialog"
              onClick={(event) => {
                pickerTriggerRef.current = event.currentTarget;
                setIsPickerOpen(true);
              }}
            >
              <Plus size={17} aria-hidden="true" />
              <span>Gerecht toevoegen</span>
            </button>

            {pinnedIds.length > 0 && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleAddPinned}
              >
                <Pin size={16} aria-hidden="true" />
                <span>
                  Zet {pinnedIds.length} vastgezet
                  {pinnedIds.length === 1 ? ' recept' : 'te recepten'} op lijst
                </span>
              </button>
            )}
          </div>

          <section
            className="shopping-custom-inline"
            aria-label="Los boodschappenitem toevoegen"
          >
            <h2 className="aisle-heading">Los item toevoegen</h2>
            <form className="shopping-custom-form" onSubmit={handleAddCustomSubmit}>
              <div className="shopping-custom-field">
                <label htmlFor="shopping-custom-input" className="sr-only">
                  Los boodschappenitem
                </label>
                <input
                  ref={customInputRef}
                  id="shopping-custom-input"
                  type="text"
                  className="editorial-text-input"
                  placeholder="Bijv. WC-papier, appels, bier…"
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
                  <Plus size={16} aria-hidden="true" />
                  <span>Toevoegen</span>
                </button>
              </div>
            </form>
          </section>
        </div>
      ) : (
        <div className="shopping-editorial-grid">
          <div className="shopping-checklist-col">
            <h2 ref={toBuyHeadingRef} tabIndex={-1} className="sr-only">
              Nog te halen
            </h2>

            {shoppingList.toBuyGroups.length === 0 ? (
              <div className="shopping-all-stocked-editorial">
                <p>
                  <strong>Alles staat al in je voorraadkast</strong> — tik bij een
                  gerecht op <em>Gekookt</em> zodra je klaar bent, of check
                  hieronder grote hoeveelheden.
                </p>
              </div>
            ) : (
              shoppingList.toBuyGroups.map((group) => (
                <section
                  key={group.afdeling}
                  className="grocery-group"
                  aria-label={group.afdeling}
                >
                  <h3 className="aisle-heading aisle-heading--accent">
                    {group.afdeling}
                  </h3>
                  <ul className="hairline-list">
                    {group.items.map((item) => (
                      <li key={item.key} className="shopping-hairline-item">
                        <label
                          className={`editorial-check-row${
                            item.isChecked ? ' editorial-check-row--checked' : ''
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
                            <span className="shopping-item-sub">
                              {item.sourceTitles.length > 0 && (
                                <span>{item.sourceTitles.join(' · ')}</span>
                              )}
                              {item.wasQuantityChanged && (
                                <span className="editorial-recipe-modified">
                                  {item.sourceTitles.length > 0 ? ' · ' : ''}
                                  Aangepast
                                </span>
                              )}
                              {item.isForcedToBuy && (
                                <span>
                                  {item.sourceTitles.length > 0 ||
                                  item.wasQuantityChanged
                                    ? ' · '
                                    : ''}
                                  Toch halen
                                </span>
                              )}
                            </span>
                          </span>
                        </label>

                        {item.isForcedToBuy && (
                          <button
                            type="button"
                            className="btn btn-outline btn-compact shopping-inline-action"
                            onClick={() =>
                              handleMoveBackToPantry(item.key, item.displayName)
                            }
                            title="Terugplaatsen naar Al op voorraad"
                          >
                            Op voorraad
                          </button>
                        )}

                        {item.isCustom && item.customItemId && (
                          <button
                            type="button"
                            className="icon-action-btn shopping-custom-delete-btn"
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
                </section>
              ))
            )}

            {shoppingList.pantryCheckCount > 0 && (
              <section
                className="shopping-pantry-check-editorial"
                aria-label="Al op voorraad — even checken"
              >
                <button
                  ref={pantryCheckToggleRef}
                  type="button"
                  className="shopping-pantry-editorial-toggle"
                  aria-expanded={showPantryCheck}
                  onClick={() => setShowPantryCheck((prev) => !prev)}
                >
                  <span className="editorial-in-stock-text">
                    Al op voorraad — even checken ({shoppingList.pantryCheckCount})
                  </span>
                  {showPantryCheck ? (
                    <ChevronUp size={17} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={17} aria-hidden="true" />
                  )}
                </button>

                {showPantryCheck && (
                  <ul className="hairline-list">
                    {shoppingList.pantryCheckItems.map((item) => (
                      <li key={item.key} className="shopping-pantry-hairline-row">
                        <div className="shopping-pantry-check-info">
                          <span className="shopping-pantry-check-name">
                            {item.displayName}
                          </span>
                          <span className="shopping-pantry-check-detail">
                            {item.quantityText
                              ? `Nodig: ${item.quantityText}`
                              : 'Naar smaak / voor bakken'}
                            {item.sourceTitles.length > 0
                              ? ` · ${item.sourceTitles.join(' · ')}`
                              : ''}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-outline btn-compact shopping-force-buy-link"
                          onClick={() =>
                            handleForceBuyFromPantry(item.key, item.displayName)
                          }
                        >
                          <Plus size={15} aria-hidden="true" />
                          <span>Toch halen</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}
          </div>

          <aside className="shopping-side-col" aria-label="Gekozen gerechten en losse items">
            <section
              className={`shopping-dishes-editorial${
                !dishesExpandedOnMobile
                  ? ' shopping-dishes-editorial--collapsed-mobile'
                  : ''
              }`}
              aria-label="Gekozen gerechten"
            >
              <div className="shopping-side-head">
                <h2
                  ref={dishesHeadingRef}
                  tabIndex={-1}
                  className="aisle-heading"
                >
                  Gekozen gerechten ({shoppingListEntryCount})
                </h2>
              </div>

              {shoppingList.resolvedEntries.length === 0 ? (
                <p className="editorial-inline-note">
                  Nog geen gerechten gekozen — je hebt alleen losse items.
                </p>
              ) : (
                <ul className="hairline-list">
                  {shoppingList.resolvedEntries.map((resolved) => {
                    const variants = resolved.hasVariants
                      ? getRecipeVariants(resolved.baseRecipe)
                      : [];

                    return (
                      <li
                        key={resolved.entry.id}
                        className="shopping-dish-hairline-row"
                      >
                        <div className="shopping-entry-top">
                          <Link
                            to={resolved.recipeUrl}
                            className="shopping-entry-link"
                          >
                            <span className="shopping-entry-link-text">
                              {resolved.displayTitle}
                              <ArrowUpRight
                                size={14}
                                className="shopping-entry-link-icon"
                                aria-hidden="true"
                              />
                            </span>
                          </Link>

                          <button
                            type="button"
                            className="icon-action-btn shopping-entry-remove-btn"
                            aria-label={`Verwijder ${resolved.baseRecipe.titel} van boodschappenlijst`}
                            title="Verwijderen van lijst"
                            onClick={() =>
                              handleRemoveEntry(
                                resolved.entry.id,
                                resolved.baseRecipe.titel
                              )
                            }
                          >
                            <X size={17} aria-hidden="true" />
                          </button>
                        </div>

                        <div className="shopping-entry-controls">
                          <div
                            className="inline-stepper"
                            role="group"
                            aria-label={`Aantal personen voor ${resolved.baseRecipe.titel}`}
                          >
                            <button
                              type="button"
                              className="inline-stepper-btn"
                              disabled={resolved.entry.personen <= MIN_PERSONEN}
                              aria-label={`Minder personen voor ${resolved.baseRecipe.titel}`}
                              onClick={() =>
                                updateShoppingEntryPersonen(
                                  resolved.entry.id,
                                  resolved.entry.personen - 1
                                )
                              }
                            >
                              <Minus size={15} aria-hidden="true" />
                            </button>
                            <span className="inline-stepper-value">
                              {resolved.entry.personen} pers.
                            </span>
                            <button
                              type="button"
                              className="inline-stepper-btn"
                              disabled={resolved.entry.personen >= MAX_PERSONEN}
                              aria-label={`Meer personen voor ${resolved.baseRecipe.titel}`}
                              onClick={() =>
                                updateShoppingEntryPersonen(
                                  resolved.entry.id,
                                  resolved.entry.personen + 1
                                )
                              }
                            >
                              <Plus size={15} aria-hidden="true" />
                            </button>
                          </div>

                          <button
                            type="button"
                            className="btn btn-outline btn-compact shopping-cooked-link"
                            aria-haspopup="dialog"
                            aria-label={`Gekookt — werk voorraad bij voor ${resolved.baseRecipe.titel}`}
                            onClick={(event) => {
                              cookedTriggerRef.current = event.currentTarget;
                              setCookingEntry(resolved);
                            }}
                          >
                            <Utensils size={14} aria-hidden="true" />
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
            </section>

            <section
              className="shopping-custom-inline"
              aria-label="Los item toevoegen"
            >
              <h2 className="aisle-heading">Los item toevoegen</h2>
              <form className="shopping-custom-form" onSubmit={handleAddCustomSubmit}>
                <div className="shopping-custom-field">
                  <label htmlFor="shopping-custom-input" className="sr-only">
                    Los boodschappenitem toevoegen
                  </label>
                  <input
                    ref={customInputRef}
                    id="shopping-custom-input"
                    type="text"
                    className="editorial-text-input"
                    placeholder="Bijv. WC-papier, appels, bier…"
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
                    <Plus size={16} aria-hidden="true" />
                    <span>Toevoegen</span>
                  </button>
                </div>
              </form>
            </section>
          </aside>
        </div>
      )}

      {shoppingList.checkedToBuyCount > 0 && (
        <div className="shopping-floating-finish screen-only">
          <button
            ref={finishTriggerRef}
            type="button"
            className="btn btn-primary shopping-floating-finish-btn"
            aria-haspopup="dialog"
            onClick={() => setIsFinishDrawerOpen(true)}
          >
            <PackagePlus size={18} aria-hidden="true" />
            <span>
              Klaar met winkelen · Zet {shoppingList.checkedToBuyCount} op
              voorraad
            </span>
          </button>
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
