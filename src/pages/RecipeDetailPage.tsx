import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Link,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  FileText,
  GitCommitHorizontal,
  History,
  Minus,
  PackagePlus,
  Pin,
  Plus,
  Printer,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Sun,
  Tag,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { AddOnPickerDrawer } from '../components/AddOnPickerDrawer';
import {
  CookedPantryConfirmSelection,
  CookedPantryDrawer,
} from '../components/CookedPantryDrawer';
import { CookingAssistantDrawer } from '../components/CookingAssistantDrawer';
import {
  FinishShoppingConfirmSelection,
  FinishShoppingDrawer,
} from '../components/FinishShoppingDrawer';
import { OverflowMenu, OverflowMenuItem } from '../components/OverflowMenu';
import { PrintCard } from '../components/PrintCard';
import { PrintPreviewModal } from '../components/PrintPreviewModal';
import { RecipeCategoryDrawer } from '../components/RecipeCategoryDrawer';
import { usePantry } from '../context/PantryContext';
import {
  getRecommendedAddons,
  getReversePairingsFor,
} from '../data/recipes';
import { useWakeLock } from '../hooks/useWakeLock';
import { Recipe, RecipeLocalState } from '../types/recipe';
import {
  buildComposedClipboardList,
  composeMeal,
  computeStartClockTime,
  formatStepScheduleLabel,
  getShortRecipeTitle,
  makeGroceryBucketKey,
  MAX_ADDONS,
  parseServeTimeHHMM,
  PrepViewMode,
} from '../utils/compose';
import { buildCookingContext } from '../utils/cookingContext';
import { GitHubPublishError } from '../utils/githubPublish';
import {
  buildPostCookPantryChecklist,
  calculateDynamicMealCost,
  getRecipePantryIds,
} from '../utils/pantry';
import {
  computeActiveBodyInlineDiff,
  MAX_COOKING_NOTE_LENGTH,
  serializeCanonicalRecipeJson,
} from '../utils/recipeOverrides';
import { formatEuro, MAX_PERSONEN, MIN_PERSONEN } from '../utils/scaling';
import { buildRecipeFinishShoppingPlan } from '../utils/shoppingList';
import {
  getDefaultRecipeState,
  loadRecipeState,
  saveRecipeState,
} from '../utils/storage';
import { BASIS_VARIANT_ID, resolveRecipeVariant } from '../utils/variants';

interface LocationState {
  fromSearch?: string;
}

type MobileRecipeTab = 'ingredienten' | 'bereiding';

const SERVE_TIME_SESSION_KEY = 'receptenboek:v1:serve-time';

function loadSessionServeTime(): string {
  try {
    const raw = window.sessionStorage.getItem(SERVE_TIME_SESSION_KEY);
    return raw && parseServeTimeHHMM(raw) !== null ? raw : '';
  } catch {
    return '';
  }
}

function saveSessionServeTime(value: string): void {
  try {
    if (value && parseServeTimeHHMM(value) !== null) {
      window.sessionStorage.setItem(SERVE_TIME_SESSION_KEY, value);
    } else {
      window.sessionStorage.removeItem(SERVE_TIME_SESSION_KEY);
    }
  } catch {
    // Negeer sessionStorage-fouten
  }
}

function formatStepNumeral(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function RecipeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const fromSearch = (location.state as LocationState | null)?.fromSearch ?? '';

  const {
    effectiveRecipes,
    isCustomRecipe,
    isCustomRecipePendingPublish,
    deleteCustomRecipe,
    syncConfig,
    getBaseRecipeById,
    getEffectiveRecipeById,
    getRecipeOverrideEntry,
    addRecipeCookingNote,
    removeRecipeCookingNote,
    setRecipeCategoryOverride,
    resetRecipeBodyOverride,
    publishRecipeOverrideToGitHub,
    lastRecipeOverrideUndo,
    undoLastRecipeOverrideAction,
    canPublishToGitHub,
    kitchens,
    activeKitchen,
    setActiveKitchenId,
    catalog,
    activePantryIds,
    isRecipePinned,
    isExactPinConfigMatch,
    togglePinRecipe,
    getShoppingListEntry,
    upsertShoppingEntry,
    removeShoppingEntry,
    applyPostCookPantryUpdate,
    addRecipeCheckedToPantry,
    lastPantryCycleUndo,
    undoLastPantryCycleAction,
    openPantryDrawer,
    setActiveRecipeContext,
  } = usePantry();

  const otherKitchen =
    kitchens.find((k) => k.id !== activeKitchen.id) ?? kitchens[0];

  const recipe = id ? getEffectiveRecipeById(id) : undefined;
  const originalRecipe = id ? getBaseRecipeById(id) : undefined;

  const [state, setState] = useState<RecipeLocalState>(() =>
    recipe
      ? loadRecipeState(recipe.id, recipe.basisPersonen)
      : getDefaultRecipeState(4)
  );
  const [mobileTab, setMobileTab] = useState<MobileRecipeTab>(() =>
    state.checkedSteps.length > 0 || state.checkedMiseEnPlace.length > 0
      ? 'bereiding'
      : 'ingredienten'
  );
  const [targetServeTime, setTargetServeTime] = useState<string>(() =>
    loadSessionServeTime()
  );
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedJustNow, setCopiedJustNow] = useState(false);
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [showAddonPicker, setShowAddonPicker] = useState(false);
  const [showCategoryDrawer, setShowCategoryDrawer] = useState(false);
  const [showCookedDrawer, setShowCookedDrawer] = useState(false);
  const [showRecipeToPantryDrawer, setShowRecipeToPantryDrawer] = useState(false);
  const [showAssistantDrawer, setShowAssistantDrawer] = useState(false);
  const [assistantInitialPrompt, setAssistantInitialPrompt] = useState<
    string | null
  >(null);
  const [revealedOriginals, setRevealedOriginals] = useState<Set<string>>(
    () => new Set()
  );
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [confirmResetOverride, setConfirmResetOverride] = useState(false);
  const [confirmDeleteCustom, setConfirmDeleteCustom] = useState(false);
  const [showAllReversePairings, setShowAllReversePairings] = useState(false);
  const [copiedJsonJustNow, setCopiedJsonJustNow] = useState(false);
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [overrideStatusMessage, setOverrideStatusMessage] = useState<
    string | null
  >(null);
  const [localCycleBanner, setLocalCycleBanner] = useState<{
    area: 'post-cook' | 'recipe-to-pantry';
    message: string;
    undoId: number;
    savedChecks?: Pick<
      RecipeLocalState,
      'checkedGroceries' | 'checkedMiseEnPlace' | 'checkedSteps'
    >;
  } | null>(null);

  const menuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const pickerTriggerRef = useRef<HTMLButtonElement | null>(null);
  const cookedTriggerRef = useRef<HTMLButtonElement | null>(null);
  const recipeToPantryTriggerRef = useRef<HTMLButtonElement | null>(null);
  const assistantFabRef = useRef<HTMLButtonElement | null>(null);
  const postCookRefineRef = useRef<HTMLButtonElement | null>(null);
  const activeAssistantTriggerRef = useRef<
    React.RefObject<HTMLButtonElement | null>
  >(assistantFabRef);
  const cycleUndoBtnRef = useRef<HTMLButtonElement | null>(null);
  const wakeLock = useWakeLock();

  const closePrintPreview = useCallback(() => setShowPrintPreview(false), []);
  const closeAddonPicker = useCallback(() => setShowAddonPicker(false), []);
  const closeCookedDrawer = useCallback(() => setShowCookedDrawer(false), []);
  const closeRecipeToPantryDrawer = useCallback(
    () => setShowRecipeToPantryDrawer(false),
    []
  );
  const closeAssistantDrawer = useCallback(
    () => setShowAssistantDrawer(false),
    []
  );
  const consumeAssistantInitialPrompt = useCallback(
    () => setAssistantInitialPrompt(null),
    []
  );

  // Parse en valideer ?erbij=slug1,slug2 uit de URL
  const { selectedAddons, invalidAddonIds } = useMemo(() => {
    if (!recipe) {
      return { selectedAddons: [] as Recipe[], invalidAddonIds: [] as string[] };
    }
    const rawParam = searchParams.get('erbij') ?? '';
    const requestedIds = rawParam
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0 && s !== recipe.id);

    const valid: Recipe[] = [];
    const invalid: string[] = [];
    const seen = new Set<string>();

    for (const addonId of requestedIds) {
      if (seen.has(addonId) || valid.length >= MAX_ADDONS) continue;
      seen.add(addonId);
      const found = getEffectiveRecipeById(addonId);
      if (found) {
        valid.push(found);
      } else {
        invalid.push(addonId);
      }
    }

    return { selectedAddons: valid, invalidAddonIds: invalid };
  }, [recipe, searchParams, getEffectiveRecipeById]);

  const selectedAddonIds = useMemo(
    () => selectedAddons.map((a) => a.id),
    [selectedAddons]
  );

  const recommendedAddons = useMemo(
    () => (recipe ? getRecommendedAddons(recipe, effectiveRecipes) : []),
    [recipe, effectiveRecipes]
  );

  const reversePairings = useMemo(
    () => (recipe ? getReversePairingsFor(recipe.id, effectiveRecipes) : []),
    [recipe, effectiveRecipes]
  );

  const pantryLookup = useMemo(
    () => ({ catalog, activePantryIds }),
    [catalog, activePantryIds]
  );

  const variantResolution = useMemo(
    () => (recipe ? resolveRecipeVariant(recipe, searchParams.get('variant')) : null),
    [recipe, searchParams]
  );

  const activeRecipe = variantResolution?.active.recipe ?? recipe;
  const activeScopeId = variantResolution?.active.scopeId ?? recipe?.id;

  const prepMode: PrepViewMode =
    searchParams.get('bereiding') === 'apart' ? 'separate' : 'combined';

  const explicitSeparateParam = searchParams.get('apart');
  const explicitSeparateIds = useMemo(() => {
    if (explicitSeparateParam === null) return undefined;
    if (explicitSeparateParam.trim() === '' || explicitSeparateParam.trim() === 'geen') {
      return [];
    }
    return explicitSeparateParam
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }, [explicitSeparateParam]);

  const meal = useMemo(
    () =>
      activeRecipe
        ? composeMeal(
            activeRecipe,
            selectedAddons,
            state.personen,
            state.hidePantry,
            pantryLookup,
            activeScopeId,
            explicitSeparateIds
          )
        : null,
    [
      activeRecipe,
      selectedAddons,
      state.personen,
      state.hidePantry,
      pantryLookup,
      activeScopeId,
      explicitSeparateIds,
    ]
  );

  const recipePantryIds = useMemo(
    () =>
      activeRecipe
        ? getRecipePantryIds([activeRecipe, ...selectedAddons], catalog, activePantryIds)
        : [],
    [activeRecipe, selectedAddons, catalog, activePantryIds]
  );

  useEffect(() => {
    if (!meal || recipePantryIds.length === 0) {
      setActiveRecipeContext(null);
      return;
    }
    setActiveRecipeContext({
      title: meal.titel,
      pantryIds: recipePantryIds,
    });
    return () => setActiveRecipeContext(null);
  }, [meal, recipePantryIds, setActiveRecipeContext]);

  useEffect(() => {
    if (!id) return;
    const loaded = getEffectiveRecipeById(id);
    if (!loaded) return;
    const nextState = loadRecipeState(loaded.id, loaded.basisPersonen);
    setState(nextState);
    setMobileTab(
      nextState.checkedSteps.length > 0 || nextState.checkedMiseEnPlace.length > 0
        ? 'bereiding'
        : 'ingredienten'
    );
    setFeedback(null);
    setLocalCycleBanner(null);
    setShowCookedDrawer(false);
    setShowRecipeToPantryDrawer(false);
    setShowAssistantDrawer(false);
    setRevealedOriginals(new Set());
    setConfirmPublish(false);
    setConfirmResetOverride(false);
    setConfirmDeleteCustom(false);
    setShowAllReversePairings(false);
    setPublishError(null);
    setOverrideStatusMessage(null);
    setShowNoteForm(false);
    setNoteDraft('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (invalidAddonIds.length > 0) {
      setFeedback(
        'Een gekoppeld recept uit de link kon niet worden gevonden; alleen bestaande recepten worden getoond.'
      );
    } else if (variantResolution?.isInvalidRequested) {
      setFeedback(
        `De gevraagde uitvoering uit de link bestaat niet; standaardversie "${variantResolution.active.label}" wordt getoond.`
      );
    }
  }, [invalidAddonIds, variantResolution]);

  useEffect(() => {
    if (!recipe) return;
    saveRecipeState(recipe.id, state);
  }, [recipe, state]);

  useEffect(() => {
    if (!meal) {
      document.title = 'Recept niet gevonden — Receptenboek';
      return;
    }
    document.title = `${meal.titel} (${state.personen} pers.) — Receptenboek`;
  }, [meal, state.personen]);

  useEffect(() => {
    if (wakeLock.statusMessage) {
      setFeedback(wakeLock.statusMessage);
    }
  }, [wakeLock.statusMessage]);

  const prevKitchenIdRef = useRef(activeKitchen.id);
  useEffect(() => {
    if (prevKitchenIdRef.current !== activeKitchen.id) {
      prevKitchenIdRef.current = activeKitchen.id;
      setLocalCycleBanner(null);
      setFeedback(null);
    }
  }, [activeKitchen.id]);

  const setAddonIdsInUrl = useCallback(
    (nextIds: string[]) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (nextIds.length === 0) {
            next.delete('erbij');
            next.delete('bereiding');
            next.delete('apart');
          } else {
            next.set('erbij', nextIds.slice(0, MAX_ADDONS).join(','));
          }
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const setPrepModeInUrl = useCallback(
    (nextMode: PrepViewMode) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (nextMode === 'separate') {
            next.set('bereiding', 'apart');
          } else {
            next.delete('bereiding');
          }
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const setSeparateIdsInUrl = useCallback(
    (nextSeparateIds: string[], defaultIds: string[]) => {
      const sortedNext = [...nextSeparateIds].sort();
      const sortedDef = [...defaultIds].sort();
      const matchesDefault =
        sortedNext.length === sortedDef.length &&
        sortedNext.every((v, idx) => v === sortedDef[idx]);

      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (matchesDefault) {
            next.delete('apart');
          } else if (nextSeparateIds.length === 0) {
            next.set('apart', 'geen');
          } else {
            next.set('apart', nextSeparateIds.join(','));
          }
          return next;
        },
        { replace: true }
      );
    },
    [setSearchParams]
  );

  const handleServeTimeChange = useCallback((nextVal: string) => {
    setTargetServeTime(nextVal);
    saveSessionServeTime(nextVal);
  }, []);

  const selectVariantInUrl = useCallback(
    (variantId: string) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (!variantId || variantId === BASIS_VARIANT_ID) {
            next.delete('variant');
          } else {
            next.set('variant', variantId);
          }
          return next;
        },
        { replace: true }
      );
      setFeedback(null);
    },
    [setSearchParams]
  );

  if (!recipe || !activeRecipe || !meal || !variantResolution) {
    return (
      <section className="empty-state editorial-empty">
        <h1>Recept niet gevonden</h1>
        <p>
          Dit recept staat niet (meer) in je receptenboek. Ga terug naar het
          overzicht om een ander gerecht te kiezen.
        </p>
        <Link to="/" className="btn btn-primary">
          <ArrowLeft size={18} aria-hidden="true" />
          <span>Terug naar alle recepten</span>
        </Link>
      </section>
    );
  }

  const isScaled = state.personen !== recipe.basisPersonen;
  const checkedGroceriesSet = new Set(state.checkedGroceries);
  const checkedMiseSet = new Set(state.checkedMiseEnPlace);
  const checkedStepsSet = new Set(state.checkedSteps);

  const recommendedIdsSet = new Set(recommendedAddons.map((r) => r.id));
  const activeRecommendedIds = selectedAddonIds.filter((addonId) =>
    recommendedIdsSet.has(addonId)
  );
  const extraCustomAddons = selectedAddons.filter(
    (addon) => !recommendedIdsSet.has(addon.id)
  );

  const isMultiSelectPairing = recipe.aanbevolenErbij?.selectie === 'meerdere';

  const selectRecommendedAddon = (addonId: string | null) => {
    const customIds = extraCustomAddons.map((a) => a.id);
    if (addonId === null) {
      setAddonIdsInUrl([]);
      return;
    }
    if (selectedAddonIds.includes(addonId)) {
      setAddonIdsInUrl(
        selectedAddonIds.filter((existing) => existing !== addonId)
      );
      return;
    }
    if (isMultiSelectPairing) {
      if (selectedAddonIds.length < MAX_ADDONS) {
        setAddonIdsInUrl([...selectedAddonIds, addonId]);
      } else {
        setAddonIdsInUrl([...selectedAddonIds.slice(1), addonId]);
      }
      return;
    }
    if (activeRecommendedIds.length <= 1) {
      setAddonIdsInUrl([addonId, ...customIds].slice(0, MAX_ADDONS));
    } else {
      setAddonIdsInUrl([addonId]);
    }
  };

  const toggleAnyAddon = (addonId: string) => {
    if (selectedAddonIds.includes(addonId)) {
      setAddonIdsInUrl(
        selectedAddonIds.filter((existing) => existing !== addonId)
      );
    } else if (selectedAddonIds.length < MAX_ADDONS) {
      setAddonIdsInUrl([...selectedAddonIds, addonId]);
    }
  };

  const visibleGroceryKeys: string[] = [];
  for (const group of meal.groceryGroups) {
    for (const item of group.items) {
      visibleGroceryKeys.push(item.key);
    }
  }
  const checkedVisibleCount = visibleGroceryKeys.filter((key) =>
    checkedGroceriesSet.has(key)
  ).length;

  const remainingToBuyCount = meal.allGroceryGroups.reduce(
    (sum, group) =>
      sum +
      group.items.filter(
        (item) => !item.inVoorraad && !checkedGroceriesSet.has(item.key)
      ).length,
    0
  );

  const liveCostSummary = calculateDynamicMealCost(
    [activeRecipe, ...selectedAddons],
    catalog,
    activePantryIds,
    (afdeling, item) =>
      checkedGroceriesSet.has(makeGroceryBucketKey(afdeling, item))
  );

  const allMiseKeys = meal.miseSections.flatMap((s) =>
    s.items.map((i) => i.key)
  );
  const checkedMiseCount = allMiseKeys.filter((k) =>
    checkedMiseSet.has(k)
  ).length;

  const orderedActiveStepKeys =
    meal.isComposed && prepMode === 'combined'
      ? [
          ...meal.separateStepSections.flatMap((s) => s.steps.map((st) => st.key)),
          ...meal.combinedTimeline.map((st) => st.key),
        ]
      : meal.stepSections.flatMap((s) => s.steps.map((st) => st.key));
  const allStepKeys = orderedActiveStepKeys;
  const checkedStepsCount = allStepKeys.filter((k) =>
    checkedStepsSet.has(k)
  ).length;
  const firstUncheckedStepKey =
    allStepKeys.find((k) => !checkedStepsSet.has(k)) ?? null;

  const validServeTime =
    parseServeTimeHHMM(targetServeTime) !== null ? targetServeTime.trim() : null;
  const allSeparateMaxMinutes = meal.stepSections
    .flatMap((s) => s.steps)
    .reduce((max, st) => {
      const m = st.minutenVoorServeren;
      return typeof m === 'number' && Number.isFinite(m) && m > max ? m : max;
    }, 0);
  const activeScheduleStartMinutes =
    meal.isComposed && prepMode === 'combined'
      ? meal.combinedTimeline.length > 0
        ? meal.timelineStartMinutes
        : null
      : allSeparateMaxMinutes;
  const startClockTime =
    validServeTime && activeScheduleStartMinutes !== null
      ? computeStartClockTime(activeScheduleStartMinutes, validServeTime)
      : null;

  const toggleComponentSeparate = (componentId: string) => {
    const isCurrentlySeparate = meal.separateRecipeIds.includes(componentId);
    const nextSeparate = isCurrentlySeparate
      ? meal.separateRecipeIds.filter((existing) => existing !== componentId)
      : [...meal.separateRecipeIds, componentId];
    setSeparateIdsInUrl(nextSeparate, meal.defaultSeparateRecipeIds);
  };

  const totalProgressChecks =
    checkedVisibleCount + checkedMiseCount + checkedStepsCount;

  const updatePersonen = (delta: number) => {
    setState((prev) => ({
      ...prev,
      personen: Math.min(
        MAX_PERSONEN,
        Math.max(MIN_PERSONEN, prev.personen + delta)
      ),
    }));
  };

  const toggleGrocery = (key: string) => {
    setLocalCycleBanner(null);
    setState((prev) => {
      const exists = prev.checkedGroceries.includes(key);
      return {
        ...prev,
        checkedGroceries: exists
          ? prev.checkedGroceries.filter((k) => k !== key)
          : [...prev.checkedGroceries, key],
      };
    });
  };

  const toggleMise = (key: string) => {
    setLocalCycleBanner(null);
    setState((prev) => {
      const exists = prev.checkedMiseEnPlace.includes(key);
      return {
        ...prev,
        checkedMiseEnPlace: exists
          ? prev.checkedMiseEnPlace.filter((k) => k !== key)
          : [...prev.checkedMiseEnPlace, key],
      };
    });
  };

  const toggleStep = (key: string) => {
    setLocalCycleBanner(null);
    setState((prev) => {
      const exists = prev.checkedSteps.includes(key);
      return {
        ...prev,
        checkedSteps: exists
          ? prev.checkedSteps.filter((k) => k !== key)
          : [...prev.checkedSteps, key],
      };
    });
  };

  const resetGroceries = () => {
    setLocalCycleBanner(null);
    setState((prev) => ({ ...prev, checkedGroceries: [] }));
    setFeedback('Boodschappenvinkjes zijn gereset.');
  };

  const resetAllChecks = () => {
    setLocalCycleBanner(null);
    setState((prev) => ({
      ...prev,
      checkedGroceries: [],
      checkedMiseEnPlace: [],
      checkedSteps: [],
    }));
    setFeedback('Alle vinkjes voor dit recept zijn gereset.');
  };

  const copyTextSafely = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // val terug op textarea copy
    }
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  };

  const handleCopyGroceries = async () => {
    const listText = buildComposedClipboardList(
      meal,
      state.personen,
      checkedGroceriesSet
    );
    const ok = await copyTextSafely(listText);
    if (ok) {
      setCopiedJustNow(true);
      setFeedback(
        `Boodschappenlijst voor ${meal.titel} (${state.personen} ${
          state.personen === 1 ? 'persoon' : 'personen'
        }) gekopieerd.`
      );
      window.setTimeout(() => setCopiedJustNow(false), 2500);
    } else {
      setFeedback(
        'Kon niet automatisch kopiëren — kopieer de lijst eventueel handmatig.'
      );
    }
  };

  const triggerPrint = () => {
    setShowPrintPreview(false);
    window.setTimeout(() => {
      window.print();
    }, 60);
  };

  const existingShoppingEntry = getShoppingListEntry(recipe.id);
  const activeVariantParam =
    variantResolution.hasVariants && !variantResolution.active.isBasis
      ? variantResolution.active.id
      : undefined;

  const isCustom = isCustomRecipe(recipe.id);
  const isCustomPendingBuild = isCustomRecipePendingPublish(recipe.id);

  const primaryOverrideEntry = getRecipeOverrideEntry(recipe.id);
  const primaryInlineDiff = originalRecipe
    ? computeActiveBodyInlineDiff(
        originalRecipe,
        recipe,
        primaryOverrideEntry,
        activeVariantParam ?? null,
        state.personen
      )
    : null;

  const inlineDiffByRecipeId = new Map<
    string,
    ReturnType<typeof computeActiveBodyInlineDiff>
  >();
  if (primaryInlineDiff) {
    inlineDiffByRecipeId.set(recipe.id, primaryInlineDiff);
  }
  for (const addon of selectedAddons) {
    const baseAddon = getBaseRecipeById(addon.id);
    if (baseAddon) {
      inlineDiffByRecipeId.set(
        addon.id,
        computeActiveBodyInlineDiff(
          baseAddon,
          addon,
          getRecipeOverrideEntry(addon.id),
          null,
          state.personen
        )
      );
    }
  }

  const toggleRevealOriginal = (diffKey: string) => {
    setRevealedOriginals((prev) => {
      const next = new Set(prev);
      if (next.has(diffKey)) next.delete(diffKey);
      else next.add(diffKey);
      return next;
    });
  };

  const primaryNotes = primaryOverrideEntry?.notes ?? [];
  const notesByRecipeId: Record<string, typeof primaryNotes> = {
    [recipe.id]: primaryNotes,
  };
  for (const addon of selectedAddons) {
    notesByRecipeId[addon.id] = getRecipeOverrideEntry(addon.id)?.notes ?? [];
  }

  const cookingContext = buildCookingContext({
    meal,
    activeVariantId: activeVariantParam ?? null,
    activeVariantLabel:
      variantResolution.hasVariants ? variantResolution.active.label : null,
    personen: state.personen,
    kitchenName: activeKitchen.name,
    prepMode,
    targetServeTime: validServeTime,
    checkedGroceries: checkedGroceriesSet,
    checkedMiseEnPlace: checkedMiseSet,
    checkedSteps: checkedStepsSet,
    catalog,
    activePantryIds,
    notesByRecipeId,
  });

  const handlePublishToGitHub = async () => {
    setIsPublishing(true);
    setPublishError(null);
    try {
      const onlyCatChanged =
        Boolean(primaryInlineDiff?.changedMeta.categorie) &&
        !primaryInlineDiff?.changedMeta.keukens &&
        primaryInlineDiff?.summaryItems.length === 1;
      const onlyKeukensChanged =
        Boolean(primaryInlineDiff?.changedMeta.keukens) &&
        !primaryInlineDiff?.changedMeta.categorie &&
        primaryInlineDiff?.summaryItems.length === 1;
      const onlyTaxonomyChanged =
        Boolean(
          primaryInlineDiff?.changedMeta.categorie &&
            primaryInlineDiff?.changedMeta.keukens
        ) && primaryInlineDiff?.summaryItems.length === 2;
      const keukensText =
        recipe.keukens && recipe.keukens.length > 0
          ? recipe.keukens.join(', ')
          : 'geen';
      const commitMessage = isCustom
        ? `recept(${recipe.id}): nieuw recept "${recipe.titel}" toegevoegd`
        : onlyCatChanged
        ? `recept(${recipe.id}): categorie gewijzigd naar ${recipe.categorie}`
        : onlyKeukensChanged
        ? `recept(${recipe.id}): wereldkeuken gewijzigd naar ${keukensText}`
        : onlyTaxonomyChanged
        ? `recept(${recipe.id}): categorie en wereldkeuken bijgewerkt`
        : primaryInlineDiff?.changedMeta.categorie ||
          primaryInlineDiff?.changedMeta.keukens
        ? `recept(${recipe.id}): recept, categorie en wereldkeuken bijgewerkt`
        : undefined;
      const res = await publishRecipeOverrideToGitHub(recipe.id, commitMessage);
      setConfirmPublish(false);
      setOverrideStatusMessage(
        `Definitief opgeslagen in je receptenboek${
          res.updatedIndex ? ' (incl. overzicht)' : ''
        }! Binnen ~1 minuut staat de nieuwe versie automatisch live.`
      );
    } catch (err) {
      setPublishError(
        err instanceof GitHubPublishError
          ? err.message
          : 'Definitief opslaan mislukte. Controleer je GitHub recept-token en verbinding.'
      );
    } finally {
      setIsPublishing(false);
    }
  };

  const handleResetToOriginal = () => {
    const res = resetRecipeBodyOverride(recipe.id, { keepNotes: true });
    setConfirmResetOverride(false);
    setPublishError(null);
    setRevealedOriginals(new Set());
    if (res) {
      setOverrideStatusMessage(res.summary);
    }
  };

  const handleCopyRecipeJson = async () => {
    const json = serializeCanonicalRecipeJson(recipe);
    const ok = await copyTextSafely(json);
    if (ok) {
      setCopiedJsonJustNow(true);
      setOverrideStatusMessage(
        `Volledige recept-JSON voor ${recipe.titel} gekopieerd naar je klembord.`
      );
      window.setTimeout(() => setCopiedJsonJustNow(false), 2500);
    } else {
      setOverrideStatusMessage('Kon recept-JSON niet kopiëren naar klembord.');
    }
  };

  const handleAddManualNote = (event: FormEvent) => {
    event.preventDefault();
    const clean = noteDraft.trim();
    if (!clean) return;
    addRecipeCookingNote(recipe.id, clean);
    setNoteDraft('');
    setShowNoteForm(false);
    setFeedback('Persoonlijke kooknotitie opgeslagen.');
  };

  const canUndoRecipeOverride =
    lastRecipeOverrideUndo !== null &&
    (lastRecipeOverrideUndo.recipeId === recipe.id ||
      selectedAddonIds.includes(lastRecipeOverrideUndo.recipeId));

  const getGroceryInlineChange = (itemKey: string) => {
    for (const diff of inlineDiffByRecipeId.values()) {
      const hit = diff.changedGroceriesByKey.get(itemKey);
      if (hit) return hit;
    }
    return null;
  };

  const allRemovedGroceries = Array.from(inlineDiffByRecipeId.values()).flatMap(
    (diff) => diff.removedGroceries
  );

  const isExactOnShoppingList =
    Boolean(existingShoppingEntry) &&
    existingShoppingEntry!.personen === state.personen &&
    (existingShoppingEntry!.variantId ?? undefined) === activeVariantParam &&
    existingShoppingEntry!.addonIds.length === selectedAddonIds.length &&
    existingShoppingEntry!.addonIds.every(
      (addonId, idx) => addonId === selectedAddonIds[idx]
    );
  const isOnListDifferentConfig =
    Boolean(existingShoppingEntry) && !isExactOnShoppingList;

  const postCookChecklist = buildPostCookPantryChecklist(
    [activeRecipe, ...selectedAddons],
    state.personen,
    catalog,
    activePantryIds
  );

  const recipeFinishPlan = buildRecipeFinishShoppingPlan(
    meal,
    checkedGroceriesSet,
    catalog,
    activePantryIds
  );

  const allStepsDone =
    allStepKeys.length > 0 && checkedStepsCount === allStepKeys.length;

  const canUndoLocalCycle =
    localCycleBanner !== null &&
    (localCycleBanner.savedChecks !== undefined ||
      lastPantryCycleUndo?.id === localCycleBanner.undoId);

  const handleConfirmCooked = (selection: CookedPantryConfirmSelection) => {
    const savedChecks = selection.resetRecipeChecks
      ? {
          checkedGroceries: [...state.checkedGroceries],
          checkedMiseEnPlace: [...state.checkedMiseEnPlace],
          checkedSteps: [...state.checkedSteps],
        }
      : undefined;

    const result = applyPostCookPantryUpdate({
      turnOffIds: selection.turnOffIds,
      turnOnIds: selection.turnOnIds,
      removeShoppingEntryId: selection.removeFromShoppingList
        ? recipe.id
        : undefined,
    });

    if (selection.resetRecipeChecks) {
      setState((prev) => ({
        ...prev,
        checkedGroceries: [],
        checkedMiseEnPlace: [],
        checkedSteps: [],
      }));
    }

    setShowCookedDrawer(false);
    setLocalCycleBanner({
      area: 'post-cook',
      message: result.summary,
      undoId: result.undoId,
      savedChecks,
    });
    window.requestAnimationFrame(() => {
      cycleUndoBtnRef.current?.focus();
    });
  };

  const handleConfirmRecipeToPantry = (
    selection: FinishShoppingConfirmSelection
  ) => {
    if (selection.turnOnIds.length === 0) {
      setShowRecipeToPantryDrawer(false);
      return;
    }

    const savedChecks = {
      checkedGroceries: [...state.checkedGroceries],
      checkedMiseEnPlace: [...state.checkedMiseEnPlace],
      checkedSteps: [...state.checkedSteps],
    };

    const result = addRecipeCheckedToPantry(selection.turnOnIds);
    const selectedSet = new Set(selection.turnOnIds);
    const removeKeys = new Set<string>();
    for (const item of recipeFinishPlan.toAddToPantry) {
      if (selectedSet.has(item.pantryId)) {
        for (const key of item.sourceCheckedKeys) removeKeys.add(key);
      }
    }
    for (const choice of recipeFinishPlan.choiceItems) {
      if (choice.options.some((opt) => selectedSet.has(opt.pantryId))) {
        for (const key of choice.sourceCheckedKeys) removeKeys.add(key);
      }
    }

    setState((prev) => ({
      ...prev,
      checkedGroceries: prev.checkedGroceries.filter((k) => !removeKeys.has(k)),
    }));

    setShowRecipeToPantryDrawer(false);
    setLocalCycleBanner({
      area: 'recipe-to-pantry',
      message: result.summary,
      undoId: result.undoId,
      savedChecks,
    });
    window.requestAnimationFrame(() => {
      cycleUndoBtnRef.current?.focus();
    });
  };

  const handleUndoLocalCycle = () => {
    if (!localCycleBanner) return;
    if (lastPantryCycleUndo?.id === localCycleBanner.undoId) {
      undoLastPantryCycleAction();
    }
    if (localCycleBanner.savedChecks) {
      const restored = localCycleBanner.savedChecks;
      setState((prev) => ({
        ...prev,
        checkedGroceries: restored.checkedGroceries,
        checkedMiseEnPlace: restored.checkedMiseEnPlace,
        checkedSteps: restored.checkedSteps,
      }));
    }
    const targetRef =
      localCycleBanner.area === 'post-cook'
        ? cookedTriggerRef
        : recipeToPantryTriggerRef;
    setLocalCycleBanner(null);
    setFeedback('Wijziging ongedaan gemaakt.');
    window.requestAnimationFrame(() => {
      targetRef.current?.focus();
    });
  };

  const handleToggleOnShoppingList = () => {
    if (isExactOnShoppingList) {
      removeShoppingEntry(recipe.id);
      setFeedback(
        `${meal.titel} van boodschappenlijst (${activeKitchen.name}) verwijderd.`
      );
      return;
    }
    upsertShoppingEntry({
      recipeId: recipe.id,
      variantId: activeVariantParam,
      addonIds: selectedAddonIds,
      personen: state.personen,
    });
    setFeedback(
      isOnListDifferentConfig
        ? `Boodschappenlijst (${activeKitchen.name}) bijgewerkt naar ${meal.titel} (${state.personen} ${
            state.personen === 1 ? 'persoon' : 'personen'
          }).`
        : `${meal.titel} (${state.personen} ${
            state.personen === 1 ? 'persoon' : 'personen'
          }) op boodschappenlijst (${activeKitchen.name}) gezet.`
    );
  };

  const currentPinConfig = {
    variantId: activeVariantParam,
    addonIds: selectedAddonIds,
    prepMode: meal.isComposed && prepMode === 'separate' ? ('separate' as const) : undefined,
    separateRecipeIds:
      meal.isComposed && prepMode === 'combined' && explicitSeparateParam !== null
        ? meal.separateRecipeIds
        : undefined,
  };
  const isPinned = isRecipePinned(recipe.id);
  const isExactPinned = isExactPinConfigMatch(recipe.id, currentPinConfig);
  const isPinnedDifferentConfig = isPinned && !isExactPinned;

  const handleTogglePin = () => {
    const outcome = togglePinRecipe(recipe.id, currentPinConfig);
    if (outcome === 'updated') {
      setFeedback(`Vastgezette combinatie bijgewerkt naar ${meal.titel}.`);
    } else if (outcome === 'pinned' && (meal.isComposed || activeVariantParam)) {
      setFeedback(`${meal.titel} vastgezet op Home.`);
    }
  };

  const overflowItems: OverflowMenuItem[] = [
    {
      id: 'print',
      label: 'Print A4',
      icon: <Printer size={16} />,
      onSelect: triggerPrint,
    },
    {
      id: 'preview',
      label: 'A4-voorbeeld',
      icon: <FileText size={16} />,
      onSelect: () => setShowPrintPreview(true),
    },
    {
      id: 'copy',
      label: copiedJustNow ? 'Lijst gekopieerd!' : 'Kopieer ingrediënten',
      icon: copiedJustNow ? <Check size={16} /> : <Copy size={16} />,
      onSelect: () => void handleCopyGroceries(),
    },
    {
      id: 'pantry',
      label: 'Voorraad aanpassen',
      icon: <SlidersHorizontal size={16} />,
      onSelect: () =>
        openPantryDrawer({
          initialFilter: 'recipe',
          returnFocusRef: menuTriggerRef,
        }),
    },
    {
      id: 'category',
      label: 'Categorie & wereldkeuken',
      icon: <Tag size={16} />,
      onSelect: () => setShowCategoryDrawer(true),
    },
    {
      id: 'note',
      label: 'Kooknotitie toevoegen',
      icon: <StickyNote size={16} />,
      onSelect: () => {
        setMobileTab('bereiding');
        setShowNoteForm(true);
      },
    },
    ...(totalProgressChecks > 0
      ? [
          {
            id: 'reset-all',
            label: `Reset alle vinkjes (${totalProgressChecks})`,
            icon: <RotateCcw size={16} />,
            onSelect: resetAllChecks,
          },
        ]
      : []),
    ...(isCustom
      ? [
          {
            id: 'delete-custom',
            label: 'Verwijder eigen recept',
            icon: <Trash2 size={16} />,
            danger: true,
            onSelect: () => {
              setConfirmDeleteCustom(true);
              setConfirmPublish(false);
              setConfirmResetOverride(false);
            },
          },
        ]
      : []),
  ];

  const compactTime = meal.timeDisplay
    .replace(/^ca\.\s*/i, '')
    .replace(/\bminuten\b/gi, 'min');

  const metaCostText =
    remainingToBuyCount === 0
      ? 'Alles in huis'
      : `~${formatEuro(liveCostSummary.estimatedCost)} extra`;

  return (
    <>
      <div className="screen-only recipe-detail-screen">
        {/* Focused top action bar (op mobiel vervangt dit de globale header) */}
        <div className="recipe-top-bar">
          <Link
            to={{ pathname: '/', search: fromSearch }}
            className="back-link"
          >
            <ArrowLeft size={17} strokeWidth={1.8} aria-hidden="true" />
            <span className="back-link-mobile">Recepten</span>
            <span className="back-link-desktop">Alle recepten</span>
          </Link>

          <div className="recipe-top-actions">
            <button
              type="button"
              className={`recipe-top-btn${
                isPinned ? ' recipe-top-btn--active' : ''
              }${isPinnedDifferentConfig ? ' recipe-top-btn--update' : ''}`}
              aria-pressed={isExactPinned}
              aria-label={
                isPinnedDifferentConfig
                  ? 'Pin bijwerken met huidige combinatie'
                  : isExactPinned
                  ? 'Vastgezet — losmaken'
                  : 'Vastzetten'
              }
              title={
                isPinnedDifferentConfig
                  ? 'Pin bijwerken'
                  : isExactPinned
                  ? 'Vastgezet'
                  : 'Vastzetten'
              }
              onClick={handleTogglePin}
            >
              <Pin
                size={17}
                strokeWidth={1.8}
                fill={isExactPinned ? 'currentColor' : 'none'}
                aria-hidden="true"
              />
              <span
                className={`recipe-top-btn-label${
                  isPinnedDifferentConfig ? ' recipe-top-btn-label--always' : ''
                }`}
              >
                {isPinnedDifferentConfig
                  ? 'Pin bijwerken'
                  : isExactPinned
                  ? 'Vastgezet'
                  : 'Vastzetten'}
              </span>
            </button>

            <button
              type="button"
              className={`recipe-top-btn${
                wakeLock.isActive ? ' recipe-top-btn--active' : ''
              }`}
              aria-pressed={wakeLock.isActive}
              aria-label={
                wakeLock.isActive
                  ? 'Scherm blijft aan — uitzetten'
                  : 'Scherm aan houden'
              }
              title={wakeLock.isActive ? 'Blijft aan' : 'Scherm aan'}
              onClick={() => void wakeLock.toggle()}
            >
              <Sun size={17} strokeWidth={1.8} aria-hidden="true" />
              <span className="recipe-top-btn-label">
                {wakeLock.isActive ? 'Blijft aan' : 'Scherm aan'}
              </span>
            </button>

            <button
              type="button"
              className="recipe-top-btn recipe-top-btn--desktop-only"
              onClick={triggerPrint}
            >
              <Printer size={17} strokeWidth={1.8} aria-hidden="true" />
              <span className="recipe-top-btn-label">Print A4</span>
            </button>

            <OverflowMenu
              items={overflowItems}
              ariaLabel="Meer acties voor dit recept"
              triggerRef={menuTriggerRef}
            />
          </div>
        </div>

        {/* Rustige redactionele receptkop direct op het papier — geen 4 kaarten meer */}
        <header className="recipe-editorial-head">
          <p className="recipe-editorial-meta">
            <span>{recipe.categorie}</span>
            {primaryInlineDiff?.changedMeta.categorie && (
              <span className="recipe-meta-changed">
                {' '}
                (was: {primaryInlineDiff.changedMeta.categorie.before})
              </span>
            )}
            {((recipe.keukens && recipe.keukens.length > 0) ||
              primaryInlineDiff?.changedMeta.keukens) && (
              <>
                <span aria-hidden="true"> · </span>
                <span>
                  {recipe.keukens && recipe.keukens.length > 0
                    ? recipe.keukens.join(' / ')
                    : 'Geen wereldkeuken'}
                </span>
                {primaryInlineDiff?.changedMeta.keukens && (
                  <span className="recipe-meta-changed">
                    {' '}
                    (was:{' '}
                    {primaryInlineDiff.changedMeta.keukens.before.length > 0
                      ? primaryInlineDiff.changedMeta.keukens.before.join(' / ')
                      : 'geen'}
                    )
                  </span>
                )}
              </>
            )}
            <span aria-hidden="true"> · </span>
            <span className="meta-nowrap">{meal.effort}</span>
            <span aria-hidden="true"> · </span>
            <span className="meta-nowrap">{compactTime}</span>
            <span aria-hidden="true"> · </span>
            <span
              className={`meta-nowrap${
                remainingToBuyCount === 0 ? ' editorial-in-stock-text' : ''
              }`}
            >
              {metaCostText}
            </span>
            {isCustom && (
              <span className="editorial-recipe-custom"> · Eigen recept</span>
            )}
          </p>

          <h1 className="recipe-detail-title">{meal.titel}</h1>

          <div className="recipe-control-bar">
            <div className="recipe-control-left">
              <div
                className="inline-stepper"
                role="group"
                aria-label="Aantal personen schalen"
              >
                <button
                  type="button"
                  className="inline-stepper-btn"
                  onClick={() => updatePersonen(-1)}
                  disabled={state.personen <= MIN_PERSONEN}
                  aria-label="Minder personen"
                >
                  <Minus size={16} aria-hidden="true" />
                </button>

                <output
                  className="inline-stepper-value"
                  data-testid="personen-count"
                  aria-live="polite"
                >
                  {state.personen} pers.
                </output>

                <button
                  type="button"
                  className="inline-stepper-btn"
                  onClick={() => updatePersonen(1)}
                  disabled={state.personen >= MAX_PERSONEN}
                  aria-label="Meer personen"
                >
                  <Plus size={16} aria-hidden="true" />
                </button>
              </div>

              {isScaled && (
                <button
                  type="button"
                  className="inline-reset-link"
                  onClick={() =>
                    setState((prev) => ({
                      ...prev,
                      personen: recipe.basisPersonen,
                    }))
                  }
                >
                  Basis ({recipe.basisPersonen})
                </button>
              )}
            </div>

            <div className="recipe-control-right">
              <button
                type="button"
                className={`recipe-list-cta${
                  isExactOnShoppingList ? ' recipe-list-cta--active' : ''
                }`}
                aria-pressed={isExactOnShoppingList}
                onClick={handleToggleOnShoppingList}
              >
                {isExactOnShoppingList ? (
                  <Check size={16} strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Plus size={16} strokeWidth={2} aria-hidden="true" />
                )}
                <span className="recipe-list-cta-mobile">
                  {isExactOnShoppingList
                    ? 'Op lijst'
                    : isOnListDifferentConfig
                    ? 'Bijwerken'
                    : 'Op lijst'}
                </span>
                <span className="recipe-list-cta-desktop">
                  {isExactOnShoppingList
                    ? 'Staat op lijst'
                    : isOnListDifferentConfig
                    ? 'Bijwerken op lijst'
                    : 'Op boodschappenlijst'}
                </span>
              </button>

              {existingShoppingEntry && (
                <Link
                  to="/boodschappen"
                  className="btn btn-outline btn-compact recipe-list-open-link"
                  aria-label="Bekijk boodschappenlijst"
                >
                  <span>Lijst</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>

          {/* Varianten: rustige onderstreepte tekst-tabs zonder pills of scrollbalk */}
          {variantResolution.hasVariants && (
            <div
              className="recipe-inline-variants"
              role="group"
              aria-label={variantResolution.sectionLabel}
            >
              <div className="underline-tabs recipe-variant-tabs">
                {variantResolution.variants.map((variant) => {
                  const isSelected = variantResolution.active.id === variant.id;
                  return (
                    <button
                      key={variant.id}
                      type="button"
                      className={`underline-tab${
                        isSelected ? ' underline-tab--active' : ''
                      }`}
                      aria-pressed={isSelected}
                      onClick={() => selectVariantInUrl(variant.id)}
                    >
                      {variant.label}
                    </button>
                  );
                })}
              </div>
              {variantResolution.active.omschrijving && (
                <p className="recipe-variant-note">
                  {variantResolution.active.omschrijving}
                </p>
              )}
            </div>
          )}

          {/* Combineren / Erbij: één platte, netjes wrappende tekstregel zonder pills of doos */}
          <div className="recipe-inline-pairing" aria-label="Gerecht samenstellen">
            {recommendedAddons.length > 0 ? (
              <>
                <span className="recipe-pairing-label">Erbij:</span>
                <div
                  className="recipe-pairing-links"
                  role="group"
                  aria-label={recipe.aanbevolenErbij?.label ?? 'Aanbevolen erbij'}
                >
                  {recommendedAddons.map((addon) => {
                    const isSelected = selectedAddonIds.includes(addon.id);
                    return (
                      <button
                        key={addon.id}
                        type="button"
                        className={`pairing-text-btn${
                          isSelected ? ' pairing-text-btn--active' : ''
                        }`}
                        aria-pressed={isSelected}
                        onClick={() => selectRecommendedAddon(addon.id)}
                      >
                        {isSelected && (
                          <Check size={14} strokeWidth={2.2} aria-hidden="true" />
                        )}
                        <span>{getShortRecipeTitle(addon.titel)}</span>
                      </button>
                    );
                  })}

                  {extraCustomAddons.map((addon) => (
                    <button
                      key={addon.id}
                      type="button"
                      className="pairing-text-btn pairing-text-btn--active"
                      aria-pressed="true"
                      onClick={() => toggleAnyAddon(addon.id)}
                    >
                      <Check size={14} strokeWidth={2.2} aria-hidden="true" />
                      <span>{getShortRecipeTitle(addon.titel)}</span>
                      <X size={13} aria-hidden="true" />
                    </button>
                  ))}

                  <button
                    ref={pickerTriggerRef}
                    type="button"
                    className="pairing-more-link"
                    onClick={() => setShowAddonPicker(true)}
                    aria-haspopup="dialog"
                  >
                    + Kies erbij
                  </button>
                </div>
              </>
            ) : reversePairings.length > 0 ? (
              <>
                <span className="recipe-pairing-label">Lekker bij:</span>
                <div className="recipe-pairing-links">
                  {(showAllReversePairings
                    ? reversePairings
                    : reversePairings.slice(0, 2)
                  ).map((host) => (
                    <Link
                      key={host.id}
                      to={`/recept/${host.id}?erbij=${recipe.id}`}
                      className="pairing-text-btn"
                    >
                      <span>{getShortRecipeTitle(host.titel)}</span>
                      <ArrowUpRight size={13} aria-hidden="true" />
                    </Link>
                  ))}
                  {reversePairings.length > 2 && (
                    <button
                      type="button"
                      className="pairing-more-link"
                      aria-expanded={showAllReversePairings}
                      onClick={() => setShowAllReversePairings((v) => !v)}
                    >
                      <span>
                        {showAllReversePairings
                          ? 'Minder tonen'
                          : `Meer (+${reversePairings.length - 2})`}
                      </span>
                    </button>
                  )}
                  {selectedAddons.map((addon) => (
                    <button
                      key={addon.id}
                      type="button"
                      className="pairing-text-btn pairing-text-btn--active"
                      aria-pressed="true"
                      onClick={() => toggleAnyAddon(addon.id)}
                    >
                      <Check size={14} strokeWidth={2.2} aria-hidden="true" />
                      <span>{getShortRecipeTitle(addon.titel)}</span>
                      <X size={13} aria-hidden="true" />
                    </button>
                  ))}
                  <button
                    ref={pickerTriggerRef}
                    type="button"
                    className="pairing-more-link"
                    onClick={() => setShowAddonPicker(true)}
                    aria-haspopup="dialog"
                  >
                    + Kies erbij
                  </button>
                </div>
              </>
            ) : (
              <>
                <span className="recipe-pairing-label">Erbij:</span>
                <div className="recipe-pairing-links">
                  {selectedAddons.map((addon) => (
                    <button
                      key={addon.id}
                      type="button"
                      className="pairing-text-btn pairing-text-btn--active"
                      aria-pressed="true"
                      onClick={() => toggleAnyAddon(addon.id)}
                    >
                      <Check size={14} strokeWidth={2.2} aria-hidden="true" />
                      <span>{getShortRecipeTitle(addon.titel)}</span>
                      <X size={13} aria-hidden="true" />
                    </button>
                  ))}
                  <button
                    ref={pickerTriggerRef}
                    type="button"
                    className="pairing-more-link"
                    onClick={() => setShowAddonPicker(true)}
                    aria-haspopup="dialog"
                  >
                    + Kies erbij
                  </button>
                </div>
              </>
            )}
          </div>

          {feedback && (
            <div className="status-banner" role="status" aria-live="polite">
              {feedback}
            </div>
          )}
        </header>

        {/* 2-traps aanpassings- & eigen-recept statusstrip */}
        {(isCustom ||
          confirmDeleteCustom ||
          primaryInlineDiff?.hasUnpublishedBodyChanges ||
          primaryInlineDiff?.isPublishedPendingBuild ||
          overrideStatusMessage) && (
          <section
            className={`recipe-draft-strip${
              isCustomPendingBuild || primaryInlineDiff?.isPublishedPendingBuild
                ? ' recipe-draft-strip--published'
                : ''
            }`}
            aria-label={
              isCustom ? 'Status eigen recept' : 'Status receptaanpassingen'
            }
          >
            {overrideStatusMessage && (
              <div
                className="status-banner shopping-status-banner recipe-override-status"
                role="status"
                aria-live="polite"
              >
                <span>{overrideStatusMessage}</span>
                <div className="recipe-override-status-actions">
                  {canUndoRecipeOverride && (
                    <button
                      type="button"
                      className="btn btn-outline btn-compact shopping-undo-btn"
                      onClick={() => {
                        undoLastRecipeOverrideAction();
                        setOverrideStatusMessage('Aanpassing ongedaan gemaakt.');
                      }}
                    >
                      <Undo2 size={15} aria-hidden="true" />
                      <span>Ongedaan maken</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="icon-action-btn recipe-override-dismiss-btn"
                    onClick={() => setOverrideStatusMessage(null)}
                    aria-label="Sluit melding"
                  >
                    <X size={17} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {isCustom && confirmDeleteCustom ? (
              <div className="recipe-draft-confirm">
                <p>
                  Weet je zeker dat je <strong>{recipe.titel}</strong> wilt
                  verwijderen? Het recept verdwijnt uit je receptenboek
                  {syncConfig ? ' en uit je Gist-sync' : ''}.
                </p>
                <div className="recipe-draft-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => {
                      deleteCustomRecipe(recipe.id);
                      navigate('/', { replace: true });
                    }}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                    <span>Ja, verwijderen</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setConfirmDeleteCustom(false)}
                  >
                    Annuleren
                  </button>
                </div>
              </div>
            ) : isCustom ? (
              isCustomPendingBuild ? (
                <div className="recipe-draft-main">
                  <div className="recipe-draft-copy">
                    <strong className="recipe-draft-title">
                      <Check size={16} aria-hidden="true" />
                      <span>Definitief opgeslagen in je receptenboek</span>
                    </strong>
                    <p className="recipe-draft-text">
                      Dit recept staat al op GitHub. Zodra GitHub Pages (~1
                      minuut) is bijgewerkt, wordt het automatisch een vast
                      standaardrecept.
                    </p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="recipe-draft-main">
                    <div className="recipe-draft-copy">
                      <strong className="recipe-draft-title">
                        <Sparkles size={16} aria-hidden="true" />
                        <span>
                          Eigen recept — opgeslagen in je receptenboek
                          {syncConfig ? ' (Gist)' : ' (lokaal)'}
                        </span>
                      </strong>
                      <p className="recipe-draft-text">
                        Pas aan via <em>Kookhulp</em> of{' '}
                        <em>⋯ → Categorie &amp; wereldkeuken</em>. Bevalt hij?
                        Sla hem definitief op in de GitHub-repo of kopieer de
                        JSON.
                      </p>
                    </div>

                    {!confirmPublish && (
                      <div className="recipe-draft-actions">
                        {canPublishToGitHub ? (
                          <button
                            type="button"
                            className="btn btn-outline btn-outline--active"
                            onClick={() => {
                              setConfirmPublish(true);
                              setPublishError(null);
                            }}
                          >
                            <GitCommitHorizontal size={16} aria-hidden="true" />
                            <span>Definitief opslaan in receptenboek</span>
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              className="btn btn-outline btn-compact"
                              onClick={() =>
                                openPantryDrawer({ initialView: 'ai' })
                              }
                            >
                              <GitCommitHorizontal size={15} aria-hidden="true" />
                              <span>Definitief opslaan instellen</span>
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-compact"
                              onClick={() => void handleCopyRecipeJson()}
                            >
                              {copiedJsonJustNow ? (
                                <Check size={15} aria-hidden="true" />
                              ) : (
                                <Copy size={15} aria-hidden="true" />
                              )}
                              <span>
                                {copiedJsonJustNow
                                  ? 'JSON gekopieerd!'
                                  : 'Kopieer recept-JSON'}
                              </span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          className="btn btn-outline btn-outline--danger btn-compact"
                          onClick={() => setConfirmDeleteCustom(true)}
                        >
                          <Trash2 size={15} aria-hidden="true" />
                          <span>Verwijder</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {confirmPublish && (
                    <div className="recipe-draft-confirm">
                      <p>
                        Weet je het zeker? Dit voegt{' '}
                        <code>data/recepten/{recipe.id}.json</code> en de
                        overzichtsregel in <code>data/recepten/index.json</code>{' '}
                        atomair toe aan GitHub.
                      </p>
                      <div className="recipe-draft-actions">
                        <button
                          type="button"
                          className="btn btn-primary"
                          disabled={isPublishing}
                          onClick={() => void handlePublishToGitHub()}
                        >
                          <GitCommitHorizontal size={16} aria-hidden="true" />
                          <span>
                            {isPublishing
                              ? 'Definitief opslaan…'
                              : 'Ja, definitief opslaan'}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline"
                          disabled={isPublishing}
                          onClick={() => setConfirmPublish(false)}
                        >
                          Annuleren
                        </button>
                      </div>
                    </div>
                  )}

                  {publishError && (
                    <div
                      className="status-banner status-banner--error"
                      role="alert"
                    >
                      {publishError}
                    </div>
                  )}
                </>
              )
            ) : primaryInlineDiff?.isPublishedPendingBuild ? (
              <div className="recipe-draft-main">
                <div className="recipe-draft-copy">
                  <strong className="recipe-draft-title">
                    <Check size={16} aria-hidden="true" />
                    <span>Definitief opgeslagen in je receptenboek</span>
                  </strong>
                  <p className="recipe-draft-text">
                    Je ziet nu direct de nieuwe versie. Zodra GitHub Pages (~1
                    minuut) is bijgewerkt, wordt dit automatisch het vaste
                    origineel.
                  </p>
                </div>
              </div>
            ) : primaryInlineDiff?.hasUnpublishedBodyChanges ? (
              <>
                <div className="recipe-draft-main">
                  <div className="recipe-draft-copy">
                    <strong className="recipe-draft-title">
                      <History size={16} aria-hidden="true" />
                      <span>
                        Aangepast recept — nog niet het origineel (
                        {primaryInlineDiff.summaryItems.length > 0
                          ? `${primaryInlineDiff.summaryItems.length} ${
                              primaryInlineDiff.summaryItems.length === 1
                                ? 'wijziging'
                                : 'wijzigingen'
                            }`
                          : 'andere uitvoering aangepast'}
                        )
                      </span>
                    </strong>
                    <p className="recipe-draft-text">
                      Direct actief op alle gesyncte apparaten. Bevalt hij? Maak
                      hem definitief of zet het origineel terug.
                    </p>
                  </div>

                  {!confirmPublish && !confirmResetOverride && (
                    <div className="recipe-draft-actions">
                      {canPublishToGitHub ? (
                        <button
                          type="button"
                          className="btn btn-outline btn-outline--active"
                          onClick={() => {
                            setConfirmPublish(true);
                            setPublishError(null);
                          }}
                        >
                          <GitCommitHorizontal size={16} aria-hidden="true" />
                          <span>Definitief opslaan in receptenboek</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn btn-outline btn-outline--active"
                            onClick={() => openPantryDrawer({ initialView: 'ai' })}
                          >
                            <GitCommitHorizontal size={16} aria-hidden="true" />
                            <span>Definitief opslaan instellen</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-compact"
                            onClick={() => void handleCopyRecipeJson()}
                          >
                            {copiedJsonJustNow ? (
                              <Check size={15} aria-hidden="true" />
                            ) : (
                              <Copy size={15} aria-hidden="true" />
                            )}
                            <span>
                              {copiedJsonJustNow
                                ? 'JSON gekopieerd!'
                                : 'Kopieer recept-JSON'}
                            </span>
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        className="btn btn-outline btn-compact"
                        onClick={() => setConfirmResetOverride(true)}
                      >
                        <RotateCcw size={15} aria-hidden="true" />
                        <span>Herstel origineel</span>
                      </button>
                    </div>
                  )}
                </div>

                {confirmPublish && (
                  <div className="recipe-draft-confirm">
                    <p>
                      Weet je het zeker? Dit werkt{' '}
                      <code>data/recepten/{recipe.id}.json</code> op GitHub bij en
                      maakt deze versie het nieuwe origineel.
                    </p>
                    <div className="recipe-draft-actions">
                      <button
                        type="button"
                        className="btn btn-primary"
                        disabled={isPublishing}
                        onClick={() => void handlePublishToGitHub()}
                      >
                        <GitCommitHorizontal size={16} aria-hidden="true" />
                        <span>
                          {isPublishing
                            ? 'Definitief opslaan…'
                            : 'Ja, definitief opslaan'}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        disabled={isPublishing}
                        onClick={() => setConfirmPublish(false)}
                      >
                        Annuleren
                      </button>
                    </div>
                  </div>
                )}

                {confirmResetOverride && (
                  <div className="recipe-draft-confirm">
                    <p>
                      Terug naar het originele recept? Je persoonlijke kooknotities
                      blijven gewoon bewaard.
                    </p>
                    <div className="recipe-draft-actions">
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={handleResetToOriginal}
                      >
                        Ja, herstel origineel
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline"
                        onClick={() => setConfirmResetOverride(false)}
                      >
                        Annuleren
                      </button>
                    </div>
                  </div>
                )}

                {publishError && (
                  <div
                    className="status-banner status-banner--error"
                    role="alert"
                  >
                    {publishError}
                  </div>
                )}
              </>
            ) : null}
          </section>
        )}

        {/* Mobiele 2-tab schakelaar (Ingrediënten | Bereiding) — op desktop verborgen */}
        <div
          className="underline-tabs recipe-mobile-tabs"
          role="tablist"
          aria-label="Receptweergave"
        >
          <button
            type="button"
            role="tab"
            id="recipe-tab-ingredienten"
            aria-selected={mobileTab === 'ingredienten'}
            aria-controls="recipe-panel-ingredienten"
            className={`underline-tab${
              mobileTab === 'ingredienten' ? ' underline-tab--active' : ''
            }`}
            onClick={() => setMobileTab('ingredienten')}
          >
            {remainingToBuyCount === 0
              ? 'Ingrediënten (in huis)'
              : `Ingrediënten (${remainingToBuyCount} halen)`}
          </button>
          <button
            type="button"
            role="tab"
            id="recipe-tab-bereiding"
            aria-selected={mobileTab === 'bereiding'}
            aria-controls="recipe-panel-bereiding"
            className={`underline-tab${
              mobileTab === 'bereiding' ? ' underline-tab--active' : ''
            }`}
            onClick={() => setMobileTab('bereiding')}
          >
            Bereiding ({checkedStepsCount}/{allStepKeys.length})
          </button>
        </div>

        {/* Klassieke 2-koloms kookboekspread op desktop; actieve tab op mobiel */}
        <div
          className={`recipe-spread recipe-spread--tab-${mobileTab}`}
        >
          <aside
            id="recipe-panel-ingredienten"
            className="recipe-ingredients-col"
            aria-label="Boodschappen en keukengerei"
          >
            <section className="editorial-section">
              <div className="editorial-section-head editorial-section-head--stacked">
                <div className="editorial-section-head-row">
                  <h2 className="editorial-section-title">Boodschappen</h2>

                  <div className="editorial-section-actions">
                    {meal.totalPantryCount > 0 && (
                      <button
                        type="button"
                        className={`btn btn-outline btn-compact${
                          state.hidePantry ? ' btn-outline--active' : ''
                        }`}
                        aria-pressed={state.hidePantry}
                        onClick={() =>
                          setState((prev) => ({
                            ...prev,
                            hidePantry: !prev.hidePantry,
                          }))
                        }
                      >
                        {state.hidePantry ? (
                          <Eye size={15} aria-hidden="true" />
                        ) : (
                          <EyeOff size={15} aria-hidden="true" />
                        )}
                        <span>
                          {state.hidePantry ? 'Toon voorraad' : 'Verberg voorraad'}
                        </span>
                      </button>
                    )}

                    {checkedVisibleCount > 0 && (
                      <button
                        type="button"
                        className="btn btn-outline btn-compact"
                        onClick={resetGroceries}
                      >
                        <RotateCcw size={14} aria-hidden="true" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                </div>

                <p className="editorial-section-sub recipe-pantry-sub">
                  <span>
                    {remainingToBuyCount === 0
                      ? 'Alles in huis'
                      : `${remainingToBuyCount} te halen`}
                    {meal.totalPantryCount > 0
                      ? ` · ${meal.totalPantryCount} op voorraad`
                      : ''}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <button
                    type="button"
                    className="home-kitchen-toggle recipe-kitchen-toggle"
                    aria-label={`Actieve keuken: ${activeKitchen.name} — tik om te wisselen naar ${otherKitchen.name}`}
                    title={`Wissel naar keuken ${otherKitchen.name}`}
                    onClick={() => setActiveKitchenId(otherKitchen.id)}
                  >
                    <strong>{activeKitchen.name}</strong>
                    <ArrowLeftRight size={13} aria-hidden="true" />
                  </button>
                </p>
              </div>

              {recipeFinishPlan.totalCheckedCount > 0 && (
                <div className="recipe-to-pantry-strip">
                  <button
                    ref={recipeToPantryTriggerRef}
                    type="button"
                    className="btn btn-secondary recipe-to-pantry-btn"
                    aria-haspopup="dialog"
                    onClick={() => setShowRecipeToPantryDrawer(true)}
                  >
                    <PackagePlus size={16} aria-hidden="true" />
                    <span>
                      Zet {recipeFinishPlan.totalCheckedCount} op voorraad (
                      {activeKitchen.name})
                    </span>
                  </button>
                </div>
              )}

              {localCycleBanner?.area === 'recipe-to-pantry' && (
                <div
                  className="status-banner shopping-status-banner recipe-inline-cycle-banner"
                  role="status"
                  aria-live="polite"
                >
                  <span>{localCycleBanner.message}</span>
                  {canUndoLocalCycle && (
                    <button
                      ref={cycleUndoBtnRef}
                      type="button"
                      className="btn btn-secondary shopping-undo-btn"
                      onClick={handleUndoLocalCycle}
                    >
                      <Undo2 size={15} aria-hidden="true" />
                      <span>Ongedaan maken</span>
                    </button>
                  )}
                </div>
              )}

              {meal.groceryGroups.length === 0 ? (
                <p className="editorial-inline-note">
                  Alle ingrediënten voor deze combinatie staan al in je
                  voorraadkast.
                </p>
              ) : (
                meal.groceryGroups.map((group) => (
                  <div key={group.afdeling} className="grocery-group">
                    <h3 className="aisle-heading">{group.afdeling}</h3>
                    <ul className="hairline-list">
                      {group.items.map((item) => {
                        const isChecked = checkedGroceriesSet.has(item.key);
                        const groceryChange = getGroceryInlineChange(item.key);
                        const groceryDiffKey = `grocery:${item.key}`;
                        const isOriginalShown =
                          revealedOriginals.has(groceryDiffKey);

                        return (
                          <li
                            key={item.key}
                            className={`grocery-hairline-item${
                              groceryChange ? ' inline-modified-item' : ''
                            }`}
                          >
                            {groceryChange && (
                              <div className="inline-modified-bar">
                                <span className="inline-modified-label">
                                  {groceryChange.status === 'added'
                                    ? 'Toegevoegd'
                                    : 'Aangepast'}
                                </span>
                                {groceryChange.originalLine && (
                                  <button
                                    type="button"
                                    className="inline-original-toggle"
                                    aria-expanded={isOriginalShown}
                                    onClick={() =>
                                      toggleRevealOriginal(groceryDiffKey)
                                    }
                                  >
                                    {isOriginalShown
                                      ? 'Verberg origineel'
                                      : 'Toon origineel'}
                                  </button>
                                )}
                              </div>
                            )}

                            <label
                              className={`editorial-check-row${
                                isChecked ? ' editorial-check-row--checked' : ''
                              }`}
                            >
                              <input
                                type="checkbox"
                                className="check-input"
                                checked={isChecked}
                                onChange={() => toggleGrocery(item.key)}
                              />
                              <span className="check-content grocery-check-content">
                                <span className="check-text">
                                  {item.quantityText ? (
                                    <>
                                      <span className="qty-strong">
                                        {item.quantityText}
                                      </span>{' '}
                                      {item.nameText}
                                    </>
                                  ) : (
                                    item.nameText
                                  )}
                                  {item.noteText ? (
                                    <span className="ingredient-note">
                                      {' '}
                                      ({item.noteText})
                                    </span>
                                  ) : null}
                                </span>

                                {(item.sourceLabel || item.inVoorraad) && (
                                  <span className="grocery-inline-tags">
                                    {item.sourceLabel && (
                                      <span className="grocery-source-text">
                                        {item.sourceLabel}
                                      </span>
                                    )}
                                    {item.inVoorraad && (
                                      <span className="editorial-in-stock-text grocery-pantry-text">
                                        Voorraad
                                      </span>
                                    )}
                                  </span>
                                )}
                              </span>
                            </label>

                            {groceryChange?.originalLine && isOriginalShown && (
                              <p className="inline-original-box">
                                <strong>Origineel:</strong>{' '}
                                {groceryChange.originalLine}
                              </p>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))
              )}

              {allRemovedGroceries.length > 0 && (
                <details className="inline-removed-details">
                  <summary>
                    <span>
                      Verwijderd uit origineel ({allRemovedGroceries.length})
                    </span>
                    <ChevronDown
                      size={16}
                      className="details-chevron"
                      aria-hidden="true"
                    />
                  </summary>
                  <ul>
                    {allRemovedGroceries.map((rem, idx) => (
                      <li key={idx}>
                        {rem.line} ({rem.afdeling})
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </section>

            <section className="editorial-section editorial-utensils-section">
              <h2 className="editorial-section-title">Keukengerei</h2>
              <ul className="utensil-list">
                {meal.keukengerei.map((tool) => (
                  <li key={tool} className="utensil-item">
                    <span>{tool}</span>
                  </li>
                ))}
              </ul>
            </section>
          </aside>

          <div
            id="recipe-panel-bereiding"
            className="recipe-steps-col"
          >
            <section className="editorial-section">
              <div className="editorial-section-head">
                <h2 className="editorial-section-title">Mise-en-place</h2>
                <span className="editorial-section-count">
                  {checkedMiseCount} / {allMiseKeys.length}
                </span>
              </div>

              {meal.miseSections.map((section) => (
                <div key={section.recipeId} className="component-group">
                  {meal.isComposed && (
                    <div className="component-subheader">
                      <h3>{section.shortTitle}</h3>
                      {!section.isPrimary && (
                        <Link
                          to={`/recept/${section.recipeId}`}
                          className="component-open-link"
                        >
                          <span>Open los recept</span>
                          <ArrowUpRight size={14} aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  )}

                  <ul className="hairline-list">
                    {section.items.map((prep, prepIdx) => {
                      const isChecked = checkedMiseSet.has(prep.key);
                      const secDiff = inlineDiffByRecipeId.get(section.recipeId);
                      const miseChange =
                        secDiff?.changedMiseByIndex.get(prepIdx) ?? null;
                      const miseDiffKey = `mise:${section.recipeId}:${prepIdx}`;
                      const isOriginalShown =
                        revealedOriginals.has(miseDiffKey);

                      return (
                        <li
                          key={prep.key}
                          className={`mise-hairline-item${
                            miseChange ? ' inline-modified-item' : ''
                          }`}
                        >
                          {miseChange && (
                            <div className="inline-modified-bar">
                              <span className="inline-modified-label">
                                {miseChange.status === 'added'
                                  ? 'Toegevoegd'
                                  : 'Aangepast'}
                              </span>
                              {miseChange.originalText && (
                                <button
                                  type="button"
                                  className="inline-original-toggle"
                                  aria-expanded={isOriginalShown}
                                  onClick={() =>
                                    toggleRevealOriginal(miseDiffKey)
                                  }
                                >
                                  {isOriginalShown
                                    ? 'Verberg origineel'
                                    : 'Toon origineel'}
                                </button>
                              )}
                            </div>
                          )}
                          <label
                            className={`editorial-check-row${
                              isChecked ? ' editorial-check-row--checked' : ''
                            }`}
                          >
                            <input
                              type="checkbox"
                              className="check-input"
                              checked={isChecked}
                              onChange={() => toggleMise(prep.key)}
                            />
                            <span className="check-text">{prep.text}</span>
                          </label>
                          {miseChange?.originalText && isOriginalShown && (
                            <p className="inline-original-box">
                              <strong>Origineel:</strong>{' '}
                              {miseChange.originalText}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>

                  {(inlineDiffByRecipeId.get(section.recipeId)?.removedMise
                    .length ?? 0) > 0 && (
                    <details className="inline-removed-details">
                      <summary>
                        <span>
                          Verwijderd uit originele mise-en-place (
                          {
                            inlineDiffByRecipeId.get(section.recipeId)!
                              .removedMise.length
                          }
                          )
                        </span>
                        <ChevronDown
                          size={16}
                          className="details-chevron"
                          aria-hidden="true"
                        />
                      </summary>
                      <ul>
                        {inlineDiffByRecipeId
                          .get(section.recipeId)!
                          .removedMise.map((txt, i) => (
                            <li key={i}>{txt}</li>
                          ))}
                      </ul>
                    </details>
                  )}
                </div>
              ))}
            </section>

            <section className="editorial-section">
              <div className="editorial-section-head">
                <h2 className="editorial-section-title">Bereidingswijze</h2>
                <span className="editorial-section-count">
                  {checkedStepsCount} / {allStepKeys.length}
                </span>
              </div>

              {/* Gecombineerde tijdlijn vs. Apart + hybride per-component toggle + optionele eettijd */}
              <div className="prep-controls-block">
                {meal.isComposed && (
                  <div
                    className="underline-tabs prep-mode-tabs"
                    role="group"
                    aria-label="Bereidingsvolgorde"
                  >
                    <button
                      type="button"
                      className={`underline-tab${
                        prepMode === 'combined' ? ' underline-tab--active' : ''
                      }`}
                      aria-pressed={prepMode === 'combined'}
                      onClick={() => setPrepModeInUrl('combined')}
                    >
                      Gecombineerd
                    </button>
                    <button
                      type="button"
                      className={`underline-tab${
                        prepMode === 'separate' ? ' underline-tab--active' : ''
                      }`}
                      aria-pressed={prepMode === 'separate'}
                      onClick={() => setPrepModeInUrl('separate')}
                    >
                      Apart
                    </button>
                  </div>
                )}

                {meal.isComposed && prepMode === 'combined' && (
                  <div
                    className="timeline-components-strip"
                    role="group"
                    aria-label="Gerechten in de gezamenlijke tijdlijn"
                  >
                    <span className="timeline-components-label">In tijdlijn:</span>
                    <div className="timeline-components-list">
                      {meal.stepSections.map((section) => {
                        const inTimeline = !section.isSeparate;
                        return (
                          <button
                            key={section.recipeId}
                            type="button"
                            className={`timeline-component-toggle${
                              inTimeline ? ' timeline-component-toggle--active' : ''
                            }`}
                            aria-pressed={inTimeline}
                            aria-label={
                              inTimeline
                                ? `${section.shortTitle}: in tijdlijn — tik om apart te bereiden`
                                : `${section.shortTitle}: apart bereiden — tik om in tijdlijn te zetten`
                            }
                            onClick={() => toggleComponentSeparate(section.recipeId)}
                          >
                            {inTimeline && (
                              <Check size={14} strokeWidth={2.2} aria-hidden="true" />
                            )}
                            <span>
                              {section.shortTitle}
                              {!inTimeline ? ' · apart' : ''}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="schedule-bar">
                  <div className="schedule-bar-input-group">
                    <label htmlFor="target-serve-time" className="schedule-bar-label">
                      <span>Klaar om</span>
                    </label>
                    <input
                      id="target-serve-time"
                      type="time"
                      className="schedule-time-input"
                      value={targetServeTime}
                      onChange={(e) => handleServeTimeChange(e.target.value)}
                    />
                    {targetServeTime && (
                      <button
                        type="button"
                        className="icon-action-btn schedule-clear-btn"
                        aria-label="Eettijd wissen"
                        onClick={() => handleServeTimeChange('')}
                      >
                        <X size={16} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                  <p className="schedule-bar-summary" aria-live="polite">
                    {validServeTime && startClockTime ? (
                      <>
                        Start om <strong>{startClockTime}</strong> (klaar om{' '}
                        <strong>{validServeTime}</strong>)
                      </>
                    ) : validServeTime && activeScheduleStartMinutes === null ? (
                      'Alle gerechten staan apart — zet er één in de tijdlijn voor kloktijden'
                    ) : meal.isComposed && prepMode === 'combined' ? (
                      'Tijden tellen af naar serveren (0 min)'
                    ) : (
                      'Optioneel: vul eettijd in voor kloktijden'
                    )}
                  </p>
                </div>
              </div>

              {meal.isComposed && prepMode === 'combined' ? (
                <>
                  {meal.separateStepSections.length > 0 && (
                    <div className="timeline-section-block">
                      <div className="timeline-section-kicker">
                        {validServeTime
                          ? `Vooraf / apart (los van ${validServeTime})`
                          : 'Vooraf / apart bereiden'}
                      </div>
                      {meal.separateStepSections.map((section) => (
                        <div key={section.recipeId} className="component-group">
                          <div className="component-subheader">
                            <h3>{section.shortTitle}</h3>
                            {!section.isPrimary && (
                              <Link
                                to={`/recept/${section.recipeId}`}
                                className="component-open-link"
                              >
                                <span>Open los recept</span>
                                <ArrowUpRight size={14} aria-hidden="true" />
                              </Link>
                            )}
                          </div>

                          <ol className="editorial-steps-list">
                            {section.steps.map((step) => {
                              const isDone = checkedStepsSet.has(step.key);
                              const isActiveStep =
                                !isDone && firstUncheckedStepKey === step.key;
                              const secDiff = inlineDiffByRecipeId.get(section.recipeId);
                              const stepChange =
                                secDiff?.changedStepsByNumber.get(step.stap) ?? null;
                              const stepDiffKey = `step:${section.recipeId}:${step.stap}`;
                              const isOriginalShown =
                                revealedOriginals.has(stepDiffKey);
                              const scheduleLabel = formatStepScheduleLabel(
                                step.minutenVoorServeren,
                                null
                              );

                              return (
                                <li
                                  key={step.key}
                                  className={`editorial-step${
                                    isDone ? ' editorial-step--done' : ''
                                  }${isActiveStep ? ' editorial-step--active' : ''}${
                                    stepChange ? ' editorial-step--modified' : ''
                                  }`}
                                >
                                  {stepChange && (
                                    <div className="inline-modified-bar inline-modified-bar--step">
                                      <span className="inline-modified-label">
                                        {stepChange.status === 'added'
                                          ? 'Nieuwe stap'
                                          : 'Aangepast'}
                                      </span>
                                      {stepChange.originalStep && (
                                        <button
                                          type="button"
                                          className="inline-original-toggle"
                                          aria-expanded={isOriginalShown}
                                          onClick={() =>
                                            toggleRevealOriginal(stepDiffKey)
                                          }
                                        >
                                          {isOriginalShown
                                            ? 'Verberg origineel'
                                            : 'Toon origineel'}
                                        </button>
                                      )}
                                    </div>
                                  )}

                                  <label className="editorial-step-label">
                                    <span
                                      className="editorial-step-aside"
                                      aria-hidden="true"
                                    >
                                      <span className="editorial-step-num">
                                        {formatStepNumeral(step.stap)}
                                      </span>
                                      {scheduleLabel && (
                                        <span className="editorial-step-time">
                                          {scheduleLabel}
                                        </span>
                                      )}
                                    </span>

                                    <span className="editorial-step-body">
                                      <span className="editorial-step-title">
                                        {step.titel}
                                      </span>
                                      <span className="editorial-step-text">
                                        {step.tekst}
                                      </span>
                                    </span>

                                    <input
                                      type="checkbox"
                                      className="check-input editorial-step-check"
                                      checked={isDone}
                                      onChange={() => toggleStep(step.key)}
                                      aria-label={`${section.shortTitle} — Stap ${step.stap}${
                                        scheduleLabel ? ` (${scheduleLabel})` : ''
                                      }: ${step.titel}`}
                                    />
                                  </label>

                                  {stepChange?.originalStep && isOriginalShown && (
                                    <div className="inline-original-box inline-original-box--step">
                                      <strong>
                                        Originele stap {stepChange.originalStep.stap}:{' '}
                                        {stepChange.originalStep.titel}
                                      </strong>
                                      <p>{stepChange.originalStep.tekst}</p>
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ol>
                        </div>
                      ))}
                    </div>
                  )}

                  {meal.combinedTimeline.length > 0 && (
                    <div className="timeline-section-block">
                      {meal.separateStepSections.length > 0 && (
                        <div className="timeline-section-kicker">
                          Gecombineerde tijdlijn
                        </div>
                      )}
                      <ol className="editorial-steps-list">
                        {meal.combinedTimeline.map((step, timelineIdx) => {
                          const isDone = checkedStepsSet.has(step.key);
                          const isActiveStep =
                            !isDone && firstUncheckedStepKey === step.key;
                          const secDiff = inlineDiffByRecipeId.get(step.recipeId);
                          const stepChange =
                            secDiff?.changedStepsByNumber.get(step.stap) ?? null;
                          const stepDiffKey = `step:${step.recipeId}:${step.stap}`;
                          const isOriginalShown =
                            revealedOriginals.has(stepDiffKey);
                          const scheduleLabel = formatStepScheduleLabel(
                            step.minutenVoorServeren,
                            validServeTime
                          );

                          return (
                            <li
                              key={step.key}
                              className={`editorial-step${
                                isDone ? ' editorial-step--done' : ''
                              }${isActiveStep ? ' editorial-step--active' : ''}${
                                stepChange ? ' editorial-step--modified' : ''
                              }`}
                            >
                              {stepChange && (
                                <div className="inline-modified-bar inline-modified-bar--step">
                                  <span className="inline-modified-label">
                                    {stepChange.status === 'added'
                                      ? 'Nieuwe stap'
                                      : 'Aangepast'}
                                  </span>
                                  {stepChange.originalStep && (
                                    <button
                                      type="button"
                                      className="inline-original-toggle"
                                      aria-expanded={isOriginalShown}
                                      onClick={() =>
                                        toggleRevealOriginal(stepDiffKey)
                                      }
                                    >
                                      {isOriginalShown
                                        ? 'Verberg origineel'
                                        : 'Toon origineel'}
                                    </button>
                                  )}
                                </div>
                              )}

                              <label className="editorial-step-label">
                                <span
                                  className="editorial-step-aside"
                                  aria-hidden="true"
                                >
                                  <span className="editorial-step-num">
                                    {formatStepNumeral(timelineIdx + 1)}
                                  </span>
                                  {scheduleLabel && (
                                    <span className="editorial-step-time">
                                      {scheduleLabel}
                                    </span>
                                  )}
                                </span>

                                <span className="editorial-step-body">
                                  <span
                                    className={`editorial-step-source${
                                      step.isPrimary
                                        ? ' editorial-step-source--primary'
                                        : ''
                                    }`}
                                  >
                                    {step.shortTitle} · Stap {step.stap}
                                  </span>
                                  <span className="editorial-step-title">
                                    {step.titel}
                                  </span>
                                  <span className="editorial-step-text">
                                    {step.tekst}
                                  </span>
                                </span>

                                <input
                                  type="checkbox"
                                  className="check-input editorial-step-check"
                                  checked={isDone}
                                  onChange={() => toggleStep(step.key)}
                                  aria-label={`${step.shortTitle} — Stap ${step.stap}${
                                    scheduleLabel ? ` (${scheduleLabel})` : ''
                                  }: ${step.titel}`}
                                />
                              </label>

                              {stepChange?.originalStep && isOriginalShown && (
                                <div className="inline-original-box inline-original-box--step">
                                  <strong>
                                    Originele stap {stepChange.originalStep.stap}:{' '}
                                    {stepChange.originalStep.titel}
                                  </strong>
                                  <p>{stepChange.originalStep.tekst}</p>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  )}

                  {meal.stepSections.map((section) => {
                    const removed =
                      inlineDiffByRecipeId.get(section.recipeId)?.removedSteps ?? [];
                    if (removed.length === 0) return null;
                    return (
                      <details
                        key={`removed-${section.recipeId}`}
                        className="inline-removed-details"
                      >
                        <summary>
                          <span>
                            Verwijderde originele stappen — {section.shortTitle} (
                            {removed.length})
                          </span>
                          <ChevronDown
                            size={16}
                            className="details-chevron"
                            aria-hidden="true"
                          />
                        </summary>
                        <ul>
                          {removed.map((rs) => (
                            <li key={rs.stap}>
                              <strong>
                                Stap {rs.stap} — {rs.titel}:
                              </strong>{' '}
                              {rs.tekst}
                            </li>
                          ))}
                        </ul>
                      </details>
                    );
                  })}
                </>
              ) : (
                meal.stepSections.map((section) => (
                  <div key={section.recipeId} className="component-group">
                    {meal.isComposed && (
                      <div className="component-subheader">
                        <h3>{section.shortTitle}</h3>
                        {!section.isPrimary && (
                          <Link
                            to={`/recept/${section.recipeId}`}
                            className="component-open-link"
                          >
                            <span>Open los recept</span>
                            <ArrowUpRight size={14} aria-hidden="true" />
                          </Link>
                        )}
                      </div>
                    )}

                    <ol className="editorial-steps-list">
                      {section.steps.map((step) => {
                        const isDone = checkedStepsSet.has(step.key);
                        const isActiveStep =
                          !isDone && firstUncheckedStepKey === step.key;
                        const secDiff = inlineDiffByRecipeId.get(section.recipeId);
                        const stepChange =
                          secDiff?.changedStepsByNumber.get(step.stap) ?? null;
                        const stepDiffKey = `step:${section.recipeId}:${step.stap}`;
                        const isOriginalShown =
                          revealedOriginals.has(stepDiffKey);
                        const scheduleLabel = formatStepScheduleLabel(
                          step.minutenVoorServeren,
                          validServeTime
                        );

                        return (
                          <li
                            key={step.key}
                            className={`editorial-step${
                              isDone ? ' editorial-step--done' : ''
                            }${isActiveStep ? ' editorial-step--active' : ''}${
                              stepChange ? ' editorial-step--modified' : ''
                            }`}
                          >
                            {stepChange && (
                              <div className="inline-modified-bar inline-modified-bar--step">
                                <span className="inline-modified-label">
                                  {stepChange.status === 'added'
                                    ? 'Nieuwe stap'
                                    : 'Aangepast'}
                                </span>
                                {stepChange.originalStep && (
                                  <button
                                    type="button"
                                    className="inline-original-toggle"
                                    aria-expanded={isOriginalShown}
                                    onClick={() =>
                                      toggleRevealOriginal(stepDiffKey)
                                    }
                                  >
                                    {isOriginalShown
                                      ? 'Verberg origineel'
                                      : 'Toon origineel'}
                                  </button>
                                )}
                              </div>
                            )}

                            <label className="editorial-step-label">
                              <span
                                className="editorial-step-aside"
                                aria-hidden="true"
                              >
                                <span className="editorial-step-num">
                                  {formatStepNumeral(step.stap)}
                                </span>
                                {scheduleLabel && (
                                  <span className="editorial-step-time">
                                    {scheduleLabel}
                                  </span>
                                )}
                              </span>

                              <span className="editorial-step-body">
                                <span className="editorial-step-title">
                                  {step.titel}
                                </span>
                                <span className="editorial-step-text">
                                  {step.tekst}
                                </span>
                              </span>

                              <input
                                type="checkbox"
                                className="check-input editorial-step-check"
                                checked={isDone}
                                onChange={() => toggleStep(step.key)}
                                aria-label={`${
                                  meal.isComposed ? `${section.shortTitle} — ` : ''
                                }Stap ${step.stap}${
                                  scheduleLabel ? ` (${scheduleLabel})` : ''
                                }: ${step.titel}`}
                              />
                            </label>

                            {stepChange?.originalStep && isOriginalShown && (
                              <div className="inline-original-box inline-original-box--step">
                                <strong>
                                  Originele stap {stepChange.originalStep.stap}:{' '}
                                  {stepChange.originalStep.titel}
                                </strong>
                                <p>{stepChange.originalStep.tekst}</p>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ol>

                    {(inlineDiffByRecipeId.get(section.recipeId)?.removedSteps
                      .length ?? 0) > 0 && (
                      <details className="inline-removed-details">
                        <summary>
                          <span>
                            Verwijderde originele stappen (
                            {
                              inlineDiffByRecipeId.get(section.recipeId)!
                                .removedSteps.length
                            }
                            )
                          </span>
                          <ChevronDown
                            size={16}
                            className="details-chevron"
                            aria-hidden="true"
                          />
                        </summary>
                        <ul>
                          {inlineDiffByRecipeId
                            .get(section.recipeId)!
                            .removedSteps.map((rs) => (
                              <li key={rs.stap}>
                                <strong>
                                  Stap {rs.stap} — {rs.titel}:
                                </strong>{' '}
                                {rs.tekst}
                              </li>
                            ))}
                        </ul>
                      </details>
                    )}
                  </div>
                ))
              )}

              {/* Persoonlijke kooknotities (compact haarlijn-blok) */}
              {(primaryNotes.length > 0 || showNoteForm) && (
                <div className="cooking-notes-editorial">
                  <div className="cooking-notes-head">
                    <span className="aisle-heading">
                      Kooknotities
                      {primaryNotes.length > 0
                        ? ` (${primaryNotes.length})`
                        : ''}
                    </span>
                    {!showNoteForm && (
                      <button
                        type="button"
                        className="btn btn-outline btn-compact"
                        onClick={() => setShowNoteForm(true)}
                      >
                        <Plus size={14} aria-hidden="true" />
                        <span>Notitie</span>
                      </button>
                    )}
                  </div>

                  {primaryNotes.length > 0 && (
                    <ul className="hairline-list">
                      {primaryNotes.map((note) => (
                        <li key={note.id} className="cooking-note-hairline-row">
                          <span className="cooking-note-text">{note.text}</span>
                          <button
                            type="button"
                            className="icon-action-btn cooking-note-del"
                            onClick={() =>
                              removeRecipeCookingNote(recipe.id, note.id)
                            }
                            aria-label={`Verwijder kooknotitie: ${note.text}`}
                          >
                            <Trash2 size={15} aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  {showNoteForm && (
                    <form
                      className="cooking-note-form"
                      onSubmit={handleAddManualNote}
                    >
                      <label htmlFor="manual-cooking-note" className="sr-only">
                        Persoonlijke kooknotitie voor dit recept
                      </label>
                      <input
                        id="manual-cooking-note"
                        type="text"
                        className="editorial-text-input"
                        maxLength={MAX_COOKING_NOTE_LENGTH}
                        placeholder="Bijv. Oven op 190 °C, 5 min langer voor krokante korst"
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                      />
                      <div className="cooking-note-form-actions">
                        <button
                          type="submit"
                          className="btn btn-primary"
                          disabled={noteDraft.trim().length === 0}
                        >
                          Opslaan
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-compact"
                          onClick={() => {
                            setShowNoteForm(false);
                            setNoteDraft('');
                          }}
                        >
                          Annuleren
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* Rustige afrondingsregel onderaan het recept (zoals Stitch Screens 2 & 5) */}
              <div className="post-cook-editorial">
                <button
                  ref={cookedTriggerRef}
                  type="button"
                  className={`post-cook-editorial-row${
                    allStepsDone ? ' post-cook-editorial-row--ready' : ''
                  }`}
                  aria-haspopup="dialog"
                  onClick={() => setShowCookedDrawer(true)}
                >
                  <span>
                    {allStepsDone
                      ? `Alle stappen klaar — werk voorraad (${activeKitchen.name}) bij`
                      : `Gekookt? Werk voorraad (${activeKitchen.name}) bij`}
                  </span>
                  <ArrowRight size={17} strokeWidth={1.8} aria-hidden="true" />
                </button>

                <div className="post-cook-secondary-links">
                  <button
                    ref={postCookRefineRef}
                    type="button"
                    className="btn btn-outline btn-compact"
                    aria-haspopup="dialog"
                    onClick={() => {
                      activeAssistantTriggerRef.current = postCookRefineRef;
                      setAssistantInitialPrompt(
                        'Ik heb dit recept net gemaakt en wil iets aanpassen voor de volgende keer: '
                      );
                      setShowAssistantDrawer(true);
                    }}
                  >
                    <Sparkles size={14} aria-hidden="true" />
                    <span>Iets aanpassen voor volgende keer?</span>
                  </button>

                  {!showNoteForm && primaryNotes.length === 0 && (
                    <button
                      type="button"
                      className="btn btn-outline btn-compact"
                      onClick={() => setShowNoteForm(true)}
                    >
                      <Plus size={14} aria-hidden="true" />
                      <span>Kooknotitie toevoegen</span>
                    </button>
                  )}

                  {totalProgressChecks > 0 && (
                    <button
                      type="button"
                      className="btn btn-outline btn-compact"
                      onClick={resetAllChecks}
                    >
                      <RotateCcw size={14} aria-hidden="true" />
                      <span>Reset vinkjes ({totalProgressChecks})</span>
                    </button>
                  )}
                </div>
              </div>

              {localCycleBanner?.area === 'post-cook' && (
                <div
                  className="status-banner shopping-status-banner recipe-inline-cycle-banner"
                  role="status"
                  aria-live="polite"
                >
                  <span>{localCycleBanner.message}</span>
                  {canUndoLocalCycle && (
                    <button
                      ref={cycleUndoBtnRef}
                      type="button"
                      className="btn btn-secondary shopping-undo-btn"
                      onClick={handleUndoLocalCycle}
                    >
                      <Undo2 size={15} aria-hidden="true" />
                      <span>Ongedaan maken</span>
                    </button>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>

        {/* Ingetogen "cut paper" Kookhulp-knop rechtsonder (geen schreeuwende rode pill) */}
        <button
          ref={assistantFabRef}
          type="button"
          className="cook-assistant-fab"
          aria-haspopup="dialog"
          aria-label={`Kookhulp — open kookassistent (${cookingContext.phaseLabel})`}
          title={`Kookhulp (${cookingContext.phaseLabel})`}
          onClick={() => {
            activeAssistantTriggerRef.current = assistantFabRef;
            setShowAssistantDrawer(true);
          }}
        >
          <Sparkles
            size={17}
            className="cook-assistant-fab-icon"
            aria-hidden="true"
          />
          <span className="cook-assistant-fab-label">Kookhulp</span>
        </button>
      </div>

      {/* Verborgen op scherm; exact de 1-pagina A4-printkaart onder @media print */}
      <div className="print-only-sheet" aria-hidden="true">
        <PrintCard
          meal={meal}
          personen={state.personen}
          hidePantry={state.hidePantryOnPrint}
          prepMode={prepMode}
          targetServeTime={validServeTime}
        />
      </div>

      <PrintPreviewModal
        isOpen={showPrintPreview}
        onClose={closePrintPreview}
        onPrint={triggerPrint}
        meal={meal}
        personen={state.personen}
        hidePantryOnPrint={state.hidePantryOnPrint}
        onToggleHidePantryOnPrint={() =>
          setState((prev) => ({
            ...prev,
            hidePantryOnPrint: !prev.hidePantryOnPrint,
          }))
        }
        prepMode={prepMode}
        onTogglePrepMode={meal.isComposed ? setPrepModeInUrl : undefined}
        targetServeTime={validServeTime}
        returnFocusRef={menuTriggerRef}
      />

      <RecipeCategoryDrawer
        isOpen={showCategoryDrawer}
        onClose={() => setShowCategoryDrawer(false)}
        recipeTitle={recipe.titel}
        currentCategory={recipe.categorie}
        originalCategory={originalRecipe?.categorie ?? recipe.categorie}
        currentKeukens={recipe.keukens ?? []}
        originalKeukens={originalRecipe?.keukens ?? []}
        onSave={(nextCategory, nextKeukens) => {
          const result = setRecipeCategoryOverride(
            recipe.id,
            nextCategory,
            nextKeukens
          );
          if (result) {
            setOverrideStatusMessage(result.summary);
            setConfirmPublish(false);
            setConfirmResetOverride(false);
          }
        }}
        returnFocusRef={menuTriggerRef}
      />

      <AddOnPickerDrawer
        isOpen={showAddonPicker}
        onClose={closeAddonPicker}
        primaryRecipe={recipe}
        selectedAddonIds={selectedAddonIds}
        onToggleAddon={toggleAnyAddon}
        returnFocusRef={pickerTriggerRef}
      />

      <CookedPantryDrawer
        isOpen={showCookedDrawer}
        onClose={closeCookedDrawer}
        title={meal.titel}
        personen={state.personen}
        checklist={postCookChecklist}
        isOnShoppingList={Boolean(existingShoppingEntry)}
        hasRecipeChecks={totalProgressChecks > 0}
        onConfirm={handleConfirmCooked}
        returnFocusRef={cookedTriggerRef}
      />

      <FinishShoppingDrawer
        isOpen={showRecipeToPantryDrawer}
        onClose={closeRecipeToPantryDrawer}
        plan={recipeFinishPlan}
        mode="recipe"
        onConfirm={handleConfirmRecipeToPantry}
        returnFocusRef={recipeToPantryTriggerRef}
      />

      <CookingAssistantDrawer
        isOpen={showAssistantDrawer}
        onClose={closeAssistantDrawer}
        context={cookingContext}
        activeRecipe={recipe}
        onOpenAiSettings={() =>
          openPantryDrawer({
            initialView: 'ai',
            returnFocusRef: activeAssistantTriggerRef.current,
          })
        }
        onOpenPrintPreview={() => setShowPrintPreview(true)}
        onProposalApplied={(summary) => {
          const formatted =
            /^(toegepast|recept|persoonlijke|origineel|definitief)/i.test(
              summary.trim()
            )
              ? summary
              : `Toegepast: ${summary}`;
          setOverrideStatusMessage(formatted);
          setConfirmPublish(false);
          setConfirmResetOverride(false);
        }}
        initialPrompt={assistantInitialPrompt}
        onConsumeInitialPrompt={consumeAssistantInitialPrompt}
        returnFocusRef={activeAssistantTriggerRef.current}
      />
    </>
  );
}
