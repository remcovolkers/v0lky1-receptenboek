import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Pin, Plus, Search, X } from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { getRecipeRole } from '../data/recipes';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import { getShortRecipeTitle } from '../utils/compose';
import {
  formatOverviewCostDisplay,
  getRecipeOverviewMetrics,
  matchRecipeSearchWithVariant,
  resolveRecipeVariant,
} from '../utils/variants';

interface ShoppingRecipePickerDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

export function ShoppingRecipePickerDrawer({
  isOpen,
  onClose,
  returnFocusRef,
}: ShoppingRecipePickerDrawerProps) {
  const [query, setQuery] = useState('');
  const {
    effectiveRecipes: allRecipes,
    getEffectiveRecipeById,
    activeKitchen,
    catalog,
    activePantryIds,
    pinnedIds,
    pinnedIdSet,
    pinnedConfigs,
    shoppingListEntryCount,
    isRecipeOnShoppingList,
    toggleRecipeOnShoppingList,
    addPinnedRecipesToShoppingList,
  } = usePantry();

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  const isCoarsePointer =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
    }
  }, [isOpen]);

  useDialogFocusTrap({
    isOpen,
    onClose,
    dialogRef,
    initialFocusRef: isCoarsePointer ? closeButtonRef : searchRef,
    returnFocusRef,
  });

  const missingPinnedCount = useMemo(
    () => pinnedIds.filter((id) => !isRecipeOnShoppingList(id)).length,
    [pinnedIds, isRecipeOnShoppingList]
  );

  const candidates = useMemo(() => {
    const trimmed = query.trim();
    return allRecipes
      .map((recipe) => {
        const match = matchRecipeSearchWithVariant(recipe, trimmed, []);
        return { recipe, match };
      })
      .filter(({ match }) => match.matched)
      .sort((a, b) => {
        const aPinned = pinnedIdSet.has(a.recipe.id) ? 0 : 1;
        const bPinned = pinnedIdSet.has(b.recipe.id) ? 0 : 1;
        if (aPinned !== bPinned) return aPinned - bPinned;

        const aSelected = isRecipeOnShoppingList(a.recipe.id) ? 0 : 1;
        const bSelected = isRecipeOnShoppingList(b.recipe.id) ? 0 : 1;
        if (aSelected !== bSelected) return aSelected - bSelected;

        const aMain = getRecipeRole(a.recipe) === 'hoofdgerecht' ? 0 : 1;
        const bMain = getRecipeRole(b.recipe) === 'hoofdgerecht' ? 0 : 1;
        if (aMain !== bMain) return aMain - bMain;

        return a.recipe.titel.localeCompare(b.recipe.titel, 'nl');
      });
  }, [allRecipes, query, pinnedIdSet, isRecipeOnShoppingList]);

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
        className="drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shopping-picker-title"
        tabIndex={-1}
      >
        <div className="drawer-header">
          <div className="drawer-title-group">
            <h2 id="shopping-picker-title">Gerecht op boodschappenlijst</h2>
            <span className="drawer-subtitle">
              Lijst {activeKitchen.name} ·{' '}
              {shoppingListEntryCount === 0
                ? 'Kies één of meer gerechten'
                : `${shoppingListEntryCount} ${
                    shoppingListEntryCount === 1 ? 'gerecht' : 'gerechten'
                  } gekozen`}
            </span>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="icon-action-btn"
            onClick={onClose}
            aria-label="Sluit gerechtkiezer"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div
          className="drawer-body"
          tabIndex={0}
          role="region"
          aria-label="Beschikbare gerechten voor boodschappenlijst"
        >
          <p className="drawer-intro">
            Tik gerechten aan om ze toe te voegen. Porties en varianten pas je
            daarna direct aan op je boodschappenlijst.
          </p>

          <div className="search-input-wrap picker-search-wrap">
            <Search size={18} className="search-icon" aria-hidden="true" />
            <label htmlFor="shopping-picker-search" className="sr-only">
              Zoek een gerecht om aan je boodschappenlijst toe te voegen
            </label>
            <input
              ref={searchRef}
              id="shopping-picker-search"
              type="search"
              className="search-input"
              placeholder="Zoek gerecht, ingrediënt of variant..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query.length > 0 && (
              <button
                type="button"
                className="search-clear-btn"
                onClick={() => {
                  setQuery('');
                  searchRef.current?.focus();
                }}
                aria-label="Zoektekst wissen"
              >
                <X size={18} aria-hidden="true" />
              </button>
            )}
          </div>

          {missingPinnedCount > 0 && !query.trim() && (
            <button
              type="button"
              className="btn btn-secondary shopping-picker-pinned-btn"
              onClick={() => addPinnedRecipesToShoppingList()}
            >
              <Pin size={16} aria-hidden="true" />
              <span>
                Zet {missingPinnedCount} vastgezet
                {missingPinnedCount === 1 ? ' recept' : 'te recepten'} op lijst
              </span>
            </button>
          )}

          {candidates.length === 0 ? (
            <div className="picker-empty">
              <p>Geen gerechten gevonden voor &ldquo;{query}&rdquo;.</p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setQuery('');
                  searchRef.current?.focus();
                }}
              >
                Zoekterm wissen
              </button>
            </div>
          ) : (
            <ul className="picker-list">
              {candidates.map(({ recipe, match }) => {
                const isSelected = isRecipeOnShoppingList(recipe.id);
                const role = getRecipeRole(recipe);
                const metrics = getRecipeOverviewMetrics(
                  recipe,
                  catalog,
                  activePantryIds
                );
                const savedPinConfig = pinnedIdSet.has(recipe.id)
                  ? pinnedConfigs[recipe.id]
                  : undefined;
                const savedAddonTitles = (savedPinConfig?.addonIds ?? [])
                  .map((addonId) => getEffectiveRecipeById(addonId))
                  .filter((r): r is NonNullable<typeof r> => Boolean(r))
                  .map((r) => getShortRecipeTitle(r.titel));
                const savedVariantLabel = savedPinConfig?.variantId
                  ? resolveRecipeVariant(recipe, savedPinConfig.variantId).active.label
                  : null;
                const displayTitle =
                  savedAddonTitles.length > 0
                    ? `${recipe.titel} + ${savedAddonTitles.join(' + ')}`
                    : recipe.titel;

                return (
                  <li key={recipe.id}>
                    <button
                      type="button"
                      className={`picker-item-btn${
                        isSelected ? ' picker-item-btn--selected' : ''
                      }`}
                      aria-pressed={isSelected}
                      onClick={() =>
                        toggleRecipeOnShoppingList(
                          recipe,
                          match.matchedVariant?.id ?? savedPinConfig?.variantId ?? null,
                          savedPinConfig?.addonIds ?? []
                        )
                      }
                    >
                      <span className="picker-item-main">
                        <span className="picker-item-title">{displayTitle}</span>
                        <span className="picker-item-meta">
                          {pinnedIdSet.has(recipe.id) ? 'Vastgezet · ' : ''}
                          {role !== 'hoofdgerecht' ? 'Erbij · ' : ''}
                          {match.matchedVariant
                            ? `Variant: ${match.matchedVariant.label} · `
                            : savedVariantLabel
                            ? `Variant: ${savedVariantLabel} · `
                            : metrics.hasVariants
                            ? `${metrics.variantCount} versies · `
                            : ''}
                          Basis {recipe.basisPersonen} pers. ·{' '}
                          {formatOverviewCostDisplay(metrics)}
                        </span>
                      </span>
                      <span className="picker-item-badge" aria-hidden="true">
                        {isSelected ? <Check size={18} /> : <Plus size={18} />}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="drawer-footer">
          <button
            type="button"
            className="btn btn-primary drawer-done-btn"
            onClick={onClose}
          >
            Klaar ({shoppingListEntryCount}{' '}
            {shoppingListEntryCount === 1 ? 'gerecht' : 'gerechten'})
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
