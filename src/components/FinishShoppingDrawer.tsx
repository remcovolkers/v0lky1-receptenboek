import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Info, PackagePlus, Plus, X } from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import { SupermarketSection } from '../types/recipe';
import { FinishShoppingPlan } from '../utils/shoppingList';

export interface FinishShoppingConfirmSelection {
  turnOnIds: string[];
  newCustomItems: Array<{ label: string; afdeling: SupermarketSection }>;
  clearAllEntries: boolean;
}

interface FinishShoppingDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  plan: FinishShoppingPlan;
  mode: 'shopping-list' | 'recipe';
  hasEntries?: boolean;
  onConfirm: (selection: FinishShoppingConfirmSelection) => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

export function FinishShoppingDrawer({
  isOpen,
  onClose,
  plan,
  mode,
  hasEntries = false,
  onConfirm,
  returnFocusRef,
}: FinishShoppingDrawerProps) {
  const { activeKitchen } = usePantry();
  const [selectedPantryIds, setSelectedPantryIds] = useState<Set<string>>(
    () => new Set()
  );
  const [selectedCustomIds, setSelectedCustomIds] = useState<Set<string>>(
    () => new Set()
  );
  const [clearAllEntries, setClearAllEntries] = useState(false);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  // Initialiseer standaardselectie elke keer dat de drawer opent
  useEffect(() => {
    if (!isOpen) return;
    setSelectedPantryIds(new Set(plan.toAddToPantry.map((item) => item.pantryId)));
    setSelectedCustomIds(new Set());
    setClearAllEntries(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useDialogFocusTrap({
    isOpen,
    onClose,
    dialogRef,
    initialFocusRef: closeButtonRef,
    returnFocusRef,
  });

  if (!isOpen) return null;

  const togglePantryId = (pantryId: string) => {
    setSelectedPantryIds((prev) => {
      const next = new Set(prev);
      if (next.has(pantryId)) {
        next.delete(pantryId);
      } else {
        next.add(pantryId);
      }
      return next;
    });
  };

  const toggleCustomId = (customItemId: string) => {
    setSelectedCustomIds((prev) => {
      const next = new Set(prev);
      if (next.has(customItemId)) {
        next.delete(customItemId);
      } else {
        next.add(customItemId);
      }
      return next;
    });
  };

  const totalToAddCount = selectedPantryIds.size + selectedCustomIds.size;
  const showClearEntriesOption =
    mode === 'shopping-list' && plan.isAllCheckedInCart && hasEntries;
  const isRecipeCloseOnly = mode === 'recipe' && totalToAddCount === 0;

  const handleConfirm = () => {
    if (isRecipeCloseOnly) {
      onClose();
      return;
    }

    const newCustomItems = plan.optionalCustomFood
      .filter((item) => selectedCustomIds.has(item.customItemId))
      .map((item) => ({ label: item.label, afdeling: item.afdeling }));

    onConfirm({
      turnOnIds: Array.from(selectedPantryIds),
      newCustomItems,
      clearAllEntries: showClearEntriesOption ? clearAllEntries : false,
    });
  };

  const confirmLabel =
    totalToAddCount > 0
      ? `Toevoegen aan voorraad (${totalToAddCount}) · ${activeKitchen.name}`
      : mode === 'shopping-list'
      ? `Winkelen afronden · ${activeKitchen.name}`
      : 'Sluiten';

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
        className="drawer-panel cycle-drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="finish-shopping-title"
        tabIndex={-1}
      >
        <div className="drawer-header">
          <div className="drawer-title-group">
            <h2 id="finish-shopping-title">
              {mode === 'shopping-list'
                ? 'Klaar met winkelen'
                : 'Toevoegen aan voorraad'}
            </h2>
            <span className="drawer-subtitle">
              Voorraad {activeKitchen.name} · {plan.totalCheckedCount}{' '}
              {plan.totalCheckedCount === 1
                ? 'afgevinkt product'
                : 'afgevinkte producten'}
            </span>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Sluit klaar met winkelen"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div
          className="drawer-body cycle-drawer-body"
          tabIndex={0}
          role="region"
          aria-label="Overzicht van producten om aan je voorraadkast toe te voegen"
        >
          <p className="drawer-intro">
            {mode === 'shopping-list'
              ? 'Controleer welke gekochte producten je nu op voorraad wilt zetten. Afgevinkte regels worden opgeruimd; je gekozen gerechten blijven klaarstaan om te koken.'
              : 'Zet je gekochte ingrediënten direct in je vaste voorraadkast zodat alle receptprijzen direct mee-updaten.'}
          </p>

          {plan.toAddToPantry.length > 0 && (
            <section
              className="cycle-section"
              aria-labelledby="finish-add-heading"
            >
              <div className="cycle-section-head">
                <h3 id="finish-add-heading" className="pantry-group-title">
                  Naar je voorraadkast
                </h3>
                <span className="cycle-section-count">
                  {
                    plan.toAddToPantry.filter((i) =>
                      selectedPantryIds.has(i.pantryId)
                    ).length
                  }{' '}
                  / {plan.toAddToPantry.length}
                </span>
              </div>
              <ul className="cycle-item-list">
                {plan.toAddToPantry.map((item) => {
                  const isSelected = selectedPantryIds.has(item.pantryId);
                  return (
                    <li key={item.pantryId}>
                      <button
                        type="button"
                        className={`cycle-row${
                          isSelected ? ' cycle-row--add' : ' cycle-row--muted'
                        }`}
                        aria-pressed={isSelected}
                        onClick={() => togglePantryId(item.pantryId)}
                      >
                        <span className="cycle-row-main">
                          <span className="cycle-row-title">{item.label}</span>
                          <span className="cycle-row-meta">
                            {item.detailText
                              ? `${item.detailText} · ${item.afdeling}`
                              : item.afdeling}
                          </span>
                        </span>
                        <span
                          className={`cycle-status-pill${
                            isSelected
                              ? ' cycle-status-pill--in'
                              : ' cycle-status-pill--skip'
                          }`}
                        >
                          <span className="sr-only">, status: </span>
                          {isSelected ? (
                            <>
                              <Check size={14} aria-hidden="true" />
                              <span>Op voorraad</span>
                            </>
                          ) : (
                            <span>Overslaan</span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {plan.choiceItems.length > 0 && (
            <section
              className="cycle-section"
              aria-labelledby="finish-choice-heading"
            >
              <h3 id="finish-choice-heading" className="pantry-group-title">
                Welke heb je gekocht?
              </h3>
              {plan.choiceItems.map((choice) => (
                <div key={choice.key} className="cycle-choice-group">
                  <p className="cycle-choice-prompt">
                    Voor <strong>{choice.promptLabel}</strong>: tik aan welke je
                    hebt meegenomen
                  </p>
                  <ul className="cycle-item-list">
                    {choice.options.map((opt) => {
                      const isSelected = selectedPantryIds.has(opt.pantryId);
                      return (
                        <li key={opt.pantryId}>
                          <button
                            type="button"
                            className={`cycle-row${
                              isSelected ? ' cycle-row--add' : ' cycle-row--muted'
                            }`}
                            aria-pressed={isSelected}
                            onClick={() => togglePantryId(opt.pantryId)}
                          >
                            <span className="cycle-row-main">
                              <span className="cycle-row-title">{opt.label}</span>
                              <span className="cycle-row-meta">{opt.afdeling}</span>
                            </span>
                            <span
                              className={`cycle-status-pill${
                                isSelected
                                  ? ' cycle-status-pill--in'
                                  : ' cycle-status-pill--skip'
                              }`}
                            >
                              <span className="sr-only">, status: </span>
                              {isSelected ? (
                                <>
                                  <Check size={14} aria-hidden="true" />
                                  <span>Op voorraad</span>
                                </>
                              ) : (
                                <>
                                  <Plus size={14} aria-hidden="true" />
                                  <span>Kies</span>
                                </>
                              )}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </section>
          )}

          {plan.optionalCustomFood.length > 0 && (
            <section
              className="cycle-section"
              aria-labelledby="finish-custom-heading"
            >
              <h3 id="finish-custom-heading" className="pantry-group-title">
                Losse voeding — ook in voorraadkast?
              </h3>
              <ul className="cycle-item-list">
                {plan.optionalCustomFood.map((item) => {
                  const isSelected = selectedCustomIds.has(item.customItemId);
                  return (
                    <li key={item.customItemId}>
                      <button
                        type="button"
                        className={`cycle-row${
                          isSelected ? ' cycle-row--add' : ' cycle-row--muted'
                        }`}
                        aria-pressed={isSelected}
                        onClick={() => toggleCustomId(item.customItemId)}
                      >
                        <span className="cycle-row-main">
                          <span className="cycle-row-title">{item.label}</span>
                          <span className="cycle-row-meta">
                            Eigen item · {item.afdeling}
                          </span>
                        </span>
                        <span
                          className={`cycle-status-pill${
                            isSelected
                              ? ' cycle-status-pill--in'
                              : ' cycle-status-pill--skip'
                          }`}
                        >
                          <span className="sr-only">, status: </span>
                          {isSelected ? (
                            <>
                              <Check size={14} aria-hidden="true" />
                              <span>Op voorraad</span>
                            </>
                          ) : (
                            <>
                              <Plus size={14} aria-hidden="true" />
                              <span>Voeg toe</span>
                            </>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {plan.alreadyInPantryForced.length > 0 && (
            <div className="cycle-info-note">
              <Info size={16} aria-hidden="true" />
              <span>
                <strong>Blijven al op voorraad:</strong>{' '}
                {plan.alreadyInPantryForced.map((i) => i.label).join(', ')}.
              </span>
            </div>
          )}

          {plan.nonFoodSkipped.length > 0 && (
            <div className="cycle-info-note">
              <Info size={16} aria-hidden="true" />
              <span>
                <strong>Overig (niet in keuken-voorraad):</strong>{' '}
                {plan.nonFoodSkipped.map((i) => i.label).join(', ')}{' '}
                {plan.nonFoodSkipped.length === 1 ? 'wordt' : 'worden'} afgerond
                zonder op voorraad te zetten.
              </span>
            </div>
          )}

        </div>

        <div className="drawer-footer cycle-drawer-footer">
          {showClearEntriesOption && (
            <label className="cycle-option-checkbox cycle-option-checkbox--footer">
              <input
                type="checkbox"
                className="check-input"
                checked={clearAllEntries}
                onChange={(event) => setClearAllEntries(event.target.checked)}
              />
              <span className="cycle-option-copy">
                <span className="cycle-option-title">
                  Ook gekozen gerechten van boodschappenlijst halen
                </span>
                <span className="cycle-option-hint">
                  Laat uit als je de gerechten klaar wilt houden voor &ldquo;Gekookt&rdquo;.
                </span>
              </span>
            </label>
          )}
          <button
            type="button"
            className={`btn ${
              isRecipeCloseOnly ? 'btn-secondary' : 'btn-primary'
            } drawer-done-btn`}
            onClick={handleConfirm}
          >
            {!isRecipeCloseOnly && <PackagePlus size={18} aria-hidden="true" />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
