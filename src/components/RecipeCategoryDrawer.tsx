import { KeyboardEvent, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import {
  MAX_CUISINES_PER_RECIPE,
  RECIPE_CATEGORIES,
  RECIPE_CUISINES,
  RecipeCategory,
  RecipeCuisine,
} from '../types/recipe';
import { getCategoryIcon, getCuisineIcon } from '../utils/categoryIcons';
import { keukensEqual } from '../utils/recipeOverrides';

interface RecipeCategoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  recipeTitle: string;
  currentCategory: RecipeCategory;
  originalCategory: RecipeCategory;
  currentKeukens: RecipeCuisine[];
  originalKeukens: RecipeCuisine[];
  onSave: (category: RecipeCategory, keukens: RecipeCuisine[]) => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

/**
 * Compacte haarlijn-picker om hoofdcategorie (1 verplicht) én wereldkeuken (0–2 optioneel)
 * direct (en desgewenst blijvend via GitHub-publicatie) aan te passen in Warm Editorial Paper-stijl.
 */
export function RecipeCategoryDrawer({
  isOpen,
  onClose,
  recipeTitle,
  currentCategory,
  originalCategory,
  currentKeukens,
  originalKeukens,
  onSave,
  returnFocusRef,
}: RecipeCategoryDrawerProps) {
  const [draftCategory, setDraftCategory] = useState<RecipeCategory>(currentCategory);
  const [draftKeukens, setDraftKeukens] = useState<RecipeCuisine[]>(currentKeukens);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (isOpen) {
      setDraftCategory(currentCategory);
      setDraftKeukens(currentKeukens);
    }
  }, [isOpen, currentCategory, currentKeukens]);

  useDialogFocusTrap({
    isOpen,
    onClose,
    dialogRef,
    initialFocusRef: closeButtonRef,
    returnFocusRef,
  });

  if (!isOpen) return null;

  const selectedIndex = Math.max(0, RECIPE_CATEGORIES.indexOf(draftCategory));
  const hasChanges =
    draftCategory !== currentCategory || !keukensEqual(draftKeukens, currentKeukens);
  const atCuisineLimit = draftKeukens.length >= MAX_CUISINES_PER_RECIPE;

  const handleOptionKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    let nextIdx = idx;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      event.preventDefault();
      nextIdx = (idx + 1) % RECIPE_CATEGORIES.length;
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      event.preventDefault();
      nextIdx =
        (idx - 1 + RECIPE_CATEGORIES.length) % RECIPE_CATEGORIES.length;
    } else if (event.key === 'Home') {
      event.preventDefault();
      nextIdx = 0;
    } else if (event.key === 'End') {
      event.preventDefault();
      nextIdx = RECIPE_CATEGORIES.length - 1;
    } else {
      return;
    }
    setDraftCategory(RECIPE_CATEGORIES[nextIdx]);
    optionRefs.current[nextIdx]?.focus();
  };

  const toggleCuisine = (cuisine: RecipeCuisine) => {
    setDraftKeukens((prev) => {
      if (prev.includes(cuisine)) {
        return prev.filter((item) => item !== cuisine);
      }
      if (prev.length >= MAX_CUISINES_PER_RECIPE) {
        return prev;
      }
      return [...prev, cuisine];
    });
  };

  const handleConfirm = () => {
    if (hasChanges) {
      onSave(draftCategory, draftKeukens);
    }
    onClose();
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
        className="drawer-panel category-drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="category-drawer-title"
        tabIndex={-1}
      >
        <div className="drawer-header">
          <div className="drawer-title-group">
            <h2 id="category-drawer-title">Categorie &amp; wereldkeuken</h2>
            <span className="drawer-subtitle">{recipeTitle}</span>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="icon-action-btn"
            onClick={onClose}
            aria-label="Sluit categorie en wereldkeuken wijzigen"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div
          className="drawer-body filter-drawer-body"
          tabIndex={0}
          role="region"
          aria-label="Kies categorie en wereldkeuken"
        >
          <p className="drawer-intro">
            Kies de hoofdcategorie en optioneel tot {MAX_CUISINES_PER_RECIPE}{' '}
            wereldkeukens (bijv. bij fusion). Direct actief en gesynct; daarna
            kun je de wijziging ook definitief opslaan in je receptenboek.
          </p>

          <p className="category-drawer-current" aria-live="polite">
            <span className="category-drawer-current-label">Gekozen:</span>{' '}
            <strong>{draftCategory}</strong>
            {draftKeukens.length > 0 && (
              <> · {draftKeukens.join(' / ')}</>
            )}
          </p>

          <section
            className="filter-sheet-section"
            aria-label="Hoofdcategorie"
          >
            <h3 className="aisle-heading">Hoofdcategorie</h3>
            <div
              className="cuisine-toggle-grid category-radio-grid"
              role="radiogroup"
              aria-label="Kies hoofdcategorie"
            >
              {RECIPE_CATEGORIES.map((category, idx) => {
                const isSelected = draftCategory === category;
                const isOriginal = originalCategory === category;
                const Icon = getCategoryIcon(category);
                return (
                  <button
                    key={category}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    tabIndex={idx === selectedIndex ? 0 : -1}
                    className={`cuisine-toggle-btn${
                      isSelected ? ' cuisine-toggle-btn--active' : ''
                    }`}
                    onClick={() => setDraftCategory(category)}
                    onKeyDown={(event) => handleOptionKeyDown(event, idx)}
                  >
                    <span className="cuisine-toggle-main">
                      <span className="category-option-icon" aria-hidden="true">
                        <Icon size={15} strokeWidth={1.7} />
                      </span>
                      <span className="cuisine-toggle-copy">
                        <span className="cuisine-toggle-label">{category}</span>
                        {isOriginal && draftCategory !== originalCategory && (
                          <span className="cuisine-toggle-orig">Origineel</span>
                        )}
                      </span>
                    </span>
                    {isSelected && (
                      <Check
                        size={15}
                        className="filter-option-check"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          <section
            className="filter-sheet-section"
            aria-label="Wereldkeuken (optioneel)"
          >
            <div className="aisle-heading aisle-heading--flex">
              <span>Wereldkeuken (optioneel, max. {MAX_CUISINES_PER_RECIPE})</span>
              <span className="aisle-heading-count">
                {draftKeukens.length}/{MAX_CUISINES_PER_RECIPE}
              </span>
            </div>

            {originalKeukens.length > 0 && !keukensEqual(draftKeukens, originalKeukens) && (
              <p className="cuisine-drawer-hint">
                Origineel: {originalKeukens.join(' · ')}
              </p>
            )}

            <div
              className="cuisine-toggle-grid"
              role="group"
              aria-label="Kies maximaal 2 wereldkeukens"
            >
              {RECIPE_CUISINES.map((cuisine) => {
                const isSelected = draftKeukens.includes(cuisine);
                const disabled = !isSelected && atCuisineLimit;
                const Icon = getCuisineIcon(cuisine);
                return (
                  <button
                    key={cuisine}
                    type="button"
                    className={`cuisine-toggle-btn${
                      isSelected ? ' cuisine-toggle-btn--active' : ''
                    }`}
                    aria-pressed={isSelected}
                    disabled={disabled}
                    onClick={() => toggleCuisine(cuisine)}
                  >
                    <span className="cuisine-toggle-main">
                      <span className="category-option-icon" aria-hidden="true">
                        <Icon size={15} strokeWidth={1.7} />
                      </span>
                      <span className="cuisine-toggle-label">{cuisine}</span>
                    </span>
                    {isSelected && (
                      <Check
                        size={15}
                        className="filter-option-check"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
            {atCuisineLimit && (
              <p className="cuisine-drawer-hint" role="status">
                Maximaal {MAX_CUISINES_PER_RECIPE} wereldkeukens gekozen — tik
                op een gekozen keuken om te wisselen.
              </p>
            )}
          </section>
        </div>

        <div className="drawer-footer category-drawer-footer">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
          >
            Annuleren
          </button>
          <button
            type="button"
            className="btn btn-primary drawer-done-btn"
            disabled={!hasChanges}
            onClick={handleConfirm}
          >
            Opslaan
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
