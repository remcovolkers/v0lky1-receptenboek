import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { PantryDrawerFilter, usePantry } from '../context/PantryContext';
import { SUPERMARKET_SECTIONS, SupermarketSection } from '../types/recipe';
import {
  DEFAULT_PANTRY_IDS,
  guessSupermarketSection,
  normalizeIngredientName,
  PantryCatalogItem,
} from '../utils/pantry';

interface PantryListContentProps {
  /** Wanneer gebruikt in de contextuele drawer vanaf een recept/boodschappenlijst. */
  showRecipeFilter?: boolean;
  filter: PantryDrawerFilter;
  onFilterChange: (next: PantryDrawerFilter) => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  fallbackFocusRef?: React.RefObject<HTMLElement | null>;
  /** Optionele reset-knop onderaan tonen (bijv. op de stand-alone /voorraad pagina). */
  showInlineReset?: boolean;
}

export function PantryListContent({
  showRecipeFilter = false,
  filter,
  onFilterChange,
  searchInputRef,
  fallbackFocusRef,
  showInlineReset = false,
}: PantryListContentProps) {
  const {
    activeKitchen,
    catalog,
    activePantryIds,
    activeCount,
    isDefault,
    togglePantryItem,
    addCustomPantryItem,
    removeCustomPantryItem,
    resetPantryToDefaults,
    activeRecipeContext,
  } = usePantry();

  const internalSearchRef = useRef<HTMLInputElement | null>(null);
  const inputRef = searchInputRef ?? internalSearchRef;

  const [query, setQuery] = useState('');
  const [customSection, setCustomSection] =
    useState<SupermarketSection>('Kruidenierswaren');
  const [sectionManuallyChosen, setSectionManuallyChosen] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const isCoarsePointer =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  const trimmedQuery = query.trim();

  useEffect(() => {
    setStatusNotice(null);
  }, [activeKitchen.id]);

  useEffect(() => {
    if (!trimmedQuery) {
      setSectionManuallyChosen(false);
      return;
    }
    if (!sectionManuallyChosen && trimmedQuery.length >= 2) {
      setCustomSection(guessSupermarketSection(trimmedQuery, catalog));
    }
  }, [trimmedQuery, sectionManuallyChosen, catalog]);

  const recipePantryIdSet = useMemo(
    () => new Set(activeRecipeContext?.pantryIds ?? []),
    [activeRecipeContext]
  );

  const totalCatalogCount = catalog.items.length;
  const outCount = Math.max(0, totalCatalogCount - activeCount);
  const recipeCount = showRecipeFilter ? recipePantryIdSet.size : 0;

  const effectiveFilter: PantryDrawerFilter =
    filter === 'recipe' && recipeCount === 0 ? 'all' : filter;

  const hasExactCatalogMatch = useMemo(() => {
    if (!trimmedQuery) return true;
    const norm = normalizeIngredientName(trimmedQuery);
    return catalog.aliasToId.has(norm);
  }, [catalog, trimmedQuery]);

  const groupedSections = useMemo(() => {
    const tokens = normalizeIngredientName(query)
      .split(/\s+/)
      .filter(Boolean);

    const bySection = new Map<SupermarketSection, PantryCatalogItem[]>();

    for (const item of catalog.items) {
      const isActive = activePantryIds.has(item.id);

      if (effectiveFilter === 'in' && !isActive) continue;
      if (effectiveFilter === 'out' && isActive) continue;
      if (effectiveFilter === 'recipe' && !recipePantryIdSet.has(item.id)) {
        continue;
      }

      if (tokens.length > 0) {
        const haystack = [item.label, item.afdeling, ...item.aliases]
          .join(' ')
          .toLowerCase();
        if (!tokens.every((t) => haystack.includes(t))) continue;
      }

      if (!bySection.has(item.afdeling)) {
        bySection.set(item.afdeling, []);
      }
      bySection.get(item.afdeling)!.push(item);
    }

    const ordered: Array<{
      afdeling: SupermarketSection;
      items: PantryCatalogItem[];
      activeInGroup: number;
    }> = [];

    for (const section of SUPERMARKET_SECTIONS) {
      const items = bySection.get(section);
      if (items && items.length > 0) {
        const sorted = [...items].sort((a, b) => {
          const aDef = a.defaultInPantry ? 0 : 1;
          const bDef = b.defaultInPantry ? 0 : 1;
          if (aDef !== bDef) return aDef - bDef;
          return a.label.localeCompare(b.label, 'nl');
        });
        const activeInGroup = sorted.filter((i) =>
          activePantryIds.has(i.id)
        ).length;
        ordered.push({ afdeling: section, items: sorted, activeInGroup });
      }
    }

    return ordered;
  }, [catalog.items, activePantryIds, effectiveFilter, query, recipePantryIdSet]);

  const visibleItemCount = groupedSections.reduce(
    (sum, group) => sum + group.items.length,
    0
  );

  const canAddCustom = trimmedQuery.length >= 2 && !hasExactCatalogMatch;

  const handleAddCustom = () => {
    const result = addCustomPantryItem(trimmedQuery, customSection);
    if (!result) return;
    setQuery('');
    setSectionManuallyChosen(false);
    if (effectiveFilter === 'out' || effectiveFilter === 'recipe') {
      onFilterChange('in');
    }
    setStatusNotice(
      result.alreadyExisted
        ? `"${trimmedQuery}" stond al in de lijst en is nu aangezet.`
        : `"${trimmedQuery}" is toegevoegd en staat op voorraad.`
    );
  };

  const handleReset = () => {
    resetPantryToDefaults();
    setStatusNotice(
      `Hersteld naar de ${DEFAULT_PANTRY_IDS.size} standaard voorraadproducten.`
    );
  };

  return (
    <div className="pantry-editorial-wrap">
      <div className="pantry-controls-minimal">
        <div className="editorial-search-wrap">
          <Search size={17} className="search-icon" aria-hidden="true" />
          <label htmlFor="pantry-search" className="sr-only">
            Zoek ingrediënt, vlees, zuivel of kruiden in voorraadkast
          </label>
          <input
            ref={inputRef}
            id="pantry-search"
            type="search"
            className="editorial-search-input"
            placeholder="Zoek ingrediënt, vlees, kruiden…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setStatusNotice(null);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && visibleItemCount === 0 && canAddCustom) {
                event.preventDefault();
                handleAddCustom();
              }
            }}
          />
          {query.length > 0 && (
            <button
              type="button"
              className="search-clear-btn"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label="Zoektekst in voorraad wissen"
            >
              <X size={17} aria-hidden="true" />
            </button>
          )}
        </div>

        <div
          className="underline-tabs pantry-underline-tabs"
          role="group"
          aria-label="Filter voorraadlijst"
        >
          {recipeCount > 0 && (
            <button
              type="button"
              className={`underline-tab${
                effectiveFilter === 'recipe' ? ' underline-tab--active' : ''
              }`}
              aria-pressed={effectiveFilter === 'recipe'}
              onClick={() => onFilterChange('recipe')}
            >
              {activeRecipeContext?.chipLabel ?? 'Dit recept'} ({recipeCount})
            </button>
          )}
          <button
            type="button"
            className={`underline-tab${
              effectiveFilter === 'all' ? ' underline-tab--active' : ''
            }`}
            aria-pressed={effectiveFilter === 'all'}
            onClick={() => onFilterChange('all')}
          >
            Alles ({totalCatalogCount})
          </button>
          <button
            type="button"
            className={`underline-tab${
              effectiveFilter === 'in' ? ' underline-tab--active' : ''
            }`}
            aria-pressed={effectiveFilter === 'in'}
            onClick={() => onFilterChange('in')}
          >
            In huis ({activeCount})
          </button>
          <button
            type="button"
            className={`underline-tab${
              effectiveFilter === 'out' ? ' underline-tab--active' : ''
            }`}
            aria-pressed={effectiveFilter === 'out'}
            onClick={() => onFilterChange('out')}
          >
            {recipeCount > 0 ? `Mist (${outCount})` : `Niet in huis (${outCount})`}
          </button>
        </div>

        {statusNotice && (
          <div
            className="status-banner pantry-status-banner"
            role="status"
            aria-live="polite"
          >
            {statusNotice}
          </div>
        )}
      </div>

      {effectiveFilter === 'recipe' && activeRecipeContext && (
        <p className="editorial-inline-note">
          Ingrediënten voor <strong>{activeRecipeContext.title}</strong>.
        </p>
      )}

      {visibleItemCount === 0 ? (
        <div className="picker-empty">
          {trimmedQuery ? (
            <p>
              Geen voorraad-ingrediënten gevonden voor &ldquo;{trimmedQuery}
              &rdquo;.
            </p>
          ) : effectiveFilter === 'in' ? (
            <p>Je hebt momenteel niets op voorraad aangezet.</p>
          ) : (
            <p>Alle ingrediënten in deze selectie staan al op voorraad.</p>
          )}

          {canAddCustom && (
            <div className="pantry-custom-add-strip">
              <div className="pantry-custom-add-row">
                <label htmlFor="pantry-custom-section" className="sr-only">
                  Kies afdeling voor nieuw ingrediënt
                </label>
                <select
                  id="pantry-custom-section"
                  className="pantry-section-select"
                  value={customSection}
                  onChange={(event) => {
                    setSectionManuallyChosen(true);
                    setCustomSection(event.target.value as SupermarketSection);
                  }}
                >
                  {SUPERMARKET_SECTIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-primary pantry-custom-add-btn"
                  onClick={handleAddCustom}
                >
                  <Plus size={17} aria-hidden="true" />
                  <span>Voeg &ldquo;{trimmedQuery}&rdquo; toe</span>
                </button>
              </div>
            </div>
          )}

          <div className="pantry-empty-actions">
            {trimmedQuery && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setQuery('');
                  inputRef.current?.focus();
                }}
              >
                Zoekterm wissen
              </button>
            )}
            {!trimmedQuery && effectiveFilter !== 'all' && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => onFilterChange('all')}
              >
                Toon alle ingrediënten
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="pantry-sections-stack">
          {groupedSections.map((group) => (
            <section
              key={group.afdeling}
              className="pantry-section-block"
              aria-label={group.afdeling}
            >
              <h2 className="aisle-heading aisle-heading--flex">
                <span>{group.afdeling}</span>
                <span className="aisle-heading-count">
                  {group.activeInGroup} / {group.items.length}
                </span>
              </h2>
              <ul className="hairline-list pantry-hairline-list">
                {group.items.map((item) => {
                  const isActive = activePantryIds.has(item.id);
                  return (
                    <li key={item.id} className="pantry-hairline-item">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={isActive}
                        className={`pantry-hairline-row${
                          isActive ? ' pantry-hairline-row--active' : ''
                        }`}
                        onClick={() => {
                          togglePantryItem(item.id);
                          setStatusNotice(null);
                        }}
                      >
                        <span className="pantry-toggle-main">
                          <span className="pantry-toggle-label">
                            {item.label}
                          </span>
                          {item.defaultInPantry && (
                            <span className="pantry-origin-text">Basis</span>
                          )}
                          {item.isCustom && (
                            <span className="pantry-origin-text pantry-origin-text--custom">
                              Eigen
                            </span>
                          )}
                        </span>
                        <span className="pantry-switch-track" aria-hidden="true">
                          <span className="pantry-switch-thumb" />
                        </span>
                      </button>

                      {item.isCustom && (
                        <button
                          type="button"
                          className="icon-action-btn pantry-delete-btn"
                          onClick={() => {
                            removeCustomPantryItem(item.id);
                            setStatusNotice(
                              `"${item.label}" verwijderd uit je eigen voorraad.`
                            );
                            window.requestAnimationFrame(() => {
                              if (isCoarsePointer && fallbackFocusRef?.current) {
                                fallbackFocusRef.current.focus();
                              } else {
                                inputRef.current?.focus();
                              }
                            });
                          }}
                          aria-label={`Verwijder ${item.label} uit eigen voorraad`}
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}

          {canAddCustom && (
            <div className="pantry-custom-add-strip">
              <p className="pantry-custom-add-title">
                Staat &ldquo;{trimmedQuery}&rdquo; er niet bij?
              </p>
              <div className="pantry-custom-add-row">
                <label htmlFor="pantry-custom-section-inline" className="sr-only">
                  Kies afdeling voor nieuw ingrediënt
                </label>
                <select
                  id="pantry-custom-section-inline"
                  className="pantry-section-select"
                  value={customSection}
                  onChange={(event) => {
                    setSectionManuallyChosen(true);
                    setCustomSection(event.target.value as SupermarketSection);
                  }}
                >
                  {SUPERMARKET_SECTIONS.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn-secondary pantry-custom-add-btn"
                  onClick={handleAddCustom}
                >
                  <Plus size={17} aria-hidden="true" />
                  <span>Toevoegen</span>
                </button>
              </div>
            </div>
          )}

          {showInlineReset && !isDefault && (
            <div className="pantry-inline-reset-row">
              <button
                type="button"
                className="btn btn-outline btn-compact"
                onClick={handleReset}
              >
                <RotateCcw size={15} aria-hidden="true" />
                <span>Herstel standaard {DEFAULT_PANTRY_IDS.size} producten</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
