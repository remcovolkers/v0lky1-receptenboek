import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ChevronUp,
  PackageCheck,
  Plus,
  Utensils,
  X,
} from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import { PostCookPantryChecklist, PostCookPantryItem } from '../utils/pantry';

export interface CookedPantryConfirmSelection {
  turnOffIds: string[];
  turnOnIds: string[];
  removeFromShoppingList: boolean;
  resetRecipeChecks: boolean;
}

interface CookedPantryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  personen: number;
  checklist: PostCookPantryChecklist;
  isOnShoppingList: boolean;
  hasRecipeChecks?: boolean;
  onConfirm: (selection: CookedPantryConfirmSelection) => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

export function CookedPantryDrawer({
  isOpen,
  onClose,
  title,
  personen,
  checklist,
  isOnShoppingList,
  hasRecipeChecks = false,
  onConfirm,
  returnFocusRef,
}: CookedPantryDrawerProps) {
  const { activeKitchen } = usePantry();
  const [markedOutIds, setMarkedOutIds] = useState<Set<string>>(() => new Set());
  const [markedLeftoverIds, setMarkedLeftoverIds] = useState<Set<string>>(
    () => new Set()
  );
  const [showLeftovers, setShowLeftovers] = useState(false);
  const [removeFromShoppingList, setRemoveFromShoppingList] = useState(false);
  const [resetRecipeChecks, setResetRecipeChecks] = useState(false);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setMarkedOutIds(new Set());
    setMarkedLeftoverIds(new Set());
    // Als niets uit dit recept op voorraad stond maar er wel items gebruikt zijn, klap restjes direct open
    setShowLeftovers(
      checklist.inPantryItems.length === 0 &&
        checklist.notInPantryItems.length > 0
    );
    setRemoveFromShoppingList(isOnShoppingList);
    setResetRecipeChecks(hasRecipeChecks);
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

  const toggleOut = (pantryId: string) => {
    setMarkedOutIds((prev) => {
      const next = new Set(prev);
      if (next.has(pantryId)) {
        next.delete(pantryId);
      } else {
        next.add(pantryId);
      }
      return next;
    });
  };

  const toggleLeftover = (pantryId: string) => {
    setMarkedLeftoverIds((prev) => {
      const next = new Set(prev);
      if (next.has(pantryId)) {
        next.delete(pantryId);
      } else {
        next.add(pantryId);
      }
      return next;
    });
  };

  const outCount = markedOutIds.size;
  const leftoverCount = markedLeftoverIds.size;

  const confirmLabel =
    outCount > 0 && leftoverCount > 0
      ? `Voorraad ${activeKitchen.name} bijwerken (${outCount} op, ${leftoverCount} erbij)`
      : outCount > 0
      ? `Markeer ${outCount} ${outCount === 1 ? 'item' : 'items'} als op · ${activeKitchen.name}`
      : leftoverCount > 0
      ? `Zet ${leftoverCount} ${
          leftoverCount === 1 ? 'restje' : 'restjes'
        } op voorraad · ${activeKitchen.name}`
      : `Alles nog in huis (${activeKitchen.name}) — afronden`;

  const formatItemMeta = (item: PostCookPantryItem): string => {
    if (item.usedQuantityText) {
      return `Gebruikt: ${item.usedQuantityText}`;
    }
    if (item.isChoiceOption) {
      return 'Keuze in recept';
    }
    return 'Naar smaak / gebruikt';
  };

  const renderInPantryRow = (item: PostCookPantryItem) => {
    const isOut = markedOutIds.has(item.pantryId);
    return (
      <li key={item.pantryId}>
        <button
          type="button"
          className={`cycle-row${isOut ? ' cycle-row--out' : ' cycle-row--in'}`}
          aria-pressed={isOut}
          onClick={() => toggleOut(item.pantryId)}
        >
          <span className="cycle-row-main">
            <span className="cycle-row-title">{item.label}</span>
            <span className="cycle-row-meta">{formatItemMeta(item)}</span>
          </span>
          <span
            className={`cycle-status-pill${
              isOut ? ' cycle-status-pill--out' : ' cycle-status-pill--in'
            }`}
          >
            <span className="sr-only">, status: </span>
            {isOut ? (
              <span>Op</span>
            ) : (
              <>
                <Check size={14} aria-hidden="true" />
                <span>In huis</span>
              </>
            )}
          </span>
        </button>
      </li>
    );
  };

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
        aria-labelledby="cooked-pantry-title"
        tabIndex={-1}
      >
        <div className="drawer-header">
          <div className="drawer-title-group">
            <h2 id="cooked-pantry-title">Gekookt! Wat is nu op?</h2>
            <span className="drawer-subtitle">
              Voorraad {activeKitchen.name} · {title} · {personen} pers.
            </span>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label="Sluit voorraad bijwerken na koken"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div
          className="drawer-body cycle-drawer-body"
          tabIndex={0}
          role="region"
          aria-label="Gebruikte ingrediënten na het koken"
        >
          <p className="drawer-intro">
            Tik aan wat inmiddels <strong>op</strong> is — de rest blijft gewoon
            op voorraad staan.
          </p>

          {checklist.inPantryItems.length === 0 ? (
            <div className="cycle-empty-note">
              <Utensils size={18} aria-hidden="true" />
              <span>
                Geen van de gebruikte ingrediënten stond op dit moment in je
                voorraadkast.
              </span>
            </div>
          ) : (
            <>
              {checklist.perishableOrNonDefault.length > 0 && (
                <section
                  className="cycle-section"
                  aria-labelledby="cooked-perishable-heading"
                >
                  <div className="cycle-section-head">
                    <h3
                      id="cooked-perishable-heading"
                      className="pantry-group-title"
                    >
                      Vers, vlees, zuivel &amp; snel op
                    </h3>
                    <span className="cycle-section-count">
                      {checklist.perishableOrNonDefault.length}
                    </span>
                  </div>
                  <ul className="cycle-item-list">
                    {checklist.perishableOrNonDefault.map(renderInPantryRow)}
                  </ul>
                </section>
              )}

              {checklist.pantryStaples.length > 0 && (
                <section
                  className="cycle-section"
                  aria-labelledby="cooked-staples-heading"
                >
                  <div className="cycle-section-head">
                    <h3 id="cooked-staples-heading" className="pantry-group-title">
                      Basiskruiden, olie &amp; houdbaar
                    </h3>
                    <span className="cycle-section-count">
                      {checklist.pantryStaples.length}
                    </span>
                  </div>
                  <ul className="cycle-item-list">
                    {checklist.pantryStaples.map(renderInPantryRow)}
                  </ul>
                </section>
              )}
            </>
          )}

          {checklist.notInPantryItems.length > 0 && (
            <section
              className="cycle-leftover-box"
              aria-labelledby="cooked-leftover-toggle"
            >
              <button
                id="cooked-leftover-toggle"
                type="button"
                className="cycle-leftover-toggle"
                aria-expanded={showLeftovers}
                onClick={() => setShowLeftovers((v) => !v)}
              >
                <span className="cycle-leftover-toggle-text">
                  <span className="cycle-leftover-title">
                    Niet op voorraad ({checklist.notInPantryItems.length}) — iets
                    van overgehouden?
                  </span>
                  <span className="cycle-leftover-sub">
                    Tik aan als je bijv. een half pakje of potje overhoudt
                  </span>
                </span>
                {showLeftovers ? (
                  <ChevronUp size={18} aria-hidden="true" />
                ) : (
                  <ChevronDown size={18} aria-hidden="true" />
                )}
              </button>

              {showLeftovers && (
                <ul className="cycle-item-list cycle-leftover-list">
                  {checklist.notInPantryItems.map((item) => {
                    const isLeftover = markedLeftoverIds.has(item.pantryId);
                    return (
                      <li key={item.pantryId}>
                        <button
                          type="button"
                          className={`cycle-row${
                            isLeftover ? ' cycle-row--add' : ' cycle-row--muted'
                          }`}
                          aria-pressed={isLeftover}
                          onClick={() => toggleLeftover(item.pantryId)}
                        >
                          <span className="cycle-row-main">
                            <span className="cycle-row-title">{item.label}</span>
                            <span className="cycle-row-meta">
                              {formatItemMeta(item)}
                            </span>
                          </span>
                          <span
                            className={`cycle-status-pill${
                              isLeftover
                                ? ' cycle-status-pill--in'
                                : ' cycle-status-pill--skip'
                            }`}
                          >
                            <span className="sr-only">, status: </span>
                            {isLeftover ? (
                              <>
                                <Check size={14} aria-hidden="true" />
                                <span>Overgehouden</span>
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
              )}
            </section>
          )}

        </div>

        <div className="drawer-footer cycle-drawer-footer">
          {(isOnShoppingList || hasRecipeChecks) && (
            <div className="cycle-options-group cycle-options-group--footer">
              {isOnShoppingList && (
                <label className="cycle-option-checkbox cycle-option-checkbox--footer">
                  <input
                    type="checkbox"
                    className="check-input"
                    checked={removeFromShoppingList}
                    onChange={(event) =>
                      setRemoveFromShoppingList(event.target.checked)
                    }
                  />
                  <span className="cycle-option-copy">
                    <span className="cycle-option-title">
                      Haal dit gerecht ook van boodschappenlijst
                    </span>
                  </span>
                </label>
              )}

              {hasRecipeChecks && (
                <label className="cycle-option-checkbox cycle-option-checkbox--footer">
                  <input
                    type="checkbox"
                    className="check-input"
                    checked={resetRecipeChecks}
                    onChange={(event) =>
                      setResetRecipeChecks(event.target.checked)
                    }
                  />
                  <span className="cycle-option-copy">
                    <span className="cycle-option-title">
                      Reset kookvinkjes van dit recept
                    </span>
                  </span>
                </label>
              )}
            </div>
          )}

          <button
            type="button"
            className="btn btn-primary drawer-done-btn"
            onClick={() =>
              onConfirm({
                turnOffIds: Array.from(markedOutIds),
                turnOnIds: Array.from(markedLeftoverIds),
                removeFromShoppingList: isOnShoppingList
                  ? removeFromShoppingList
                  : false,
                resetRecipeChecks: hasRecipeChecks ? resetRecipeChecks : false,
              })
            }
          >
            <PackageCheck size={18} aria-hidden="true" />
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
