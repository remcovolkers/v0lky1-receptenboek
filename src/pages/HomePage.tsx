import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Beef,
  Check,
  ChefHat,
  ChevronDown,
  Clock,
  Croissant,
  Flame,
  Pin,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Soup,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import {
  HomeRoleFilter,
  HomeSortMode,
  RecipeFilterDrawer,
} from '../components/RecipeFilterDrawer';
import { usePantry } from '../context/PantryContext';
import {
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
import {
  formatOverviewCostDisplay,
  getRecipeOverviewMetrics,
  matchRecipeSearchWithVariant,
  RecipeOverviewMetrics,
  ResolvedRecipeVariant,
} from '../utils/variants';

function getRecipeLinkedNames(recipe: Recipe): string[] {
  return [
    ...getRecommendedAddons(recipe).map((r) => r.titel),
    ...getReversePairingsFor(recipe.id).map((r) => r.titel),
  ];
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

function parseRoleFilter(raw: string | null): HomeRoleFilter {
  if (raw === 'hoofdgerecht' || raw === 'erbij' || raw === 'vastgezet') {
    return raw;
  }
  return 'Alle';
}

function parseSortMode(raw: string | null): HomeSortMode {
  return raw === 'minste' ? 'minste' : 'standaard';
}

function compactCategoryLabel(category: RecipeCategory): string {
  switch (category) {
    case 'Stoof, Oven & Comfort':
      return 'Stoof & Comfort';
    case 'Vlees, Burgers & Streetfood':
      return 'Vlees & Streetfood';
    case 'Bijgerechten, Sauzen & Basis':
      return 'Erbij & Basis';
    case 'Soepen & Maaltijdsalades':
      return 'Soep & Salade';
    case 'Ontbijt, Lunch & Bakken':
      return 'Ontbijt & Bakken';
    default:
      return category;
  }
}

function compactTimeLabel(timeDisplay: string): string {
  return timeDisplay
    .replace(/^ca\.\s*/i, '')
    .replace(/\bminuten\b/gi, 'min')
    .trim();
}

function getCategoryIcon(category: RecipeCategory) {
  switch (category) {
    case 'Doordeweeks & Snel':
      return Clock;
    case 'Stoof, Oven & Comfort':
      return Flame;
    case 'Pasta, Rijst & Noedels':
      return UtensilsCrossed;
    case 'Vlees, Burgers & Streetfood':
      return Beef;
    case 'Soepen & Maaltijdsalades':
      return Soup;
    case 'Bijgerechten, Sauzen & Basis':
      return ChefHat;
    case 'Ontbijt, Lunch & Bakken':
      return Croissant;
  }
}

export function HomePage() {
  const {
    effectiveRecipes: allRecipes,
    hasRecipeDraftChanges,
    activeKitchen,
    catalog,
    activePantryIds,
    pinnedIds,
    pinnedIdSet,
    togglePinRecipe,
    shoppingList,
    shoppingListEntryCount,
    shoppingListBadgeCount,
    isRecipeOnShoppingList,
    toggleRecipeOnShoppingList,
  } = usePantry();

  const [searchParams, setSearchParams] = useSearchParams();
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const filterTriggerRef = useRef<HTMLButtonElement | null>(null);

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

  const recipeMetricsMap = useMemo(() => {
    const map = new Map<string, RecipeOverviewMetrics>();
    for (const recipe of allRecipes) {
      map.set(
        recipe.id,
        getRecipeOverviewMetrics(recipe, catalog, activePantryIds)
      );
    }
    return map;
  }, [allRecipes, catalog, activePantryIds]);

  const searchVariantMatchMap = useMemo(() => {
    const map = new Map<
      string,
      { matched: boolean; matchedVariant: ResolvedRecipeVariant | null }
    >();
    for (const recipe of allRecipes) {
      map.set(
        recipe.id,
        matchRecipeSearchWithVariant(
          recipe,
          searchQuery,
          getRecipeLinkedNames(recipe)
        )
      );
    }
    return map;
  }, [allRecipes, searchQuery]);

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
    return { hoofd, erbij, pinned: pinnedIds.length };
  }, [allRecipes, pinnedIds.length]);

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
      const metrics = recipeMetricsMap.get(recipe.id);
      if (
        selectedEffort !== 'Alle' &&
        !(metrics?.allEfforts.has(selectedEffort) ?? recipe.effort === selectedEffort)
      ) {
        return false;
      }
      return searchVariantMatchMap.get(recipe.id)?.matched ?? true;
    });

    return [...filtered].sort((a, b) => {
      const aPinned = pinnedIdSet.has(a.id);
      const bPinned = pinnedIdSet.has(b.id);
      if (aPinned !== bPinned) return aPinned ? -1 : 1;

      if (sortMode === 'minste') {
        const sumA = recipeMetricsMap.get(a.id)?.bestSummary;
        const sumB = recipeMetricsMap.get(b.id)?.bestSummary;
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
    selectedCategory,
    selectedEffort,
    selectedRole,
    sortMode,
    recipeMetricsMap,
    searchVariantMatchMap,
    pinnedIdSet,
    pinnedOrderMap,
  ]);

  const activeFilterCount =
    (selectedCategory !== 'Alle' ? 1 : 0) +
    (selectedEffort !== 'Alle' ? 1 : 0) +
    (selectedRole !== 'Alle' ? 1 : 0);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    activeFilterCount > 0 ||
    sortMode !== 'standaard';

  const resetFilters = () => {
    const empty = new URLSearchParams();
    latestParamsRef.current = empty;
    setSearchParams(empty, { replace: true });
  };

  const currentSearch = searchParams.toString()
    ? `?${searchParams.toString()}`
    : '';

  const statusParts: string[] = [
    filteredRecipes.length === 1
      ? '1 recept'
      : `${filteredRecipes.length} recepten`,
    `Voorraad: ${activeKitchen.name}`,
  ];
  if (selectedCategory !== 'Alle') {
    statusParts.push(compactCategoryLabel(selectedCategory));
  }
  if (selectedRole === 'hoofdgerecht') statusParts.push('Maaltijden');
  if (selectedRole === 'erbij') statusParts.push('Erbij');
  if (selectedRole === 'vastgezet') statusParts.push('Vastgezet');
  if (selectedEffort !== 'Alle') statusParts.push(`Effort: ${selectedEffort}`);

  // Splits vastgezette recepten netjes als eigen stille topsectie (zoals Stitch Screen 1)
  const pinnedList =
    selectedRole === 'vastgezet'
      ? []
      : filteredRecipes.filter((r) => pinnedIdSet.has(r.id));
  const regularList =
    selectedRole === 'vastgezet'
      ? filteredRecipes
      : filteredRecipes.filter((r) => !pinnedIdSet.has(r.id));

  const showCategoryTiles =
    !hasActiveFilters && selectedRole !== 'vastgezet' && regularList.length > 0;

  const groupedRegularCategories = useMemo(() => {
    if (!showCategoryTiles) return [];
    const byCat = new Map<RecipeCategory, number>();
    for (const cat of RECIPE_CATEGORIES) {
      byCat.set(cat, 0);
    }
    for (const recipe of regularList) {
      byCat.set(recipe.categorie, (byCat.get(recipe.categorie) ?? 0) + 1);
    }
    return RECIPE_CATEGORIES.map((category) => ({
      category,
      count: byCat.get(category) ?? 0,
    })).filter((g) => g.count > 0);
  }, [showCategoryTiles, regularList]);

  const renderRecipeRow = (recipe: Recipe) => {
    const metrics = recipeMetricsMap.get(recipe.id)!;
    const matchedVariant =
      searchVariantMatchMap.get(recipe.id)?.matchedVariant ?? null;
    const role = getRecipeRole(recipe);
    const recommendedAddons = getRecommendedAddons(recipe);
    const reversePairings = getReversePairingsFor(recipe.id);

    let pairingText: string | null = null;
    if (recommendedAddons.length > 0) {
      const joiner =
        recipe.aanbevolenErbij?.selectie === 'meerdere' ? ' & ' : ', ';
      pairingText = `Erbij: ${recommendedAddons
        .map((a) => getShortRecipeTitle(a.titel))
        .join(joiner)}`;
    } else if (reversePairings.length > 0) {
      const preview = reversePairings
        .slice(0, 2)
        .map((p) => getShortRecipeTitle(p.titel))
        .join(', ');
      const extraCount = reversePairings.length - 2;
      pairingText =
        extraCount > 0
          ? `Bij: ${preview} (+${extraCount})`
          : `Bij: ${preview}`;
    } else if (role !== 'hoofdgerecht') {
      pairingText = 'Bijgerecht / basis';
    }

    const detailTarget = matchedVariant
      ? `/recept/${recipe.id}?variant=${encodeURIComponent(matchedVariant.id)}`
      : `/recept/${recipe.id}`;

    const isPinned = pinnedIdSet.has(recipe.id);
    const isOnShoppingList = isRecipeOnShoppingList(recipe.id);
    const hasDraftChanges = hasRecipeDraftChanges(recipe.id);

    const effortLabel =
      metrics.maxEffort && metrics.maxEffort !== metrics.minEffort
        ? `${metrics.minEffort}–${metrics.maxEffort}`
        : metrics.minEffort;

    const costLabel = formatOverviewCostDisplay(metrics)
      .replace(/\s*extra$/i, '')
      .replace(/^€\s*0,00\s*—\s*/i, '');

    const stockIsFree = metrics.allInStock || metrics.anyAllInStock;
    const stockText = metrics.allInStock
      ? 'Alles in huis'
      : metrics.hasVariants
      ? metrics.anyAllInStock
        ? 'Vanaf 0 te halen'
        : metrics.minToBuyCount === metrics.maxToBuyCount
        ? `${metrics.minToBuyCount} te halen`
        : `${metrics.minToBuyCount}–${metrics.maxToBuyCount} te halen`
      : `${metrics.bestSummary.toBuyCount} te halen`;

    const variantText = metrics.hasVariants
      ? matchedVariant
        ? `Match: ${matchedVariant.label}`
        : `${metrics.variantCount} uitvoeringen`
      : null;

    return (
      <article
        key={recipe.id}
        className={`editorial-recipe-row${
          isPinned ? ' editorial-recipe-row--pinned' : ''
        }`}
      >
        <div className="editorial-recipe-content">
          <Link
            to={detailTarget}
            state={{ fromSearch: currentSearch }}
            className="editorial-recipe-link"
          >
            <span className="editorial-recipe-meta">
              {compactCategoryLabel(recipe.categorie)} ·{' '}
              {compactTimeLabel(metrics.timeDisplay)}
              {!stockIsFree ? ` · ${costLabel}` : ''} · {effortLabel}
              {hasDraftChanges && (
                <span className="editorial-recipe-modified"> · Aangepast</span>
              )}
            </span>

            <h2 className="editorial-recipe-title">{recipe.titel}</h2>

            <span className="editorial-recipe-sub">
              {variantText && (
                <>
                  <span>{variantText}</span>
                  <span aria-hidden="true"> · </span>
                </>
              )}
              <span
                className={stockIsFree ? 'editorial-in-stock-text' : undefined}
              >
                {stockText}
              </span>
              {pairingText && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>{pairingText}</span>
                </>
              )}
            </span>
          </Link>

          <div className="editorial-recipe-actions">
            <button
              type="button"
              className={`icon-action-btn editorial-pin-btn${
                isPinned ? ' editorial-pin-btn--active' : ''
              }`}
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
                size={16}
                strokeWidth={1.8}
                fill={isPinned ? 'currentColor' : 'none'}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              className={`icon-action-btn editorial-list-btn${
                isOnShoppingList ? ' editorial-list-btn--active' : ''
              }`}
              aria-pressed={isOnShoppingList}
              aria-label={
                isOnShoppingList
                  ? `Op lijst — verwijder ${recipe.titel} van boodschappenlijst`
                  : `Lijst — zet ${recipe.titel} op boodschappenlijst`
              }
              title={
                isOnShoppingList
                  ? 'Verwijder van boodschappenlijst'
                  : 'Zet op boodschappenlijst'
              }
              onClick={() =>
                toggleRecipeOnShoppingList(recipe, matchedVariant?.id ?? null)
              }
            >
              {isOnShoppingList ? (
                <Check size={18} strokeWidth={2.2} aria-hidden="true" />
              ) : (
                <Plus size={19} strokeWidth={1.8} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="home-editorial">
      <h1 className="sr-only">Receptenboek — Alle recepten</h1>

      <section
        className="home-search-zone"
        aria-label="Recepten zoeken en filteren"
      >
        <div className="home-search-bar">
          <div className="editorial-search-wrap home-search-input-wrap">
            <Search size={17} className="search-icon" aria-hidden="true" />
            <label htmlFor="recipe-search" className="sr-only">
              Zoek op gerecht, ingrediënt of categorie
            </label>
            <input
              ref={searchInputRef}
              id="recipe-search"
              type="search"
              className={`editorial-search-input${
                searchQuery.length === 0 ? ' editorial-search-input--compact-end' : ''
              }`}
              placeholder="Zoek recept of ingrediënt"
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
                <X size={17} aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            ref={filterTriggerRef}
            type="button"
            className={`home-filter-trigger${
              activeFilterCount > 0 ? ' home-filter-trigger--active' : ''
            }`}
            aria-haspopup="dialog"
            aria-label={
              activeFilterCount > 0
                ? `Filter (${activeFilterCount} actief)`
                : 'Filter recepten'
            }
            onClick={() => setIsFilterOpen(true)}
          >
            <SlidersHorizontal size={16} strokeWidth={1.8} aria-hidden="true" />
            <span>
              Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </span>
          </button>
        </div>

        <div className="home-status-strip">
          <div className="home-status-left" aria-live="polite">
            <span>{statusParts.join(' · ')}</span>
            {hasActiveFilters && (
              <button
                type="button"
                className="inline-reset-link"
                onClick={resetFilters}
              >
                Wis
              </button>
            )}
          </div>

          <button
            type="button"
            className="home-sort-link"
            aria-label={`Sorteer: ${
              sortMode === 'minste' ? 'Minste te halen' : 'Standaard'
            } — wissel sorteervolgorde`}
            onClick={() =>
              updateParam(
                'sort',
                sortMode === 'minste' ? 'standaard' : 'minste'
              )
            }
          >
            <span>
              Sorteer:{' '}
              <strong>
                {sortMode === 'minste' ? 'Minste te halen' : 'Standaard'}
              </strong>
            </span>
            <ChevronDown size={14} aria-hidden="true" />
          </button>
        </div>

        {shoppingListBadgeCount > 0 && (
          <Link to="/boodschappen" className="home-shopping-strip">
            <span className="home-shopping-strip-text">
              <strong>Boodschappen:</strong>{' '}
              {shoppingListEntryCount > 0
                ? `${shoppingListEntryCount} ${
                    shoppingListEntryCount === 1 ? 'gerecht' : 'gerechten'
                  }`
                : `${shoppingListBadgeCount} ${
                    shoppingListBadgeCount === 1 ? 'los item' : 'losse items'
                  }`}
              {' · '}
              {shoppingList.totalToBuyCount === 0 && shoppingListEntryCount > 0
                ? 'Alles in huis'
                : shoppingList.remainingToBuyCount === 0 &&
                  shoppingList.checkedToBuyCount > 0
                ? 'Alles in karretje · Zet op voorraad'
                : `Nog ${shoppingList.remainingToBuyCount} te halen`}
            </span>
            <span className="home-shopping-strip-link">
              <span>Bekijk lijst</span>
              <ArrowRight size={14} aria-hidden="true" />
            </span>
          </Link>
        )}
      </section>

      {filteredRecipes.length === 0 ? (
        <section className="empty-state editorial-empty" aria-live="polite">
          <h2>Geen recepten gevonden</h2>
          <p>
            Pas je zoekterm aan of wis de actieve filters om alle recepten weer
            te zien.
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
        <div className="home-sections-stack">
          {pinnedList.length > 0 && (
            <section
              className="home-recipe-section"
              aria-label="Vastgezette recepten"
            >
              <h2 className="aisle-heading">Vastgezet</h2>
              <div className="editorial-recipe-grid">
                {pinnedList.map(renderRecipeRow)}
              </div>
            </section>
          )}

          {regularList.length > 0 && showCategoryTiles ? (
            <section
              className="home-recipe-section home-categories-tiles-section"
              aria-label="Categorieën"
            >
              <h2 className="aisle-heading">Categorieën</h2>
              <div className="category-tile-grid">
                {groupedRegularCategories.map(({ category, count }) => {
                  const Icon = getCategoryIcon(category);
                  return (
                    <button
                      key={category}
                      type="button"
                      className="category-tile"
                      onClick={() => updateParam('cat', category)}
                    >
                      <span className="category-tile-top">
                        <span className="category-tile-icon" aria-hidden="true">
                          <Icon size={20} strokeWidth={1.7} />
                        </span>
                        <span className="category-tile-count">{count}</span>
                      </span>
                      <span className="category-tile-title">
                        {compactCategoryLabel(category)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ) : regularList.length > 0 ? (
            <section
              className="home-recipe-section"
              aria-label={selectedCategory !== 'Alle' ? selectedCategory : 'Alle recepten'}
            >
              {selectedCategory !== 'Alle' ? (
                <div className="home-category-active-head">
                  <button
                    type="button"
                    className="back-link home-category-back-btn"
                    onClick={() => updateParam('cat', 'Alle')}
                  >
                    <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
                    <span>Alle categorieën</span>
                  </button>
                  <h2 className="home-category-active-title">
                    {selectedCategory}
                  </h2>
                </div>
              ) : (
                <h2 className="aisle-heading">
                  {selectedRole === 'vastgezet'
                    ? 'Vastgezet'
                    : hasActiveFilters
                    ? 'Gevonden recepten'
                    : 'Alle recepten'}
                </h2>
              )}
              <div className="editorial-recipe-grid">
                {regularList.map(renderRecipeRow)}
              </div>
            </section>
          ) : null}
        </div>
      )}

      <RecipeFilterDrawer
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        totalCount={allRecipes.length}
        filteredCount={filteredRecipes.length}
        selectedRole={selectedRole}
        selectedEffort={selectedEffort}
        selectedCategory={selectedCategory}
        sortMode={sortMode}
        roleCounts={roleCounts}
        categoryCounts={categoryCounts}
        hasActiveFilters={hasActiveFilters}
        onSelectRole={(role) => updateParam('rol', role)}
        onSelectEffort={(effort) => updateParam('effort', effort)}
        onSelectCategory={(cat) => updateParam('cat', cat)}
        onSelectSort={(sort) => updateParam('sort', sort)}
        onResetFilters={resetFilters}
        returnFocusRef={filterTriggerRef}
      />
    </div>
  );
}
