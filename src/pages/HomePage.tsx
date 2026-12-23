import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronDown,
  Pin,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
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
  LEGACY_CATEGORY_MAP,
  RECIPE_CATEGORIES,
  RECIPE_CUISINES,
  Recipe,
  RecipeCategory,
  RecipeCuisine,
} from '../types/recipe';
import { getCategoryIcon, getCuisineIcon } from '../utils/categoryIcons';
import { composeMeal, getShortRecipeTitle } from '../utils/compose';
import { buildPinnedRecipeHref } from '../utils/pins';
import { formatEuro } from '../utils/scaling';
import {
  formatOverviewCostDisplay,
  getRecipeOverviewMetrics,
  matchRecipeSearchWithVariant,
  RecipeOverviewMetrics,
  ResolvedRecipeVariant,
  resolveRecipeVariant,
} from '../utils/variants';

type HomeBrowseTab = 'gerechten' | 'keukens';

function getRecipeLinkedNames(
  recipe: Recipe,
  recipePool: readonly Recipe[]
): string[] {
  return [
    ...getRecommendedAddons(recipe, recipePool).map((r) => r.titel),
    ...getReversePairingsFor(recipe.id, recipePool).map((r) => r.titel),
  ];
}

function parseCategory(raw: string | null): RecipeCategory | 'Alle' {
  if (!raw) return 'Alle';
  if ((RECIPE_CATEGORIES as readonly string[]).includes(raw)) {
    return raw as RecipeCategory;
  }
  if (raw in LEGACY_CATEGORY_MAP) {
    return LEGACY_CATEGORY_MAP[raw] ?? 'Alle';
  }
  return 'Alle';
}

function parseCuisine(raw: string | null): RecipeCuisine | 'Alle' {
  if (raw && (RECIPE_CUISINES as readonly string[]).includes(raw)) {
    return raw as RecipeCuisine;
  }
  return 'Alle';
}

function parseBrowseTab(raw: string | null): HomeBrowseTab {
  return raw === 'keukens' ? 'keukens' : 'gerechten';
}

function parseEffort(raw: string | null): EffortLevel | 'Alle' {
  if (raw && (EFFORT_LEVELS as readonly string[]).includes(raw)) {
    return raw as EffortLevel;
  }
  return 'Alle';
}

function parseRoleFilter(raw: string | null): HomeRoleFilter {
  if (
    raw === 'hoofdgerecht' ||
    raw === 'erbij' ||
    raw === 'vastgezet' ||
    raw === 'eigen'
  ) {
    return raw;
  }
  return 'Alle';
}

function parseSortMode(raw: string | null): HomeSortMode {
  return raw === 'minste' ? 'minste' : 'standaard';
}

function compactTimeLabel(timeDisplay: string): string {
  return timeDisplay
    .replace(/^ca\.\s*/i, '')
    .replace(/\bminuten\b/gi, 'min')
    .trim();
}

export function HomePage() {
  const {
    effectiveRecipes: allRecipes,
    getEffectiveRecipeById,
    customRecipeCount,
    isCustomRecipe,
    hasRecipeDraftChanges,
    openRecipeCoach,
    kitchens,
    activeKitchen,
    setActiveKitchenId,
    catalog,
    activePantryIds,
    pinnedIds,
    pinnedIdSet,
    pinnedConfigs,
    togglePinRecipe,
    shoppingList,
    shoppingListEntryCount,
    shoppingListBadgeCount,
    isRecipeOnShoppingList,
    toggleRecipeOnShoppingList,
  } = usePantry();

  const otherKitchen =
    kitchens.find((k) => k.id !== activeKitchen.id) ?? kitchens[0];

  const [searchParams, setSearchParams] = useSearchParams();
  const [isFilterOpen, setIsFilterOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const filterTriggerRef = useRef<HTMLButtonElement | null>(null);
  const coachTriggerRef = useRef<HTMLButtonElement | null>(null);
  const gerechtenTabRef = useRef<HTMLButtonElement | null>(null);
  const keukensTabRef = useRef<HTMLButtonElement | null>(null);

  const searchQuery = searchParams.get('q') ?? '';
  const selectedCategory = parseCategory(searchParams.get('cat'));
  const selectedCuisine = parseCuisine(searchParams.get('keuken'));
  const browseTab = parseBrowseTab(searchParams.get('tab'));
  const selectedEffort = parseEffort(searchParams.get('effort'));
  const selectedRole = parseRoleFilter(searchParams.get('rol'));
  const sortMode = parseSortMode(searchParams.get('sort'));
  const showAllList = searchParams.get('weergave') === 'alle';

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
    key: 'q' | 'cat' | 'keuken' | 'tab' | 'effort' | 'rol' | 'sort' | 'weergave',
    value: string,
    options?: { push?: boolean }
  ) => {
    const next = new URLSearchParams(latestParamsRef.current);
    if (
      !value ||
      value === 'Alle' ||
      (key === 'sort' && value === 'standaard') ||
      (key === 'tab' && value === 'gerechten')
    ) {
      next.delete(key);
    } else {
      next.set(key, value);
      if (key === 'weergave') {
        next.delete('cat');
        next.delete('keuken');
      } else if (key !== 'tab') {
        // Zodra een zoekterm, categorie, wereldkeuken, filter of sortering actief wordt, verlaat de pure ?weergave=alle-stand
        next.delete('weergave');
      }
    }
    latestParamsRef.current = next;
    setSearchParams(next, { replace: !options?.push });
  };

  const returnToBrowseTiles = (targetTab: HomeBrowseTab = 'gerechten') => {
    const next = new URLSearchParams();
    if (targetTab === 'keukens') {
      next.set('tab', 'keukens');
    }
    latestParamsRef.current = next;
    setSearchParams(next, { replace: false });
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
          getRecipeLinkedNames(recipe, allRecipes)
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

  const cuisineCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const cuisine of RECIPE_CUISINES) {
      counts.set(cuisine, 0);
    }
    for (const recipe of allRecipes) {
      for (const cuisine of recipe.keukens ?? []) {
        counts.set(cuisine, (counts.get(cuisine) ?? 0) + 1);
      }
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
    return { hoofd, erbij, pinned: pinnedIds.length, custom: customRecipeCount };
  }, [allRecipes, pinnedIds.length, customRecipeCount]);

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
      if (selectedRole === 'eigen' && !isCustomRecipe(recipe.id)) {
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
      if (
        selectedCuisine !== 'Alle' &&
        !(recipe.keukens ?? []).includes(selectedCuisine)
      ) {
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
    selectedCuisine,
    selectedEffort,
    selectedRole,
    sortMode,
    recipeMetricsMap,
    searchVariantMatchMap,
    pinnedIdSet,
    pinnedOrderMap,
    isCustomRecipe,
  ]);

  const activeFilterCount =
    (selectedCategory !== 'Alle' ? 1 : 0) +
    (selectedCuisine !== 'Alle' ? 1 : 0) +
    (selectedEffort !== 'Alle' ? 1 : 0) +
    (selectedRole !== 'Alle' ? 1 : 0);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    activeFilterCount > 0 ||
    sortMode !== 'standaard';

  const hasResettableExtraFilters =
    searchQuery.trim().length > 0 ||
    selectedEffort !== 'Alle' ||
    selectedRole !== 'Alle' ||
    sortMode !== 'standaard' ||
    (selectedCategory !== 'Alle' && selectedCuisine !== 'Alle');

  const resetFilters = () => {
    const empty = new URLSearchParams();
    latestParamsRef.current = empty;
    setSearchParams(empty, { replace: true });
  };

  const currentSearch = searchParams.toString()
    ? `?${searchParams.toString()}`
    : '';

  const countLabel =
    filteredRecipes.length === 1
      ? '1 recept'
      : `${filteredRecipes.length} recepten`;

  const extraFilterParts: string[] = [];
  if (selectedRole === 'hoofdgerecht') extraFilterParts.push('Maaltijden');
  if (selectedRole === 'erbij') extraFilterParts.push('Erbij');
  if (selectedRole === 'vastgezet') extraFilterParts.push('Vastgezet');
  if (selectedRole === 'eigen') extraFilterParts.push('Eigen recepten');
  if (selectedEffort !== 'Alle') extraFilterParts.push(`Effort: ${selectedEffort}`);

  // Splits vastgezette recepten netjes als eigen stille topsectie (zoals Stitch Screen 1)
  const pinnedList =
    selectedRole === 'vastgezet'
      ? []
      : filteredRecipes.filter((r) => pinnedIdSet.has(r.id));
  const regularList =
    selectedRole === 'vastgezet'
      ? filteredRecipes
      : filteredRecipes.filter((r) => !pinnedIdSet.has(r.id));

  const showBrowseTiles =
    !hasActiveFilters &&
    !showAllList &&
    selectedRole !== 'vastgezet' &&
    allRecipes.length > 0;

  const isTaxonomyOrAllBrowse =
    !showBrowseTiles &&
    (selectedCategory !== 'Alle' ||
      selectedCuisine !== 'Alle' ||
      (showAllList && !hasActiveFilters));

  const isCuisinePrimaryBrowse =
    selectedCuisine !== 'Alle' && selectedCategory === 'Alle';

  const activeBrowseTitle =
    selectedCategory !== 'Alle' && selectedCuisine !== 'Alle'
      ? `${selectedCategory} · ${selectedCuisine}`
      : selectedCategory !== 'Alle'
      ? selectedCategory
      : selectedCuisine !== 'Alle'
      ? selectedCuisine
      : 'Alle recepten';

  const isPureEmptyCategoryOrCuisine =
    filteredRecipes.length === 0 &&
    searchQuery.trim().length === 0 &&
    selectedEffort === 'Alle' &&
    selectedRole === 'Alle' &&
    ((selectedCategory !== 'Alle' &&
      selectedCuisine === 'Alle' &&
      (categoryCounts.get(selectedCategory) ?? 0) === 0) ||
      (selectedCuisine !== 'Alle' &&
        selectedCategory === 'Alle' &&
        (cuisineCounts.get(selectedCuisine) ?? 0) === 0));

  const handleBrowseTabKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>
  ) => {
    let nextTab: HomeBrowseTab | null = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      nextTab = browseTab === 'gerechten' ? 'keukens' : 'gerechten';
    } else if (event.key === 'Home') {
      nextTab = 'gerechten';
    } else if (event.key === 'End') {
      nextTab = 'keukens';
    }
    if (!nextTab) return;
    event.preventDefault();
    updateParam('tab', nextTab);
    if (nextTab === 'gerechten') {
      gerechtenTabRef.current?.focus();
    } else {
      keukensTabRef.current?.focus();
    }
  };

  const tileCategories = useMemo(
    () =>
      RECIPE_CATEGORIES.map((category) => ({
        category,
        count: categoryCounts.get(category) ?? 0,
      })),
    [categoryCounts]
  );

  const tileCuisines = useMemo(
    () =>
      RECIPE_CUISINES.map((cuisine) => ({
        cuisine,
        count: cuisineCounts.get(cuisine) ?? 0,
      })),
    [cuisineCounts]
  );

  const renderRecipeRow = (recipe: Recipe) => {
    const metrics = recipeMetricsMap.get(recipe.id)!;
    const matchedVariant =
      searchVariantMatchMap.get(recipe.id)?.matchedVariant ?? null;
    const role = getRecipeRole(recipe);
    const recommendedAddons = getRecommendedAddons(recipe, allRecipes);
    const reversePairings = getReversePairingsFor(recipe.id, allRecipes);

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

    const isPinned = pinnedIdSet.has(recipe.id);
    const savedPinConfig = isPinned ? pinnedConfigs[recipe.id] : undefined;
    const savedPinAddons =
      savedPinConfig && savedPinConfig.addonIds.length > 0
        ? savedPinConfig.addonIds
            .map((addonId) => getEffectiveRecipeById(addonId))
            .filter((r): r is Recipe => Boolean(r))
        : [];
    const hasPinnedCombo = Boolean(
      savedPinConfig &&
        (savedPinAddons.length > 0 || savedPinConfig.variantId)
    );

    const pinnedVariantResolution =
      hasPinnedCombo && savedPinConfig?.variantId
        ? resolveRecipeVariant(recipe, savedPinConfig.variantId)
        : null;
    const pinnedComposedMeal = hasPinnedCombo
      ? composeMeal(
          pinnedVariantResolution?.active.recipe ?? recipe,
          savedPinAddons,
          recipe.basisPersonen,
          false,
          { catalog, activePantryIds }
        )
      : null;

    const displayTitle = pinnedComposedMeal
      ? savedPinAddons.length > 0
        ? pinnedComposedMeal.titel
        : pinnedVariantResolution && !pinnedVariantResolution.active.isBasis
        ? `${recipe.titel} — ${pinnedVariantResolution.active.label}`
        : recipe.titel
      : recipe.titel;

    const detailTarget = matchedVariant
      ? `/recept/${recipe.id}?variant=${encodeURIComponent(matchedVariant.id)}`
      : savedPinConfig
      ? buildPinnedRecipeHref(recipe.id, savedPinConfig)
      : `/recept/${recipe.id}`;

    const isOnShoppingList = isRecipeOnShoppingList(recipe.id);
    const hasDraftChanges = hasRecipeDraftChanges(recipe.id);
    const isCustom = isCustomRecipe(recipe.id);

    const effortLabel = pinnedComposedMeal
      ? pinnedComposedMeal.effort
      : metrics.maxEffort && metrics.maxEffort !== metrics.minEffort
      ? `${metrics.minEffort}–${metrics.maxEffort}`
      : metrics.minEffort;

    const timeLabel = pinnedComposedMeal
      ? compactTimeLabel(pinnedComposedMeal.timeDisplay).replace(/\s*\([^)]+\)/, '')
      : compactTimeLabel(metrics.timeDisplay);

    const stockIsFree = pinnedComposedMeal
      ? pinnedComposedMeal.pantrySummary.toBuyCount === 0
      : metrics.allInStock || metrics.anyAllInStock;

    const costLabel = pinnedComposedMeal
      ? `~${formatEuro(pinnedComposedMeal.extraKostenSchatting)}`
      : formatOverviewCostDisplay(metrics)
          .replace(/\s*extra$/i, '')
          .replace(/^€\s*0,00\s*—\s*/i, '');

    const stockText = pinnedComposedMeal
      ? pinnedComposedMeal.pantrySummary.toBuyCount === 0
        ? 'Alles in huis'
        : `${pinnedComposedMeal.pantrySummary.toBuyCount} te halen`
      : metrics.allInStock
      ? 'Alles in huis'
      : metrics.hasVariants
      ? metrics.anyAllInStock
        ? 'Vanaf 0 te halen'
        : metrics.minToBuyCount === metrics.maxToBuyCount
        ? `${metrics.minToBuyCount} te halen`
        : `${metrics.minToBuyCount}–${metrics.maxToBuyCount} te halen`
      : `${metrics.bestSummary.toBuyCount} te halen`;

    const variantText =
      pinnedComposedMeal &&
      pinnedVariantResolution &&
      !pinnedVariantResolution.active.isBasis
        ? `Uitvoering: ${pinnedVariantResolution.active.label}`
        : metrics.hasVariants
        ? matchedVariant
          ? `Match: ${matchedVariant.label}`
          : `${metrics.variantCount} uitvoeringen`
        : null;

    const effectivePairingText =
      pinnedComposedMeal && savedPinAddons.length > 0
        ? `Combinatie${savedPinConfig?.prepMode === 'separate' ? ' · Apart' : ''}`
        : pairingText;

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
              {selectedCategory === 'Alle' && <>{recipe.categorie} · </>}
              {selectedCuisine === 'Alle' &&
                recipe.keukens &&
                recipe.keukens.length > 0 && (
                  <>{recipe.keukens.join(' / ')} · </>
                )}
              <span className="meta-nowrap">{timeLabel}</span>
              {!stockIsFree && (
                <>
                  {' · '}
                  <span className="meta-nowrap">{costLabel}</span>
                </>
              )}
              {' · '}
              <span className="meta-nowrap">{effortLabel}</span>
              {isCustom && (
                <span className="editorial-recipe-custom"> · Eigen</span>
              )}
              {hasDraftChanges && !isCustom && (
                <span className="editorial-recipe-modified"> · Aangepast</span>
              )}
            </span>

            <h2 className="editorial-recipe-title">{displayTitle}</h2>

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
              {effectivePairingText && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span>{effectivePairingText}</span>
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
                  ? `Maak ${displayTitle} los`
                  : `Zet ${displayTitle} vast bovenaan`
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
                  ? `Op lijst — verwijder ${displayTitle} van boodschappenlijst`
                  : `Lijst — zet ${displayTitle} op boodschappenlijst`
              }
              title={
                isOnShoppingList
                  ? 'Verwijder van boodschappenlijst'
                  : 'Zet op boodschappenlijst'
              }
              onClick={() =>
                toggleRecipeOnShoppingList(
                  recipe,
                  matchedVariant?.id ?? savedPinConfig?.variantId ?? null,
                  savedPinConfig?.addonIds ?? []
                )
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
        <div className="home-search-row">
          <div className="home-search-bar">
            <div className="editorial-search-wrap home-search-input-wrap">
              <Search size={17} className="search-icon" aria-hidden="true" />
              <label htmlFor="recipe-search" className="sr-only">
                Zoek op gerecht, ingrediënt, categorie of wereldkeuken
              </label>
              <input
                ref={searchInputRef}
                id="recipe-search"
                type="search"
                className={`editorial-search-input${
                  searchQuery.length === 0 ? ' editorial-search-input--compact-end' : ''
                }`}
                placeholder="Zoek in recepten…"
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

          {!isPureEmptyCategoryOrCuisine &&
            !(filteredRecipes.length === 0 && searchQuery.trim().length > 0) && (
              <button
                ref={coachTriggerRef}
                type="button"
                className="btn btn-outline home-coach-btn"
                aria-haspopup="dialog"
                onClick={() =>
                  openRecipeCoach({
                    preferredCategory:
                      selectedCategory !== 'Alle' ? selectedCategory : null,
                    preferredCuisine:
                      selectedCuisine !== 'Alle' ? selectedCuisine : null,
                    seedSearchQuery: searchQuery.trim() || null,
                    returnFocusRef: coachTriggerRef,
                  })
                }
              >
                <span className="home-coach-btn-main">
                  <Sparkles
                    size={15}
                    className="home-coach-btn-icon"
                    aria-hidden="true"
                  />
                  <span>Kookcoach</span>
                </span>
                <span className="home-coach-btn-hint">
                  <span>Nieuw gerecht</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </span>
              </button>
            )}
        </div>

        <div className="home-status-strip">
          <div className="home-status-left" aria-live="polite">
            <span className="home-status-count">{countLabel}</span>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              className="home-kitchen-toggle"
              aria-label={`Actieve keuken: ${activeKitchen.name} — tik om te wisselen naar ${otherKitchen.name}`}
              title={`Wissel naar keuken ${otherKitchen.name}`}
              onClick={() => setActiveKitchenId(otherKitchen.id)}
            >
              <span className="home-kitchen-prefix">Keuken: </span>
              <strong>{activeKitchen.name}</strong>
              <ArrowLeftRight size={13} aria-hidden="true" />
            </button>
            {extraFilterParts.length > 0 && (
              <span className="home-status-filters">
                · {extraFilterParts.join(' · ')}
              </span>
            )}
            {hasResettableExtraFilters && (
              <button
                type="button"
                className="inline-reset-link"
                onClick={resetFilters}
              >
                Wis
              </button>
            )}
          </div>

          {filteredRecipes.length > 0 && (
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
          )}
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

      <div className="home-sections-stack">
        {isTaxonomyOrAllBrowse && (
          <div className="home-category-active-head">
            <button
              type="button"
              className="back-link home-category-back-btn"
              onClick={() =>
                returnToBrowseTiles(
                  isCuisinePrimaryBrowse ? 'keukens' : 'gerechten'
                )
              }
            >
              <ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" />
              <span>
                {isCuisinePrimaryBrowse
                  ? 'Alle wereldkeukens'
                  : 'Alle categorieën'}
              </span>
            </button>
            <h2 className="home-category-active-title">{activeBrowseTitle}</h2>
          </div>
        )}

        {filteredRecipes.length === 0 ? (
          isPureEmptyCategoryOrCuisine ? (
            <section
              className="empty-state editorial-empty category-empty-state"
              aria-live="polite"
            >
              {(() => {
                const EmptyIcon = isCuisinePrimaryBrowse
                  ? getCuisineIcon(selectedCuisine as RecipeCuisine)
                  : getCategoryIcon(selectedCategory as RecipeCategory);
                return (
                  <span className="category-empty-icon" aria-hidden="true">
                    <EmptyIcon size={28} strokeWidth={1.6} />
                  </span>
                );
              })()}
              <h3>Nog geen recepten onder {activeBrowseTitle}</h3>
              <p>
                Deze plank is nog leeg — bedenk samen met je Kookcoach direct
                een gerecht vanaf de basis en voeg het met 1 tik toe aan je
                receptenboek.
              </p>
              <div className="category-empty-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() =>
                    openRecipeCoach({
                      preferredCategory: isCuisinePrimaryBrowse
                        ? null
                        : (selectedCategory as RecipeCategory),
                      preferredCuisine: isCuisinePrimaryBrowse
                        ? (selectedCuisine as RecipeCuisine)
                        : null,
                    })
                  }
                >
                  <Sparkles size={16} aria-hidden="true" />
                  <span>Bedenk een {activeBrowseTitle}-recept</span>
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => updateParam('weergave', 'alle', { push: true })}
                >
                  <span>Bekijk alle {allRecipes.length} recepten</span>
                  <ArrowRight size={16} aria-hidden="true" />
                </button>
              </div>
            </section>
          ) : (
            <section className="empty-state editorial-empty" aria-live="polite">
              <h2>Geen recepten gevonden</h2>
              <p>
                {searchQuery.trim().length > 0
                  ? `Nog geen recept voor “${searchQuery.trim()}” in je boek — laat de Kookcoach er direct een bedenken of pas je filters aan.`
                  : 'Pas je zoekterm aan of wis de actieve filters om alle recepten weer te zien.'}
              </p>
              <div className="category-empty-actions">
                {searchQuery.trim().length > 0 && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() =>
                      openRecipeCoach({
                        seedSearchQuery: searchQuery.trim(),
                      })
                    }
                  >
                    <Sparkles size={16} aria-hidden="true" />
                    <span>Bedenk een recept voor &ldquo;{searchQuery.trim()}&rdquo;</span>
                  </button>
                )}
                {hasActiveFilters && (
                  <button
                    type="button"
                    className={`btn ${
                      searchQuery.trim().length > 0 ? 'btn-outline' : 'btn-primary'
                    }`}
                    onClick={resetFilters}
                  >
                    <RotateCcw size={16} aria-hidden="true" />
                    <span>Alle filters wissen</span>
                  </button>
                )}
              </div>
            </section>
          )
        ) : (
          <>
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

            {showBrowseTiles ? (
              <section
                className="home-recipe-section home-categories-tiles-section"
                aria-label={
                  browseTab === 'keukens' ? 'Wereldkeukens' : 'Categorieën'
                }
              >
                <div className="home-browse-bar">
                  <div
                    className="underline-tabs home-browse-tabs"
                    role="tablist"
                    aria-label="Blader op gerechten of wereldkeukens"
                  >
                    <button
                      ref={gerechtenTabRef}
                      id="home-tab-gerechten"
                      type="button"
                      role="tab"
                      aria-selected={browseTab === 'gerechten'}
                      aria-controls="home-panel-gerechten"
                      tabIndex={browseTab === 'gerechten' ? 0 : -1}
                      className={`underline-tab${
                        browseTab === 'gerechten' ? ' underline-tab--active' : ''
                      }`}
                      onClick={() => updateParam('tab', 'gerechten')}
                      onKeyDown={handleBrowseTabKeyDown}
                    >
                      Gerechten
                    </button>
                    <button
                      ref={keukensTabRef}
                      id="home-tab-keukens"
                      type="button"
                      role="tab"
                      aria-selected={browseTab === 'keukens'}
                      aria-controls="home-panel-keukens"
                      tabIndex={browseTab === 'keukens' ? 0 : -1}
                      className={`underline-tab${
                        browseTab === 'keukens' ? ' underline-tab--active' : ''
                      }`}
                      onClick={() => updateParam('tab', 'keukens')}
                      onKeyDown={handleBrowseTabKeyDown}
                    >
                      Wereldkeukens
                    </button>
                  </div>

                  <button
                    type="button"
                    className="text-link-btn home-browse-all-link"
                    onClick={() =>
                      updateParam('weergave', 'alle', { push: true })
                    }
                  >
                    <span>Alle recepten</span>
                    <ArrowRight size={14} aria-hidden="true" />
                  </button>
                </div>

                {browseTab === 'gerechten' ? (
                  <div
                    id="home-panel-gerechten"
                    className="category-tile-grid"
                    role="tabpanel"
                    aria-labelledby="home-tab-gerechten"
                  >
                    {tileCategories.map(({ category, count }) => {
                      const Icon = getCategoryIcon(category);
                      return (
                        <button
                          key={category}
                          type="button"
                          className={`category-tile${
                            count === 0 ? ' category-tile--empty' : ''
                          }`}
                          onClick={() =>
                            updateParam('cat', category, { push: true })
                          }
                        >
                          <span className="category-tile-top">
                            <span
                              className="category-tile-icon"
                              aria-hidden="true"
                            >
                              <Icon size={19} strokeWidth={1.7} />
                            </span>
                            <span className="category-tile-count">{count}</span>
                          </span>
                          <span className="category-tile-title">{category}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    id="home-panel-keukens"
                    className="category-tile-grid"
                    role="tabpanel"
                    aria-labelledby="home-tab-keukens"
                  >
                    {tileCuisines.map(({ cuisine, count }) => {
                      const Icon = getCuisineIcon(cuisine);
                      return (
                        <button
                          key={cuisine}
                          type="button"
                          className={`category-tile${
                            count === 0 ? ' category-tile--empty' : ''
                          }`}
                          onClick={() =>
                            updateParam('keuken', cuisine, { push: true })
                          }
                        >
                          <span className="category-tile-top">
                            <span
                              className="category-tile-icon"
                              aria-hidden="true"
                            >
                              <Icon size={19} strokeWidth={1.7} />
                            </span>
                            <span className="category-tile-count">{count}</span>
                          </span>
                          <span className="category-tile-title">{cuisine}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : regularList.length > 0 ? (
              <section
                className="home-recipe-section"
                aria-label={
                  isTaxonomyOrAllBrowse ? activeBrowseTitle : 'Gevonden recepten'
                }
              >
                {isTaxonomyOrAllBrowse ? (
                  pinnedList.length > 0 && (
                    <h2 className="aisle-heading">Overige recepten</h2>
                  )
                ) : (
                  <h2 className="aisle-heading">
                    {selectedRole === 'vastgezet'
                      ? 'Vastgezet'
                      : selectedRole === 'eigen'
                      ? 'Eigen recepten'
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
          </>
        )}
      </div>

      <RecipeFilterDrawer
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        totalCount={allRecipes.length}
        filteredCount={filteredRecipes.length}
        selectedRole={selectedRole}
        selectedEffort={selectedEffort}
        selectedCategory={selectedCategory}
        selectedCuisine={selectedCuisine}
        sortMode={sortMode}
        roleCounts={roleCounts}
        categoryCounts={categoryCounts}
        cuisineCounts={cuisineCounts}
        hasActiveFilters={hasActiveFilters}
        onSelectRole={(role) => updateParam('rol', role)}
        onSelectEffort={(effort) => updateParam('effort', effort)}
        onSelectCategory={(cat) => updateParam('cat', cat)}
        onSelectCuisine={(keuken) => updateParam('keuken', keuken)}
        onSelectSort={(sort) => updateParam('sort', sort)}
        onResetFilters={resetFilters}
        returnFocusRef={filterTriggerRef}
      />
    </div>
  );
}
