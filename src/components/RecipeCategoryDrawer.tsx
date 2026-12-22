import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { Check, X } from 'lucide-react';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import { RECIPE_CATEGORIES, RecipeCategory } from '../types/recipe';

interface RecipeCategoryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  recipeTitle: string;
  currentCategory: RecipeCategory;
  originalCategory: RecipeCategory;
  onSelectCategory: (category: RecipeCategory) => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

/**
 * Compacte haarlijn-picker om de categorie van een recept direct (en desgewenst
 * blijvend via GitHub-publicatie) te wijzigen in Warm Editorial Paper-stijl.
 */
export function RecipeCategoryDrawer({
  isOpen,
  onClose,
  recipeTitle,
  currentCategory,
  originalCategory,
  onSelectCategory,
  returnFocusRef,
}: RecipeCategoryDrawerProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useDialogFocusTrap({
    isOpen,
    onClose,
    dialogRef,
    initialFocusRef: closeButtonRef,
    returnFocusRef,
  });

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
        className="drawer-panel category-drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="category-drawer-title"
        tabIndex={-1}
      >
        <div className="drawer-header">
          <div className="drawer-title-group">
            <h2 id="category-drawer-title">Categorie wijzigen</h2>
            <span className="drawer-subtitle">{recipeTitle}</span>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="icon-action-btn"
            onClick={onClose}
            aria-label="Sluit categorie wijzigen"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div className="drawer-body filter-drawer-body">
          <p className="drawer-intro">
            Kies onder welke hoofdcategorie dit recept voortaan verschijnt. De
            wijziging is direct actief en synct automatisch mee; daarna kun je
            hem ook definitief opslaan in je receptenboek.
          </p>

          <div
            className="filter-option-list"
            role="radiogroup"
            aria-label="Kies hoofdcategorie"
          >
            {RECIPE_CATEGORIES.map((category) => {
              const isSelected = currentCategory === category;
              const isOriginal = originalCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`filter-option-row${
                    isSelected ? ' filter-option-row--active' : ''
                  }`}
                  onClick={() => {
                    onSelectCategory(category);
                    onClose();
                  }}
                >
                  <span className="filter-option-copy">
                    <span className="filter-option-label">{category}</span>
                    {isOriginal && currentCategory !== originalCategory && (
                      <span className="filter-option-hint">Origineel</span>
                    )}
                  </span>
                  <span className="filter-option-right">
                    {isSelected && (
                      <Check
                        size={16}
                        className="filter-option-check"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="drawer-footer">
          <button
            type="button"
            className="btn btn-secondary drawer-done-btn"
            onClick={onClose}
          >
            Annuleren
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
