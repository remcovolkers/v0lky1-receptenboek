import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { Check, RotateCcw, X } from 'lucide-react';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import {
  EFFORT_DESCRIPTIONS,
  EFFORT_LEVELS,
  EffortLevel,
  RECIPE_CATEGORIES,
  RECIPE_CUISINES,
  RecipeCategory,
  RecipeCuisine,
} from '../types/recipe';

export type HomeRoleFilter =
  | 'Alle'
  | 'hoofdgerecht'
  | 'erbij'
  | 'vastgezet'
  | 'eigen';
export type HomeSortMode = 'standaard' | 'minste';

interface RecipeFilterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  totalCount: number;
  filteredCount: number;
  selectedRole: HomeRoleFilter;
  selectedEffort: EffortLevel | 'Alle';
  selectedCategory: RecipeCategory | 'Alle';
  selectedCuisine: RecipeCuisine | 'Alle';
  sortMode: HomeSortMode;
  roleCounts: { hoofd: number; erbij: number; pinned: number; custom: number };
  categoryCounts: Map<string, number>;
  cuisineCounts: Map<string, number>;
  hasActiveFilters: boolean;
  onSelectRole: (role: HomeRoleFilter) => void;
  onSelectEffort: (effort: EffortLevel | 'Alle') => void;
  onSelectCategory: (category: RecipeCategory | 'Alle') => void;
  onSelectCuisine: (cuisine: RecipeCuisine | 'Alle') => void;
  onSelectSort: (sort: HomeSortMode) => void;
  onResetFilters: () => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

export function RecipeFilterDrawer({
  isOpen,
  onClose,
  totalCount,
  filteredCount,
  selectedRole,
  selectedEffort,
  selectedCategory,
  selectedCuisine,
  sortMode,
  roleCounts,
  categoryCounts,
  cuisineCounts,
  hasActiveFilters,
  onSelectRole,
  onSelectEffort,
  onSelectCategory,
  onSelectCuisine,
  onSelectSort,
  onResetFilters,
  returnFocusRef,
}: RecipeFilterDrawerProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useDialogFocusTrap({
    isOpen,
    onClose,
    dialogRef,
    initialFocusRef: closeBtnRef,
    returnFocusRef,
  });

  if (!isOpen) return null;

  const roleOptions: Array<{ value: HomeRoleFilter; label: string; count: number }> = [
    { value: 'Alle', label: 'Alle recepten', count: totalCount },
    ...(roleCounts.pinned > 0 || selectedRole === 'vastgezet'
      ? [{ value: 'vastgezet' as const, label: 'Vastgezet', count: roleCounts.pinned }]
      : []),
    ...(roleCounts.custom > 0 || selectedRole === 'eigen'
      ? [{ value: 'eigen' as const, label: 'Eigen recepten', count: roleCounts.custom }]
      : []),
    { value: 'hoofdgerecht', label: 'Maaltijden', count: roleCounts.hoofd },
    { value: 'erbij', label: 'Erbij & basis', count: roleCounts.erbij },
  ];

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
        className="drawer-panel filter-drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="filter-drawer-title"
        tabIndex={-1}
      >
        <div className="drawer-header">
          <div className="drawer-title-group">
            <h2 id="filter-drawer-title">Filter &amp; sorteer</h2>
            <span className="drawer-subtitle">
              {filteredCount === 1
                ? '1 recept voldoet'
                : `${filteredCount} recepten voldoen`}
            </span>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            className="icon-action-btn"
            onClick={onClose}
            aria-label="Sluit filters"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <div
          className="drawer-body filter-drawer-body"
          tabIndex={0}
          role="region"
          aria-label="Filteropties"
        >
          <section className="filter-sheet-section" aria-label="Sorteren">
            <h3 className="aisle-heading">Sorteren</h3>
            <div className="filter-option-list" role="group" aria-label="Sorteervolgorde">
              {(
                [
                  {
                    value: 'standaard',
                    label: 'Standaard',
                    hint: 'Vastgezette recepten eerst',
                  },
                  {
                    value: 'minste',
                    label: 'Minste te halen',
                    hint: 'Op basis van je huidige voorraadkast',
                  },
                ] as const
              ).map((opt) => {
                const isSelected = sortMode === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    className={`filter-option-row${
                      isSelected ? ' filter-option-row--active' : ''
                    }`}
                    aria-pressed={isSelected}
                    onClick={() => onSelectSort(opt.value)}
                  >
                    <span className="filter-option-copy">
                      <span className="filter-option-label">{opt.label}</span>
                      <span className="filter-option-hint">{opt.hint}</span>
                    </span>
                    {isSelected && (
                      <Check size={17} className="filter-option-check" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="filter-sheet-section" aria-label="Type recept">
            <h3 className="aisle-heading">Type</h3>
            <div className="filter-option-list" role="group" aria-label="Filter op type recept">
              {roleOptions.map((opt) => {
                const isSelected = selectedRole === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    className={`filter-option-row${
                      isSelected ? ' filter-option-row--active' : ''
                    }`}
                    aria-pressed={isSelected}
                    onClick={() => onSelectRole(opt.value)}
                  >
                    <span className="filter-option-label">{opt.label}</span>
                    <span className="filter-option-right">
                      <span className="filter-option-count">{opt.count}</span>
                      {isSelected && (
                        <Check size={17} className="filter-option-check" aria-hidden="true" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="filter-sheet-section" aria-label="Effort level">
            <h3 className="aisle-heading">Effort level</h3>
            <div className="filter-option-list" role="group" aria-label="Filter op effort level">
              {(['Alle', ...EFFORT_LEVELS] as const).map((level) => {
                const isSelected = selectedEffort === level;
                return (
                  <button
                    key={level}
                    type="button"
                    className={`filter-option-row${
                      isSelected ? ' filter-option-row--active' : ''
                    }`}
                    aria-pressed={isSelected}
                    onClick={() => onSelectEffort(level)}
                  >
                    <span className="filter-option-copy">
                      <span className="filter-option-label">
                        {level === 'Alle' ? 'Alle niveaus' : level}
                      </span>
                      {level !== 'Alle' && (
                        <span className="filter-option-hint">
                          {EFFORT_DESCRIPTIONS[level]}
                        </span>
                      )}
                    </span>
                    {isSelected && (
                      <Check size={17} className="filter-option-check" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          <section className="filter-sheet-section" aria-label="Categorieën">
            <h3 className="aisle-heading">Categorie</h3>
            <div className="filter-option-list" role="group" aria-label="Filter op categorie">
              <button
                type="button"
                className={`filter-option-row${
                  selectedCategory === 'Alle' ? ' filter-option-row--active' : ''
                }`}
                aria-pressed={selectedCategory === 'Alle'}
                onClick={() => onSelectCategory('Alle')}
              >
                <span className="filter-option-label">Alle categorieën</span>
                <span className="filter-option-right">
                  <span className="filter-option-count">{totalCount}</span>
                  {selectedCategory === 'Alle' && (
                    <Check size={17} className="filter-option-check" aria-hidden="true" />
                  )}
                </span>
              </button>
              {RECIPE_CATEGORIES.map((category) => {
                const count = categoryCounts.get(category) ?? 0;
                const isSelected = selectedCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    className={`filter-option-row${
                      isSelected ? ' filter-option-row--active' : ''
                    }${count === 0 ? ' filter-option-row--muted' : ''}`}
                    aria-pressed={isSelected}
                    onClick={() => onSelectCategory(category)}
                  >
                    <span className="filter-option-label">{category}</span>
                    <span className="filter-option-right">
                      <span className="filter-option-count">{count}</span>
                      {isSelected && (
                        <Check size={17} className="filter-option-check" aria-hidden="true" />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="filter-sheet-section" aria-label="Wereldkeukens">
            <h3 className="aisle-heading">Wereldkeuken</h3>
            <div
              className="filter-option-list"
              role="group"
              aria-label="Filter op wereldkeuken"
            >
              <button
                type="button"
                className={`filter-option-row${
                  selectedCuisine === 'Alle' ? ' filter-option-row--active' : ''
                }`}
                aria-pressed={selectedCuisine === 'Alle'}
                onClick={() => onSelectCuisine('Alle')}
              >
                <span className="filter-option-label">Alle wereldkeukens</span>
                <span className="filter-option-right">
                  <span className="filter-option-count">{totalCount}</span>
                  {selectedCuisine === 'Alle' && (
                    <Check
                      size={17}
                      className="filter-option-check"
                      aria-hidden="true"
                    />
                  )}
                </span>
              </button>
              {RECIPE_CUISINES.map((cuisine) => {
                const count = cuisineCounts.get(cuisine) ?? 0;
                const isSelected = selectedCuisine === cuisine;
                return (
                  <button
                    key={cuisine}
                    type="button"
                    className={`filter-option-row${
                      isSelected ? ' filter-option-row--active' : ''
                    }${count === 0 ? ' filter-option-row--muted' : ''}`}
                    aria-pressed={isSelected}
                    onClick={() => onSelectCuisine(cuisine)}
                  >
                    <span className="filter-option-label">{cuisine}</span>
                    <span className="filter-option-right">
                      <span className="filter-option-count">{count}</span>
                      {isSelected && (
                        <Check
                          size={17}
                          className="filter-option-check"
                          aria-hidden="true"
                        />
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        <div className="drawer-footer filter-drawer-footer">
          {hasActiveFilters && (
            <button
              type="button"
              className="btn btn-outline btn-compact"
              onClick={onResetFilters}
            >
              <RotateCcw size={15} aria-hidden="true" />
              <span>Wis filters</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary drawer-done-btn"
            onClick={onClose}
          >
            {filteredCount === 1
              ? 'Toon 1 recept'
              : `Toon ${filteredCount} recepten`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
