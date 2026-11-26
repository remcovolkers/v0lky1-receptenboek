import { useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Clock,
  Layers,
  Pin,
  RotateCcw,
  Search,
  ShoppingBag,
  Users,
  X,
} from 'lucide-react';
import { EffortBadge } from '../components/EffortBadge';
import { usePantry } from '../context/PantryContext';
import {
  getAllRecipes,
  getRecipeRole,
  getRecommendedAddons,
  getReversePairingsFor,
} from '../data/recipes';
import {
  EFFORT_LEVELS,
  EffortLevel,
  RECIPE_CATEGORIES,
  Recipe,
  RecipeCategory,
} from '../types/recipe';
import { getShortRecipeTitle } from '../utils/compose';
import { calculateDynamicMealCost, RecipePantrySummary } from '../utils/pantry';
import { formatEuro } from '../utils/scaling';

type RoleFilter = 'Alle' | 'hoofdgerecht' | 'erbij' | 'vastgezet';
type SortMode = 'standaard' | 'minste';

function matchesSearch(recipe: Recipe, query: string): boolean {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return true;

  const linkedNames = [
    ...getRecommendedAddons(recipe).map((r) => r.titel),
    ...getReversePairingsFor(recipe.id).map((r) => r.titel),
  ];

  const searchableText = [
    recipe.titel,
    recipe.categorie,
    recipe.effort,
    ...linkedNames,
    ...recipe.boodschappen.flatMap((g) =>
      g.items.flatMap((i) => [i.name, i.note ?? ''])
    ),
  ]
    .join(' ')
    .toLowerCase();

  // Ondersteun meerdere zoekwoorden zoals "hutspot gehaktbal"
  const tokens = normalized.split(/\s+/).filter(Boolean);
  return tokens.every((token) => searchableText.includes(token));
}

function parseCategory(raw: string | null): RecipeCategory | 'Alle' {
  if (raw && (RECIPE_CATEGORIES as readonly string[]).includes(raw)) {
    return raw as RecipeCategory;
  }
  return 'Alle';
}

function parseEffort(raw: string | null): EffortLevel | 'Alle' {
  if (raw && (EFFORT_LEVELS as readonly string[]).includes(raw)) {
    return raw as EffortLevel;
  }
  return 'Alle';
}

function parseRoleFilter(raw: string | null): RoleFilter {
  if (raw === 'hoofdgerecht' || raw === 'erbij' || raw === 'vastgezet') return raw;
  return 'Alle';
}

function parseSortMode(raw: string | null): SortMode {
  return raw === 'minste' ? 'minste' : 'standaard';
}

export function HomePage() {
  const allRecipes = useMemo(() => getAllRecipes(), []);
  const { catalog, activePantryIds, pinnedIds, pinnedIdSet, togglePinRecipe } =
    usePantry();
  const [searchParams, setSearchParams] = useSearchParams();
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const searchQuery = searchParams.get('q') ?? '';
  const selectedCategory = parseCategory(searchParams.get('cat'));
  const selectedEffort = parseEffort(searchParams.get('effort'));
  const selectedRole = parseRoleFilter(searchParams.get('rol'));
  const sortMode = parseSortMode(searchParams.get('sort'));

  const latestParamsRef = useRef<URLSearchParams>(new URLSearchParams(searchParams));
  useEffect(() => {
    latestParamsRef.current = new URLSearchParams(searchParams);
  }, [searchParams]);

  useEffect(() => {
    document.title = 'Receptenboek — Koken vanaf de basis';
  }, []);

  useEffect(() => {
    const handleSlashShortcut = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);
      if (isEditable) return;

      event.preventDefault();
      searchInputRef.current?.focus();
    };

    document.addEventListener('keydown', handleSlashShortcut);
    return () => document.removeEventListener('keydown', handleSlashShortcut);
  }, []);

  const updateParam = (
    key: 'q' | 'cat' | 'effort' | 'rol' | 'sort',
    value: string
  ) => {
    const next = new URLSearchParams(latestParamsRef.current);
    if (!value || value === 'Alle' || (key === 'sort' && value === 'standaard')) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    latestParamsRef.current = next;
    setSearchParams(next, { replace: true });
  };

  const recipeSummaries = useMemo(() => {
    const map = new Map<string, RecipePantrySummary>();
    for (const recipe of allRecipes) {
      map.set(
        recipe.id,
        calculateDynamicMealCost([recipe], catalog, activePantryIds)
      );
    }
    return map;
  }, [allRecipes, catalog, activePantryIds]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const category of RECIPE_CATEGORIES) {
      counts.set(category, 0);
    }
    for (const recipe of allRecipes) {
      counts.set(recipe.categorie, (counts.get(recipe.categorie) ?? 0) + 1);
    }
    return counts;
  }, [allRecipes]);

  const roleCounts = useMemo(() => {
    let hoofd = 0;
    let erbij = 0;
    for (const recipe of allRecipes) {
      if (getRecipeRole(recipe) === 'hoofdgerecht') hoofd++;
      else erbij++;
    }
    return { hoofd, erbij };
  }, [allRecipes]);

  const pinnedOrderMap = useMemo(
    () => new Map<string, number>(pinnedIds.map((id, idx) => [id, idx])),
    [pinnedIds]
  );

  const filteredRecipes = useMemo(() => {
    const filtered = allRecipes.filter((recipe) => {
      const role = getRecipeRole(recipe);
      if (selectedRole === 'vastgezet' && !pinnedIdSet.has(recipe.id)) {
        return false;
      }
      if (selectedRole === 'hoofdgerecht' && role !== 'hoofdgerecht') {
        return false;
      }
      if (selectedRole === 'erbij' && role === 'hoofdgerecht') {
        return false;
      }
      if (selectedCategory !== 'Alle' && recipe.categorie !== selectedCategory) {
        return false;
      }
      if (selectedEffort !== 'Alle' && recipe.effort !== selectedEffort) {
        return false;
      }
      return matchesSearch(recipe, searchQuery);
    });

    // Gepinde recepten blijven ALTIJD bovenaan staan (zowel bij Standaard als bij Minste te halen)
    return [...filtered].sort((a, b) => {
      const aPinned = pinnedIdSet.has(a.id);
      const bPinned = pinnedIdSet.has(b.id);
      if (aPinned !== bPinned) return aPinned ? -1 : 1;

      if (sortMode === 'minste') {
        const sumA = recipeSummaries.get(a.id);
        const sumB = recipeSummaries.get(b.id);
        const diffBuy = (sumA?.toBuyCount ?? 99) - (sumB?.toBuyCount ?? 99);
        if (diffBuy !== 0) return diffBuy;
        const diffCost = (sumA?.estimatedCost ?? 99) - (sumB?.estimatedCost ?? 99);
        if (Math.abs(diffCost) >= 0.01) return diffCost;
      }

      if (aPinned && bPinned) {
        return (
          (pinnedOrderMap.get(a.id) ?? 9999) - (pinnedOrderMap.get(b.id) ?? 9999)
        );
      }

      return 0;
    });
  }, [
    allRecipes,
    searchQuery,
    selectedCategory,
    selectedEffort,
    selectedRole,
    sortMode,
    recipeSummaries,
    pinnedIdSet,
    pinnedOrderMap,
  ]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    selectedCategory !== 'Alle' ||
    selectedEffort !== 'Alle' ||
    selectedRole !== 'Alle' ||
    sortMode !== 'standaard';

  const resetFilters = () => {
    const empty = new URLSearchParams();
    latestParamsRef.current = empty;
    setSearchParams(empty, { replace: true });
  };

  const currentSearch = searchParams.toString() ? `?${searchParams.toString()}` : '';

  return (
    <div>
      <section className="home-hero">
        <h1>Jouw receptenboek</h1>
        <p>
          Direct te schalen per persoon, eenvoudig te combineren tot één
          maaltijd en klaar voor één A4-printkaart.
        </p>
      </section>

      <section className="filter-panel" aria-label="Recepten zoeken en filteren">
        <div className="search-row">
          <div className="search-input-wrap">
            <Search size={18} className="search-icon" aria-hidden="true" />
            <label htmlFor="recipe-search" className="sr-only">
              Zoek op gerecht, ingrediënt of categorie
            </label>
            <input
              ref={searchInputRef}
              id="recipe-search"
              type="search"
              className="search-input"
              placeholder="Zoek op gerecht of ingrediënt..."
              value={searchQuery}
              onChange={(event) => updateParam('q', event.target.value)}
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                className="search-clear-btn"
                onClick={() => {
                  updateParam('q', '');
                  searchInputRef.current?.focus();
                }}
                aria-label="Zoektekst wissen"
              >
                <X size={18} aria-hidden="true" />
              </button>
            )}
          </div>

          <div>
            <div className="filter-section-label">Type</div>
            <div
              className="effort-filter-group"
              role="group"
              aria-label="Filter op type recept"
            >
              {(
                [
                  ['Alle', `Alle (${allRecipes.length})`],
                  ...(pinnedIds.length > 0 || selectedRole === 'vastgezet'
                    ? ([['vastgezet', `Vastgezet (${pinnedIds.length})`]] as const)
                    : []),
                  ['hoofdgerecht', `Maaltijden (${roleCounts.hoofd})`],
                  ['erbij', `Erbij (${roleCounts.erbij})`],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  className="filter-chip filter-chip--compact"
                  aria-pressed={selectedRole === value}
                  onClick={() => updateParam('rol', value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="filter-section-label">Effort level</div>
            <div
              className="effort-filter-group"
              role="group"
              aria-label="Filter op effort level"
            >
              {(['Alle', ...EFFORT_LEVELS] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  className="filter-chip filter-chip--compact"
                  aria-pressed={selectedEffort === level}
                  onClick={() => updateParam('effort', level)}
                >
                  {level}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <div className="filter-section-label">Categorieën</div>
          <div className="category-strip-wrap">
            <div
              className="category-strip"
              role="group"
              aria-label="Filter op categorie"
            >
              <button
                type="button"
                className="filter-chip filter-chip--compact"
                aria-pressed={selectedCategory === 'Alle'}
                onClick={() => updateParam('cat', 'Alle')}
              >
                Alle ({allRecipes.length})
              </button>
              {RECIPE_CATEGORIES.map((category) => {
                const count = categoryCounts.get(category) ?? 0;
                return (
                  <button
                    key={category}
                    type="button"
                    className={`filter-chip filter-chip--compact${
                      count === 0 ? ' filter-chip--empty' : ''
                    }`}
                    aria-pressed={selectedCategory === category}
                    onClick={() => updateParam('cat', category)}
                  >
                    {category} ({count})
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="filter-summary-row">
          <span aria-live="polite">
            {filteredRecipes.length === 1
              ? '1 recept gevonden'
              : `${filteredRecipes.length} recepten gevonden`}
            {allRecipes.length !== filteredRecipes.length
              ? ` (van ${allRecipes.length} totaal)`
              : ''}
          </span>

          <div className="filter-summary-actions">
            <div className="sort-control">
              <span className="sort-label" id="recipe-sort-label">
                Sorteer:
              </span>
              <div
                className="sort-segmented"
                role="group"
                aria-labelledby="recipe-sort-label"
              >
                <button
                  type="button"
                  className="sort-segment-btn"
                  aria-pressed={sortMode === 'standaard'}
                  onClick={() => updateParam('sort', 'standaard')}
                >
                  Standaard
                </button>
                <button
                  type="button"
                  className="sort-segment-btn"
                  aria-pressed={sortMode === 'minste'}
                  onClick={() => updateParam('sort', 'minste')}
                >
                  Minste te halen
                </button>
              </div>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={resetFilters}
              >
                <RotateCcw size={16} aria-hidden="true" />
                <span>Filters wissen</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {filteredRecipes.length === 0 ? (
        <section className="empty-state" aria-live="polite">
          <h2>Geen recepten voor deze selectie</h2>
          <p>
            Pas je zoekterm aan of wis de gekozen categorie- en effort-filters om
            alle recepten weer te zien.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={resetFilters}
            >
              <RotateCcw size={16} aria-hidden="true" />
              <span>Alle filters wissen</span>
            </button>
          )}
        </section>
      ) : (
        <section aria-label="Receptenoverzicht">
          <div className="recipe-grid">
            {filteredRecipes.map((recipe) => {
              const summary = recipeSummaries.get(recipe.id)!;
              const role = getRecipeRole(recipe);
              const recommendedAddons = getRecommendedAddons(recipe);
              const reversePairings = getReversePairingsFor(recipe.id);

              let pairingHint: string | null = null;
              if (recommendedAddons.length > 0) {
                const joiner =
                  recipe.aanbevolenErbij?.selectie === 'meerdere' ? ' & ' : ' of ';
                pairingHint = `Combineer met ${recommendedAddons
                  .map((a) => getShortRecipeTitle(a.titel))
                  .join(joiner)}`;
              } else if (reversePairings.length > 0) {
                const previewTitles = reversePairings
                  .slice(0, 2)
                  .map((p) => getShortRecipeTitle(p.titel))
                  .join(', ');
                const extraCount = reversePairings.length - 2;
                pairingHint =
                  extraCount > 0
                    ? `Erbij · lekker bij ${previewTitles} (+${extraCount} andere)`
                    : `Erbij · lekker bij ${previewTitles}`;
              } else if (role !== 'hoofdgerecht') {
                pairingHint = 'Bijgerecht / basis';
              }

              const isPinned = pinnedIdSet.has(recipe.id);

              return (
                <article
                  key={recipe.id}
                  className={`recipe-card${isPinned ? ' recipe-card--pinned' : ''}`}
                >
                  <button
                    type="button"
                    className="recipe-card-pin-btn"
                    aria-pressed={isPinned}
                    aria-label={
                      isPinned
                        ? `Maak ${recipe.titel} los`
                        : `Zet ${recipe.titel} vast bovenaan`
                    }
                    title={isPinned ? 'Losmaken' : 'Vastzetten bovenaan'}
                    onClick={() => togglePinRecipe(recipe.id)}
                  >
                    <Pin
                      size={18}
                      fill={isPinned ? 'currentColor' : 'none'}
                      aria-hidden="true"
                    />
                  </button>

                  <Link
                    to={`/recept/${recipe.id}`}
                    state={{ fromSearch: currentSearch }}
                    className="recipe-card-link"
                  >
                    <div className="recipe-card-top">
                      <span className="category-eyebrow">{recipe.categorie}</span>
                      <div className="recipe-card-badges">
                        {isPinned && (
                          <span className="pin-status-pill">Vastgezet</span>
                        )}
                        <EffortBadge effort={recipe.effort} />
                      </div>
                    </div>

                    <h2 className="recipe-card-title">{recipe.titel}</h2>

                    {pairingHint && (
                      <div className="card-pairing-hint">
                        <Layers size={14} aria-hidden="true" />
                        <span>{pairingHint}</span>
                      </div>
                    )}

                    <div className="recipe-card-meta">
                      <span className="meta-item">
                        <Clock size={16} aria-hidden="true" />
                        <span>{recipe.bereidingstijd}</span>
                      </span>
                      <span
                        className={`meta-item${
                          summary.toBuyCount === 0 ? ' meta-item--free' : ''
                        }`}
                      >
                        <ShoppingBag size={16} aria-hidden="true" />
                        <span>
                          {summary.toBuyCount === 0
                            ? '€ 0,00 (alles in huis)'
                            : `~${formatEuro(summary.estimatedCost)} extra`}
                        </span>
                      </span>
                      <span className="meta-item">
                        <Users size={16} aria-hidden="true" />
                        <span>Basis: {recipe.basisPersonen} pers.</span>
                      </span>
                    </div>

                    <div className="recipe-card-footer">
                      {summary.toBuyCount === 0 ? (
                        <span className="card-all-in-stock">
                          Alles in huis · {summary.totalCount} ingr.
                        </span>
                      ) : (
                        <span>
                          {summary.toBuyCount} te halen · {summary.totalCount} totaal
                        </span>
                      )}
                      <span className="recipe-card-cta">
                        <span>Open recept</span>
                        <ArrowRight size={16} aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
