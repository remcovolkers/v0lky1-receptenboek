import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Plus, Search, X } from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { getRecipeRole } from '../data/recipes';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import { Recipe } from '../types/recipe';
import { MAX_ADDONS } from '../utils/compose';
import {
  formatOverviewCostDisplay,
  getRecipeOverviewMetrics,
} from '../utils/variants';

interface AddOnPickerDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  primaryRecipe: Recipe;
  selectedAddonIds: string[];
  onToggleAddon: (recipeId: string) => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

export function AddOnPickerDrawer({
  isOpen,
  onClose,
  primaryRecipe,
  selectedAddonIds,
  onToggleAddon,
  returnFocusRef,
}: AddOnPickerDrawerProps) {
  const [query, setQuery] = useState('');
  const { effectiveRecipes, catalog, activePantryIds, pinnedIdSet } = usePantry();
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
  }, [isOpen, primaryRecipe.id]);

  useDialogFocusTrap({
    isOpen,
    onClose,
    dialogRef,
    initialFocusRef: isCoarsePointer ? closeButtonRef : searchRef,
    returnFocusRef,
  });

  const recommendedSet = useMemo(
    () => new Set(primaryRecipe.aanbevolenErbij?.receptIds ?? []),
    [primaryRecipe]
  );

  const candidates = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return effectiveRecipes
      .filter((r) => r.id !== primaryRecipe.id)
      .filter((r) => {
        if (!normalized) return true;
        return (
          r.titel.toLowerCase().includes(normalized) ||
          r.categorie.toLowerCase().includes(normalized) ||
          (r.keukens ?? []).some((k) => k.toLowerCase().includes(normalized)) ||
          r.boodschappen.some((g) =>
            g.items.some((i) => i.name.toLowerCase().includes(normalized))
          )
        );
      })
      .sort((a, b) => {
        const aRec = recommendedSet.has(a.id) ? 0 : 1;
        const bRec = recommendedSet.has(b.id) ? 0 : 1;
        if (aRec !== bRec) return aRec - bRec;

        const aPin = pinnedIdSet.has(a.id) ? 0 : 1;
        const bPin = pinnedIdSet.has(b.id) ? 0 : 1;
        if (aPin !== bPin) return aPin - bPin;

        const aSide = getRecipeRole(a) !== 'hoofdgerecht' ? 0 : 1;
        const bSide = getRecipeRole(b) !== 'hoofdgerecht' ? 0 : 1;
        return aSide - bSide;
      });
  }, [effectiveRecipes, primaryRecipe.id, query, recommendedSet, pinnedIdSet]);

  if (!isOpen) return null;

  const atLimit = selectedAddonIds.length >= MAX_ADDONS;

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
        aria-labelledby="addon-picker-title"
        tabIndex={-1}
      >
        <div className="drawer-header">
          <h2 id="addon-picker-title">Recept erbij combineren</h2>
          <button
            ref={closeButtonRef}
            type="button"
            className="icon-action-btn"
            onClick={onClose}
            aria-label="Sluit receptkiezer"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div
          className="drawer-body"
          tabIndex={0}
          role="region"
          aria-label="Beschikbare recepten om te combineren"
        >
          <p className="drawer-intro">
            Kies tot <strong>{MAX_ADDONS} recepten</strong> om samen met{' '}
            <strong>{primaryRecipe.titel}</strong> te koken. Boodschappen,
            schaling en A4-printkaart worden direct samengevoegd.
          </p>

          <div className="search-input-wrap picker-search-wrap">
            <Search size={18} className="search-icon" aria-hidden="true" />
            <label htmlFor="addon-picker-search" className="sr-only">
              Zoek een recept om erbij te doen
            </label>
            <input
              ref={searchRef}
              id="addon-picker-search"
              type="search"
              className="search-input"
              placeholder="Zoek bijgerecht, vlees of saus..."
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

          {atLimit && (
            <p className="picker-limit-note" role="status">
              Maximaal {MAX_ADDONS} bijgerechten actief — tik op een gekozen
              recept om ruimte te maken.
            </p>
          )}

          {candidates.length === 0 ? (
            <div className="picker-empty">
              <p>Geen recepten gevonden voor &ldquo;{query}&rdquo;.</p>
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
              {candidates.map((candidate) => {
                const isSelected = selectedAddonIds.includes(candidate.id);
                const disabled = !isSelected && atLimit;
                const role = getRecipeRole(candidate);
                const isRecommended = recommendedSet.has(candidate.id);
                const candidateMetrics = getRecipeOverviewMetrics(
                  candidate,
                  catalog,
                  activePantryIds
                );

                return (
                  <li key={candidate.id}>
                    <button
                      type="button"
                      className={`picker-item-btn${
                        isSelected ? ' picker-item-btn--selected' : ''
                      }`}
                      aria-pressed={isSelected}
                      disabled={disabled}
                      onClick={() => onToggleAddon(candidate.id)}
                    >
                      <span className="picker-item-main">
                        <span className="picker-item-title">
                          {candidate.titel}
                        </span>
                        <span className="picker-item-meta">
                          {pinnedIdSet.has(candidate.id) ? 'Vastgezet · ' : ''}
                          {isRecommended
                            ? 'Aanbevolen · '
                            : role !== 'hoofdgerecht'
                            ? 'Erbij · '
                            : ''}
                          {candidateMetrics.hasVariants
                            ? `${candidateMetrics.variantCount} versies · `
                            : ''}
                          {candidateMetrics.timeDisplay} ·{' '}
                          {formatOverviewCostDisplay(candidateMetrics)}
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
            Klaar ({selectedAddonIds.length} gekozen)
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
