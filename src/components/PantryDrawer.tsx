import { KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Cloud,
  CloudOff,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { usePantry } from '../context/PantryContext';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import { SUPERMARKET_SECTIONS, SupermarketSection } from '../types/recipe';
import {
  DEFAULT_PANTRY_IDS,
  guessSupermarketSection,
  normalizeIngredientName,
  PantryCatalogItem,
} from '../utils/pantry';
import { AiSettingsPanel } from './AiSettingsPanel';
import { PantrySyncPanel } from './PantrySyncPanel';

interface PantryDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

export function PantryDrawer({
  isOpen,
  onClose,
  returnFocusRef,
}: PantryDrawerProps) {
  const {
    catalog,
    activePantryIds,
    activeCount,
    isDefault,
    togglePantryItem,
    addCustomPantryItem,
    removeCustomPantryItem,
    resetPantryToDefaults,
    drawerView,
    setDrawerView,
    drawerFilter: filter,
    setDrawerFilter: setFilter,
    activeRecipeContext,
    syncConfig,
    syncStatus,
    isAiConfigured,
  } = usePantry();

  const [query, setQuery] = useState('');
  const [customSection, setCustomSection] = useState<SupermarketSection>('Kruidenierswaren');
  const [sectionManuallyChosen, setSectionManuallyChosen] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const syncBackButtonRef = useRef<HTMLButtonElement | null>(null);
  const syncTabRef = useRef<HTMLButtonElement | null>(null);
  const aiTabRef = useRef<HTMLButtonElement | null>(null);
  const prevDrawerViewRef = useRef(drawerView);

  const isCoarsePointer =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setSectionManuallyChosen(false);
      setStatusNotice(null);
    }
  }, [isOpen]);

  // Verplaats focus alleen bij binnenkomst vanuit 'list' (niet bij tabwissel tussen 'sync' en 'ai')
  useEffect(() => {
    const prev = prevDrawerViewRef.current;
    prevDrawerViewRef.current = drawerView;
    if (!isOpen) return;
    if (prev === 'list' && (drawerView === 'sync' || drawerView === 'ai')) {
      window.requestAnimationFrame(() => {
        syncBackButtonRef.current?.focus();
      });
    }
  }, [isOpen, drawerView]);

  const handleSettingsTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      event.preventDefault();
      const next = drawerView === 'sync' ? 'ai' : 'sync';
      setDrawerView(next);
      (next === 'ai' ? aiTabRef : syncTabRef).current?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      setDrawerView('sync');
      syncTabRef.current?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      setDrawerView('ai');
      aiTabRef.current?.focus();
    }
  };

  const trimmedQuery = query.trim();

  useEffect(() => {
    if (!trimmedQuery) {
      setSectionManuallyChosen(false);
      return;
    }
    if (!sectionManuallyChosen && trimmedQuery.length >= 2) {
      setCustomSection(guessSupermarketSection(trimmedQuery, catalog));
    }
  }, [trimmedQuery, sectionManuallyChosen, catalog]);

  useDialogFocusTrap({
    isOpen,
    onClose,
    dialogRef,
    initialFocusRef: isCoarsePointer ? closeButtonRef : searchRef,
    returnFocusRef,
  });

  const recipePantryIdSet = useMemo(
    () => new Set(activeRecipeContext?.pantryIds ?? []),
    [activeRecipeContext]
  );

  const totalCatalogCount = catalog.items.length;
  const outCount = Math.max(0, totalCatalogCount - activeCount);
  const recipeCount = recipePantryIdSet.size;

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

      if (filter === 'in' && !isActive) continue;
      if (filter === 'out' && isActive) continue;
      if (filter === 'recipe' && !recipePantryIdSet.has(item.id)) continue;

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
        // Sorteer binnen elke afdeling: actieve voorraad / basis eerst, daarna alfabetisch
        const sorted = [...items].sort((a, b) => {
          const aDef = a.defaultInPantry ? 0 : 1;
          const bDef = b.defaultInPantry ? 0 : 1;
          if (aDef !== bDef) return aDef - bDef;
          return a.label.localeCompare(b.label, 'nl');
        });
        const activeInGroup = sorted.filter((i) => activePantryIds.has(i.id)).length;
        ordered.push({ afdeling: section, items: sorted, activeInGroup });
      }
    }

    return ordered;
  }, [catalog.items, activePantryIds, filter, query, recipePantryIdSet]);

  const visibleItemCount = groupedSections.reduce(
    (sum, group) => sum + group.items.length,
    0
  );

  if (!isOpen) return null;

  const canAddCustom = trimmedQuery.length >= 2 && !hasExactCatalogMatch;

  const handleAddCustom = () => {
    const result = addCustomPantryItem(trimmedQuery, customSection);
    if (!result) return;
    setQuery('');
    setSectionManuallyChosen(false);
    if (filter === 'out' || filter === 'recipe') {
      setFilter('in');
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

  const syncTriggerLabel =
    syncStatus === 'unconfigured'
      ? 'Sync'
      : syncStatus === 'syncing'
      ? 'Syncen…'
      : syncStatus === 'offline'
      ? 'Wachtrij'
      : syncStatus === 'error'
      ? 'Sync-fout'
      : syncConfig?.pendingPush
      ? 'Syncen…'
      : 'Gesynct';

  const syncTriggerTone =
    syncStatus === 'error'
      ? 'pantry-sync-btn--error'
      : syncStatus === 'offline'
      ? 'pantry-sync-btn--warn'
      : syncStatus === 'synced' || syncStatus === 'syncing'
      ? 'pantry-sync-btn--active'
      : '';

  return (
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
        className="drawer-panel pantry-drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pantry-drawer-title"
        tabIndex={-1}
      >
        <div className="drawer-header">
          <div className="drawer-title-group">
            <h2 id="pantry-drawer-title">
              {drawerView === 'ai'
                ? 'Kookassistent (AI)'
                : drawerView === 'sync'
                ? 'Voorraad synchroniseren'
                : 'Mijn voorraadkast'}
            </h2>
            <span className="drawer-subtitle">
              {drawerView === 'ai'
                ? 'Eigen Gemini Auth Key · zonder server'
                : drawerView === 'sync'
                ? 'Privé GitHub Gist · zonder eigen server'
                : `${activeCount} op voorraad · telt overal als €\u00A00,00`}
            </span>
          </div>
          <div className="drawer-header-actions">
            {drawerView === 'list' && (
              <button
                type="button"
                className={`btn btn-secondary pantry-sync-btn ${syncTriggerTone}`}
                onClick={() => setDrawerView('sync')}
                title="Instellingen voorraad-sync & AI-kookassistent"
              >
                {syncStatus === 'offline' ? (
                  <CloudOff size={16} aria-hidden="true" />
                ) : syncStatus === 'error' ? (
                  <AlertCircle size={16} aria-hidden="true" />
                ) : syncStatus === 'syncing' ? (
                  <RefreshCw size={16} className="sync-icon--spin" aria-hidden="true" />
                ) : (
                  <Cloud size={16} aria-hidden="true" />
                )}
                <span>{syncTriggerLabel}</span>
                {isAiConfigured && (
                  <Sparkles size={13} aria-hidden="true" />
                )}
              </button>
            )}
            <button
              ref={closeButtonRef}
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={onClose}
              aria-label="Sluit voorraadkast"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        </div>

        {drawerView === 'sync' || drawerView === 'ai' ? (
          <>
            <div className="sync-subbar sync-subbar--tabs">
              <button
                ref={syncBackButtonRef}
                type="button"
                className="btn btn-ghost sync-back-btn"
                aria-label="Terug naar voorraadlijst"
                onClick={() => setDrawerView('list')}
              >
                <ArrowLeft size={16} aria-hidden="true" />
                <span>Voorraadlijst</span>
              </button>
              <div
                className="settings-tab-row"
                role="tablist"
                aria-label="Sync en AI instellingen"
              >
                <button
                  ref={syncTabRef}
                  id="settings-tab-sync"
                  type="button"
                  role="tab"
                  aria-selected={drawerView === 'sync'}
                  aria-controls="settings-tabpanel-sync"
                  tabIndex={drawerView === 'sync' ? 0 : -1}
                  className={`settings-tab-btn${
                    drawerView === 'sync' ? ' settings-tab-btn--active' : ''
                  }`}
                  onClick={() => setDrawerView('sync')}
                  onKeyDown={handleSettingsTabKeyDown}
                >
                  <Cloud size={15} aria-hidden="true" />
                  <span>Gist-sync</span>
                </button>
                <button
                  ref={aiTabRef}
                  id="settings-tab-ai"
                  type="button"
                  role="tab"
                  aria-selected={drawerView === 'ai'}
                  aria-controls="settings-tabpanel-ai"
                  tabIndex={drawerView === 'ai' ? 0 : -1}
                  className={`settings-tab-btn${
                    drawerView === 'ai' ? ' settings-tab-btn--active' : ''
                  }`}
                  onClick={() => setDrawerView('ai')}
                  onKeyDown={handleSettingsTabKeyDown}
                >
                  <Sparkles size={15} aria-hidden="true" />
                  <span>Kookassistent</span>
                </button>
              </div>
            </div>
            <div
              id={
                drawerView === 'ai'
                  ? 'settings-tabpanel-ai'
                  : 'settings-tabpanel-sync'
              }
              className="drawer-body pantry-drawer-body"
              tabIndex={0}
              role="tabpanel"
              aria-labelledby={
                drawerView === 'ai' ? 'settings-tab-ai' : 'settings-tab-sync'
              }
            >
              {drawerView === 'ai' ? <AiSettingsPanel /> : <PantrySyncPanel />}
            </div>
            <div className="drawer-footer pantry-drawer-footer">
              <button
                key="settings-close"
                type="button"
                className="btn btn-secondary drawer-done-btn"
                onClick={onClose}
              >
                Sluiten
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="pantry-controls">
          <div className="search-input-wrap picker-search-wrap">
            <Search size={18} className="search-icon" aria-hidden="true" />
            <label htmlFor="pantry-search" className="sr-only">
              Zoek ingrediënt, vlees, zuivel of kruiden in voorraadkast
            </label>
            <input
              ref={searchRef}
              id="pantry-search"
              type="search"
              className="search-input"
              placeholder="Zoek ingrediënt, vlees, kruiden..."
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
                  searchRef.current?.focus();
                }}
                aria-label="Zoektekst in voorraad wissen"
              >
                <X size={18} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="pantry-filter-wrap">
            <div
              className="pantry-filter-row"
              role="group"
              aria-label="Filter voorraadlijst"
            >
              {recipeCount > 0 && (
                <button
                  type="button"
                  className="filter-chip filter-chip--compact"
                  aria-pressed={filter === 'recipe'}
                  onClick={() => setFilter('recipe')}
                >
                  {activeRecipeContext?.chipLabel ?? 'Dit recept'} ({recipeCount})
                </button>
              )}
              <button
                type="button"
                className="filter-chip filter-chip--compact"
                aria-pressed={filter === 'all'}
                onClick={() => setFilter('all')}
              >
                Alle ({totalCatalogCount})
              </button>
              <button
                type="button"
                className="filter-chip filter-chip--compact"
                aria-pressed={filter === 'in'}
                onClick={() => setFilter('in')}
              >
                In huis ({activeCount})
              </button>
              <button
                type="button"
                className="filter-chip filter-chip--compact"
                aria-pressed={filter === 'out'}
                onClick={() => setFilter('out')}
              >
                Niet in huis ({outCount})
              </button>
            </div>
          </div>

          {statusNotice && (
            <div className="status-banner pantry-status-banner" role="status" aria-live="polite">
              {statusNotice}
            </div>
          )}
        </div>

        <div
          className="drawer-body pantry-drawer-body"
          tabIndex={0}
          role="region"
          aria-label="Inhoud mijn voorraadkast"
        >
          {filter === 'recipe' && activeRecipeContext ? (
            <p className="drawer-intro">
              Voor <strong>{activeRecipeContext.title}</strong>.{' '}
              {activeRecipeContext.introHint ??
                'Zet aan wat je vast in huis hebt; eenmalig afvinken doe je op het recept.'}
            </p>
          ) : (
            <p className="drawer-intro">
              Zet aan wat je vast in huis hebt (ook vlees/vriezer) en zet uit
              wat op is. Alleen actieve items tellen als <strong>€ 0,00</strong>.
            </p>
          )}

          {visibleItemCount === 0 ? (
            <div className="picker-empty">
              {trimmedQuery ? (
                <p>
                  Geen voorraad-ingrediënten gevonden voor &ldquo;{trimmedQuery}
                  &rdquo;.
                </p>
              ) : filter === 'in' ? (
                <p>Je hebt momenteel niets op voorraad aangezet.</p>
              ) : (
                <p>Alle ingrediënten in deze selectie staan al op voorraad.</p>
              )}

              {canAddCustom && (
                <div className="pantry-custom-add-card">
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
                      searchRef.current?.focus();
                    }}
                  >
                    Zoekterm wissen
                  </button>
                )}
                {!trimmedQuery && filter !== 'all' && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setFilter('all')}
                  >
                    Toon alle ingrediënten
                  </button>
                )}
              </div>
            </div>
          ) : (
            <>
              {groupedSections.map((group) => (
                <section key={group.afdeling} aria-label={group.afdeling}>
                  <h3 className="pantry-group-title pantry-group-title--flex">
                    <span>{group.afdeling}</span>
                    <span className="pantry-group-count">
                      {group.activeInGroup} / {group.items.length}
                    </span>
                  </h3>
                  <ul className="pantry-toggle-list">
                    {group.items.map((item) => {
                      const isActive = activePantryIds.has(item.id);
                      return (
                        <li key={item.id} className="pantry-toggle-item">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isActive}
                            className={`pantry-switch-row${
                              isActive ? ' pantry-switch-row--active' : ''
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
                                <span className="pantry-origin-tag">Basis</span>
                              )}
                              {item.isCustom && (
                                <span className="pantry-origin-tag pantry-origin-tag--custom">
                                  Eigen
                                </span>
                              )}
                            </span>
                            <span
                              className="pantry-switch-track"
                              aria-hidden="true"
                            >
                              <span className="pantry-switch-thumb" />
                            </span>
                          </button>

                          {item.isCustom && (
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon pantry-delete-btn"
                              onClick={() => {
                                removeCustomPantryItem(item.id);
                                setStatusNotice(
                                  `"${item.label}" verwijderd uit je eigen voorraad.`
                                );
                                window.requestAnimationFrame(() => {
                                  if (isCoarsePointer) {
                                    dialogRef.current?.focus();
                                  } else {
                                    searchRef.current?.focus();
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
                <div className="pantry-custom-add-card">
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
            </>
          )}
        </div>

        <div className="drawer-footer pantry-drawer-footer">
          {!isDefault && (
            <button
              type="button"
              className="btn btn-ghost pantry-reset-btn"
              onClick={handleReset}
            >
              <RotateCcw size={16} aria-hidden="true" />
              <span>Standaard {DEFAULT_PANTRY_IDS.size}</span>
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary drawer-done-btn"
            onClick={onClose}
          >
            Klaar ({activeCount} in huis)
          </button>
        </div>
          </>
        )}
      </div>
    </div>
  );
}
