import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Clock,
  Copy,
  Eye,
  EyeOff,
  FileText,
  GitCommitHorizontal,
  History,
  Layers,
  Minus,
  PackagePlus,
  Pin,
  Plus,
  Printer,
  RotateCcw,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Sun,
  Trash2,
  Undo2,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import { AddOnPickerDrawer } from '../components/AddOnPickerDrawer';
import {
  CookedPantryConfirmSelection,
  CookedPantryDrawer,
} from '../components/CookedPantryDrawer';
import { CookingAssistantDrawer } from '../components/CookingAssistantDrawer';
import { EffortBadge } from '../components/EffortBadge';
import {
  FinishShoppingConfirmSelection,
  FinishShoppingDrawer,
} from '../components/FinishShoppingDrawer';
import { PrintCard } from '../components/PrintCard';
import { PrintPreviewModal } from '../components/PrintPreviewModal';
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
  getShortRecipeTitle,
  makeGroceryBucketKey,
  MAX_ADDONS,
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

export function RecipeDetailPage() {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const fromSearch = (location.state as LocationState | null)?.fromSearch ?? '';

  const {
    getBaseRecipeById,
    getEffectiveRecipeById,
    getRecipeOverrideEntry,
    addRecipeCookingNote,
    removeRecipeCookingNote,
    resetRecipeBodyOverride,
    publishRecipeOverrideToGitHub,
    lastRecipeOverrideUndo,
    undoLastRecipeOverrideAction,
    canPublishToGitHub,
    catalog,
    activePantryIds,
    isRecipePinned,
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

  const recipe = id ? getEffectiveRecipeById(id) : undefined;
  const originalRecipe = id ? getBaseRecipeById(id) : undefined;

  const [state, setState] = useState<RecipeLocalState>(() =>
    recipe
      ? loadRecipeState(recipe.id, recipe.basisPersonen)
      : getDefaultRecipeState(4)
  );
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedJustNow, setCopiedJustNow] = useState(false);
  const [showPrintPreview, setShowPrintPreview] = useState(false);
  const [showAddonPicker, setShowAddonPicker] = useState(false);
  const [showCookedDrawer, setShowCookedDrawer] = useState(false);
  const [showRecipeToPantryDrawer, setShowRecipeToPantryDrawer] = useState(false);
  const [showAssistantDrawer, setShowAssistantDrawer] = useState(false);
  const [assistantInitialPrompt, setAssistantInitialPrompt] = useState<string | null>(
    null
  );
  const [revealedOriginals, setRevealedOriginals] = useState<Set<string>>(
    () => new Set()
  );
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [confirmResetOverride, setConfirmResetOverride] = useState(false);
  const [copiedJsonJustNow, setCopiedJsonJustNow] = useState(false);
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [overrideStatusMessage, setOverrideStatusMessage] = useState<string | null>(
    null
  );
  const [localCycleBanner, setLocalCycleBanner] = useState<{
    area: 'post-cook' | 'recipe-to-pantry';
    message: string;
    undoId: number;
    savedChecks?: Pick<
      RecipeLocalState,
      'checkedGroceries' | 'checkedMiseEnPlace' | 'checkedSteps'
    >;
  } | null>(null);

  const previewTriggerRef = useRef<HTMLButtonElement | null>(null);
  const pickerTriggerRef = useRef<HTMLButtonElement | null>(null);
  const adjustPantryTriggerRef = useRef<HTMLButtonElement | null>(null);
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
  const closeAssistantDrawer = useCallback(() => setShowAssistantDrawer(false), []);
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
    () => (recipe ? getRecommendedAddons(recipe) : []),
    [recipe]
  );

  const reversePairings = useMemo(
    () => (recipe ? getReversePairingsFor(recipe.id) : []),
    [recipe]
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

  const meal = useMemo(
    () =>
      activeRecipe
        ? composeMeal(
            activeRecipe,
            selectedAddons,
            state.personen,
            state.hidePantry,
            pantryLookup,
            activeScopeId
          )
        : null,
    [activeRecipe, selectedAddons, state.personen, state.hidePantry, pantryLookup, activeScopeId]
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
    setState(loadRecipeState(loaded.id, loaded.basisPersonen));
    setFeedback(null);
    setLocalCycleBanner(null);
    setShowCookedDrawer(false);
    setShowRecipeToPantryDrawer(false);
    setShowAssistantDrawer(false);
    setRevealedOriginals(new Set());
    setConfirmPublish(false);
    setConfirmResetOverride(false);
    setPublishError(null);
    setOverrideStatusMessage(null);
    setShowNoteForm(false);
    setNoteDraft('');
    // Bewust alleen op route-id zodat live receptaanpassingen kookvinkjes niet resetten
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

  const setAddonIdsInUrl = useCallback(
    (nextIds: string[]) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (nextIds.length === 0) {
            next.delete('erbij');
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
      <section className="empty-state">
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

  // Bij selectie='meerdere' werkt elke chip als onafhankelijke toggle (tot MAX_ADDONS);
  // bij selectie='een' (bijv. Hutspot met Gehaktballen OF Rookworst) blijft 1-tik wisselen actief.
  const selectRecommendedAddon = (addonId: string | null) => {
    const customIds = extraCustomAddons.map((a) => a.id);
    if (addonId === null) {
      setAddonIdsInUrl([]);
      return;
    }
    if (selectedAddonIds.includes(addonId)) {
      setAddonIdsInUrl(selectedAddonIds.filter((existing) => existing !== addonId));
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
    // 1-tik wisselen als er 0 of 1 aanbevolen optie actief is (met behoud van evt. extra custom bijgerecht)
    if (activeRecommendedIds.length <= 1) {
      setAddonIdsInUrl([addonId, ...customIds].slice(0, MAX_ADDONS));
    } else {
      setAddonIdsInUrl([addonId]);
    }
  };

  // Vrij toevoegen/verwijderen vanuit "+ Ander recept" drawer
  const toggleAnyAddon = (addonId: string) => {
    if (selectedAddonIds.includes(addonId)) {
      setAddonIdsInUrl(selectedAddonIds.filter((existing) => existing !== addonId));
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

  const allMiseKeys = meal.miseSections.flatMap((s) => s.items.map((i) => i.key));
  const checkedMiseCount = allMiseKeys.filter((k) => checkedMiseSet.has(k)).length;

  const allStepKeys = meal.stepSections.flatMap((s) => s.steps.map((st) => st.key));
  const checkedStepsCount = allStepKeys.filter((k) => checkedStepsSet.has(k)).length;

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

  const handleCopyGroceries = async () => {
    const listText = buildComposedClipboardList(
      meal,
      state.personen,
      checkedGroceriesSet
    );

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(listText);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = listText;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedJustNow(true);
      setFeedback(
        `Boodschappenlijst voor ${meal.titel} (${state.personen} ${
          state.personen === 1 ? 'persoon' : 'personen'
        }) gekopieerd.`
      );
      window.setTimeout(() => setCopiedJustNow(false), 2500);
    } catch {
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

  const primaryShortTitle = getShortRecipeTitle(recipe.titel);
  const existingShoppingEntry = getShoppingListEntry(recipe.id);
  const activeVariantParam =
    variantResolution.hasVariants && !variantResolution.active.isBasis
      ? variantResolution.active.id
      : undefined;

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
      const res = await publishRecipeOverrideToGitHub(recipe.id);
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
    try {
      await navigator.clipboard.writeText(json);
      setCopiedJsonJustNow(true);
      setOverrideStatusMessage(
        `Volledige recept-JSON voor ${recipe.titel} gekopieerd naar je klembord.`
      );
      window.setTimeout(() => setCopiedJsonJustNow(false), 2500);
    } catch {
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
      setFeedback(`${meal.titel} van je boodschappenlijst verwijderd.`);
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
        ? `Boodschappenlijst bijgewerkt naar ${meal.titel} (${state.personen} ${
            state.personen === 1 ? 'persoon' : 'personen'
          }).`
        : `${meal.titel} (${state.personen} ${
            state.personen === 1 ? 'persoon' : 'personen'
          }) op je boodschappenlijst gezet.`
    );
  };

  return (
    <>
      <div className="screen-only recipe-detail-screen">
        <div className="back-row">
          <Link to={{ pathname: '/', search: fromSearch }} className="back-link">
            <ArrowLeft size={18} aria-hidden="true" />
            <span>Alle recepten</span>
          </Link>
        </div>

        <section className="recipe-header-card">
          <div className="recipe-header-top">
            <span className="category-eyebrow">
              {recipe.categorie}
              {meal.isComposed ? ' · Samengesteld gerecht' : ''}
            </span>
            <EffortBadge effort={meal.effort} showDescription />
          </div>

          <h1 className="recipe-detail-title">{meal.titel}</h1>

          <div className="recipe-meta-bar">
            <span className="meta-item">
              <Clock size={17} aria-hidden="true" />
              <span>{meal.timeDisplay}</span>
            </span>
            <span
              className={`meta-item${
                remainingToBuyCount === 0 ? ' meta-item--free' : ''
              }`}
            >
              <ShoppingBag size={17} aria-hidden="true" />
              <span>
                {remainingToBuyCount === 0 ? (
                  '€ 0,00 — Alles in huis'
                ) : (
                  <>
                    ~{formatEuro(liveCostSummary.estimatedCost)} extra
                    {liveCostSummary.isAdjusted
                      ? ` (normaal ~${formatEuro(liveCostSummary.baseCost)})`
                      : isScaled
                      ? ` (basis ${recipe.basisPersonen} pers.)`
                      : ''}
                  </>
                )}
              </span>
            </span>
            <span className="meta-item">
              <Users size={17} aria-hidden="true" />
              <span>Basis: {recipe.basisPersonen} pers.</span>
            </span>
          </div>

          <div className="action-toolbar">
            <button
              type="button"
              className="btn btn-primary"
              onClick={triggerPrint}
            >
              <Printer size={18} aria-hidden="true" />
              <span>Print A4</span>
            </button>

            <button
              ref={previewTriggerRef}
              type="button"
              className="btn btn-secondary"
              onClick={() => setShowPrintPreview(true)}
              aria-haspopup="dialog"
            >
              <FileText size={18} aria-hidden="true" />
              <span>Voorbeeld</span>
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              aria-pressed={wakeLock.isActive}
              onClick={() => void wakeLock.toggle()}
            >
              <Sun size={18} aria-hidden="true" />
              <span>{wakeLock.isActive ? 'Blijft aan' : 'Scherm aan'}</span>
            </button>

            <button
              type="button"
              className="btn btn-secondary"
              aria-pressed={isRecipePinned(recipe.id)}
              onClick={() => togglePinRecipe(recipe.id)}
            >
              <Pin
                size={18}
                fill={isRecipePinned(recipe.id) ? 'currentColor' : 'none'}
                aria-hidden="true"
              />
              <span>{isRecipePinned(recipe.id) ? 'Vastgezet' : 'Vastzetten'}</span>
            </button>
          </div>

          {feedback && (
            <div className="status-banner" role="status" aria-live="polite">
              {feedback}
            </div>
          )}
        </section>

        {(primaryInlineDiff?.hasUnpublishedBodyChanges ||
          primaryInlineDiff?.isPublishedPendingBuild ||
          overrideStatusMessage) && (
          <section
            className={`recipe-draft-banner${
              primaryInlineDiff?.isPublishedPendingBuild
                ? ' recipe-draft-banner--published'
                : ''
            }`}
            aria-label="Status receptaanpassingen"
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
                      className="btn btn-secondary shopping-undo-btn"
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
                    className="btn btn-ghost btn-icon recipe-override-dismiss-btn"
                    onClick={() => setOverrideStatusMessage(null)}
                    aria-label="Sluit melding"
                  >
                    <X size={17} aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {primaryInlineDiff?.isPublishedPendingBuild ? (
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
                      Jij en je partner zien deze versie direct op alle gesyncte
                      apparaten. Bevalt hij? Maak hem definitief of zet het origineel
                      terug.
                    </p>
                  </div>

                  {!confirmPublish && !confirmResetOverride && (
                    <div className="recipe-draft-actions">
                      {canPublishToGitHub ? (
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={() => {
                            setConfirmPublish(true);
                            setPublishError(null);
                          }}
                        >
                          <GitCommitHorizontal size={17} aria-hidden="true" />
                          <span>Definitief opslaan in receptenboek</span>
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn btn-primary"
                            onClick={() =>
                              openPantryDrawer({ initialView: 'ai' })
                            }
                          >
                            <GitCommitHorizontal size={17} aria-hidden="true" />
                            <span>Definitief opslaan instellen</span>
                          </button>
                          <button
                            type="button"
                            className="btn btn-secondary"
                            onClick={() => void handleCopyRecipeJson()}
                          >
                            {copiedJsonJustNow ? (
                              <Check size={16} aria-hidden="true" />
                            ) : (
                              <Copy size={16} aria-hidden="true" />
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
                        className="btn btn-ghost"
                        onClick={() => setConfirmResetOverride(true)}
                      >
                        <RotateCcw size={16} aria-hidden="true" />
                        <span>Herstel origineel</span>
                      </button>
                    </div>
                  )}
                </div>

                {confirmPublish && (
                  <div className="recipe-draft-confirm">
                    <p>
                      Weet je het zeker? Dit werkt het vaste receptbestand{' '}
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
                        className="btn btn-secondary"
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
                        className="btn btn-secondary"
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

        {variantResolution.hasVariants && (
          <section className="variant-card" aria-label={variantResolution.sectionLabel}>
            <div className="variant-header">
              <div className="pairing-title-row">
                <SlidersHorizontal
                  size={17}
                  className="pairing-icon"
                  aria-hidden="true"
                />
                <h2 className="pairing-heading">
                  {variantResolution.sectionLabel}
                </h2>
              </div>
              {variantResolution.active.omschrijving && (
                <p className="variant-description">
                  {variantResolution.active.omschrijving}
                </p>
              )}
            </div>

            <div
              className="pairing-chips variant-chips"
              role="group"
              aria-label={variantResolution.sectionLabel}
            >
              {variantResolution.variants.map((variant) => {
                const isSelected = variantResolution.active.id === variant.id;
                return (
                  <button
                    key={variant.id}
                    type="button"
                    className="filter-chip filter-chip--compact"
                    aria-pressed={isSelected}
                    onClick={() => selectVariantInUrl(variant.id)}
                  >
                    {variant.label}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <section className="scaler-card" aria-label="Aantal personen schalen">
          <div className="scaler-label-group">
            <span className="scaler-title">Aantal personen</span>
            <span className="scaler-hint">
              {isScaled
                ? `Alle onderdelen geschaald naar ${state.personen} personen.`
                : 'Hoeveelheden staan op het basisrecept.'}
            </span>
          </div>

          <div className="scaler-controls">
            <button
              type="button"
              className="btn btn-secondary btn-icon"
              onClick={() => updatePersonen(-1)}
              disabled={state.personen <= MIN_PERSONEN}
              aria-label="Minder personen"
            >
              <Minus size={18} aria-hidden="true" />
            </button>

            <output
              className="scaler-value"
              data-testid="personen-count"
              aria-live="polite"
            >
              {state.personen} {state.personen === 1 ? 'persoon' : 'personen'}
            </output>

            <button
              type="button"
              className="btn btn-secondary btn-icon"
              onClick={() => updatePersonen(1)}
              disabled={state.personen >= MAX_PERSONEN}
              aria-label="Meer personen"
            >
              <Plus size={18} aria-hidden="true" />
            </button>

            {isScaled && (
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() =>
                  setState((prev) => ({
                    ...prev,
                    personen: recipe.basisPersonen,
                  }))
                }
              >
                <RotateCcw size={16} aria-hidden="true" />
                <span>Basis ({recipe.basisPersonen})</span>
              </button>
            )}
          </div>
        </section>

        {/* Gerecht samenstellen: aanbevolen koppelingen, omgekeerde koppelingen of vrije keuze */}
        <section className="pairing-card" aria-label="Gerecht samenstellen">
          {recommendedAddons.length > 0 ? (
            <>
              <div className="pairing-header">
                <div className="pairing-title-row">
                  <Layers size={17} className="pairing-icon" aria-hidden="true" />
                  <h2 className="pairing-heading">
                    {recipe.aanbevolenErbij?.label ?? 'Wat doe je erbij?'}
                  </h2>
                </div>
                <span className="pairing-hint">
                  Boodschappen, kosten en A4-printkaart passen zich direct aan.
                </span>
              </div>

              <div
                className="pairing-chips"
                role="group"
                aria-label={recipe.aanbevolenErbij?.label ?? 'Aanbevolen erbij'}
              >
                <button
                  type="button"
                  className="filter-chip filter-chip--compact"
                  aria-pressed={selectedAddonIds.length === 0}
                  onClick={() => selectRecommendedAddon(null)}
                >
                  Alleen {primaryShortTitle}
                </button>

                {recommendedAddons.map((addon) => (
                  <button
                    key={addon.id}
                    type="button"
                    className="filter-chip filter-chip--compact"
                    aria-pressed={selectedAddonIds.includes(addon.id)}
                    onClick={() => selectRecommendedAddon(addon.id)}
                  >
                    + {getShortRecipeTitle(addon.titel)}
                  </button>
                ))}

                {extraCustomAddons.map((addon) => (
                  <button
                    key={addon.id}
                    type="button"
                    className="filter-chip filter-chip--compact"
                    aria-pressed="true"
                    onClick={() => toggleAnyAddon(addon.id)}
                  >
                    <span>+ {getShortRecipeTitle(addon.titel)}</span>
                    <X size={14} aria-hidden="true" />
                  </button>
                ))}

                <button
                  ref={pickerTriggerRef}
                  type="button"
                  className="btn btn-secondary pairing-more-btn"
                  onClick={() => setShowAddonPicker(true)}
                  aria-haspopup="dialog"
                >
                  <Plus size={16} aria-hidden="true" />
                  <span>Ander recept</span>
                </button>
              </div>
            </>
          ) : reversePairings.length > 0 ? (
            <>
              <div className="pairing-header">
                <div className="pairing-title-row">
                  <Layers size={17} className="pairing-icon" aria-hidden="true" />
                  <h2 className="pairing-heading">Lekker bij</h2>
                </div>
                <span className="pairing-hint">
                  Open direct als samengestelde maaltijd met één boodschappenlijst
                  en A4-kaart.
                </span>
              </div>

              <div className="pairing-chips">
                {reversePairings.map((host) => (
                  <Link
                    key={host.id}
                    to={`/recept/${host.id}?erbij=${recipe.id}`}
                    className="btn btn-secondary pairing-link-btn"
                  >
                    <span>
                      Combineer met {getShortRecipeTitle(host.titel)}
                    </span>
                    <ArrowUpRight size={16} aria-hidden="true" />
                  </Link>
                ))}

                {selectedAddons.map((addon) => (
                  <button
                    key={addon.id}
                    type="button"
                    className="filter-chip filter-chip--compact"
                    aria-pressed="true"
                    onClick={() => toggleAnyAddon(addon.id)}
                  >
                    <span>+ {getShortRecipeTitle(addon.titel)}</span>
                    <X size={14} aria-hidden="true" />
                  </button>
                ))}

                <button
                  ref={pickerTriggerRef}
                  type="button"
                  className="btn btn-secondary pairing-more-btn"
                  onClick={() => setShowAddonPicker(true)}
                  aria-haspopup="dialog"
                >
                  <Plus size={16} aria-hidden="true" />
                  <span>Ander recept</span>
                </button>
              </div>
            </>
          ) : (
            <div className="pairing-compact-row">
              <div className="pairing-title-row">
                <Layers size={17} className="pairing-icon" aria-hidden="true" />
                <span className="pairing-compact-label">
                  {selectedAddons.length > 0
                    ? 'Samengesteld met:'
                    : 'Gerecht uitbreiden met een bijgerecht of saus?'}
                </span>
              </div>

              <div className="pairing-chips">
                {selectedAddons.map((addon) => (
                  <button
                    key={addon.id}
                    type="button"
                    className="filter-chip filter-chip--compact"
                    aria-pressed="true"
                    onClick={() => toggleAnyAddon(addon.id)}
                  >
                    <span>+ {getShortRecipeTitle(addon.titel)}</span>
                    <X size={14} aria-hidden="true" />
                  </button>
                ))}

                <button
                  ref={pickerTriggerRef}
                  type="button"
                  className="btn btn-secondary pairing-more-btn"
                  onClick={() => setShowAddonPicker(true)}
                  aria-haspopup="dialog"
                >
                  <Plus size={16} aria-hidden="true" />
                  <span>
                    {selectedAddons.length > 0
                      ? 'Ander recept'
                      : 'Recept erbij combineren'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>

        <div className="recipe-columns">
          <aside className="recipe-sidebar" aria-label="Boodschappen en keukengerei">
            <section className="section-card">
              <div className="section-header">
                <h2>Boodschappen</h2>
                <span
                  className={`progress-pill${
                    remainingToBuyCount === 0 ? ' progress-pill--done' : ''
                  }`}
                >
                  {remainingToBuyCount === 0
                    ? 'Alles in huis'
                    : `Nog ${remainingToBuyCount} te halen${
                        checkedVisibleCount > 0
                          ? ` · ${checkedVisibleCount} afgevinkt`
                          : ''
                      }`}
                </span>
              </div>

              <div className="recipe-shopping-cta-row">
                <button
                  type="button"
                  className={`btn ${
                    isExactOnShoppingList ? 'btn-secondary' : 'btn-primary'
                  } recipe-shopping-cta-btn`}
                  aria-pressed={isExactOnShoppingList}
                  onClick={handleToggleOnShoppingList}
                >
                  {isExactOnShoppingList ? (
                    <Check size={17} aria-hidden="true" />
                  ) : (
                    <ShoppingCart size={17} aria-hidden="true" />
                  )}
                  <span>
                    {isExactOnShoppingList
                      ? 'Staat op lijst'
                      : isOnListDifferentConfig
                      ? 'Bijwerken op lijst'
                      : 'Zet op boodschappenlijst'}
                  </span>
                </button>

                {existingShoppingEntry && (
                  <Link
                    to="/boodschappen"
                    className="btn btn-ghost recipe-shopping-open-link"
                  >
                    <span>Bekijk lijst</span>
                    <ArrowUpRight size={16} aria-hidden="true" />
                  </Link>
                )}
              </div>

              <div className="pantry-toggle-row">
                <button
                  type="button"
                  className="btn btn-secondary"
                  aria-pressed={state.hidePantry}
                  onClick={() =>
                    setState((prev) => ({
                      ...prev,
                      hidePantry: !prev.hidePantry,
                    }))
                  }
                >
                  {state.hidePantry ? (
                    <Eye size={17} aria-hidden="true" />
                  ) : (
                    <EyeOff size={17} aria-hidden="true" />
                  )}
                  <span>
                    {state.hidePantry
                      ? `Toon voorraad (${meal.totalPantryCount})`
                      : `Verberg voorraad (${meal.totalPantryCount})`}
                  </span>
                </button>

                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => void handleCopyGroceries()}
                >
                  {copiedJustNow ? (
                    <Check size={17} aria-hidden="true" />
                  ) : (
                    <Copy size={17} aria-hidden="true" />
                  )}
                  <span>{copiedJustNow ? 'Gekopieerd!' : 'Kopieer lijst'}</span>
                </button>

                <button
                  ref={adjustPantryTriggerRef}
                  type="button"
                  className="btn btn-ghost pantry-adjust-btn"
                  aria-haspopup="dialog"
                  onClick={() =>
                    openPantryDrawer({
                      initialFilter: 'recipe',
                      returnFocusRef: adjustPantryTriggerRef,
                    })
                  }
                >
                  <SlidersHorizontal size={16} aria-hidden="true" />
                  <span>Voorraad aanpassen</span>
                </button>

                {recipeFinishPlan.totalCheckedCount > 0 && (
                  <button
                    ref={recipeToPantryTriggerRef}
                    type="button"
                    className={`btn ${
                      liveCostSummary.toBuyCount === 0
                        ? 'btn-primary'
                        : 'btn-secondary'
                    } recipe-to-pantry-btn`}
                    aria-haspopup="dialog"
                    onClick={() => setShowRecipeToPantryDrawer(true)}
                  >
                    <PackagePlus size={16} aria-hidden="true" />
                    <span>
                      Zet {recipeFinishPlan.totalCheckedCount} op voorraad
                    </span>
                  </button>
                )}

                {checkedVisibleCount > 0 && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={resetGroceries}
                  >
                    <RotateCcw size={16} aria-hidden="true" />
                    <span>Reset lijst</span>
                  </button>
                )}
              </div>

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
                      <Undo2 size={16} aria-hidden="true" />
                      <span>Ongedaan maken</span>
                    </button>
                  )}
                </div>
              )}

              <p className="grocery-helper-note">
                Vink af wat je al hebt — of zet afgevinkte aankopen daarna direct op voorraad.
              </p>

              {meal.groceryGroups.length === 0 ? (
                <p className="scaler-hint">
                  Alle ingrediënten voor deze combinatie staan al in je
                  voorraadkast.
                </p>
              ) : (
                meal.groceryGroups.map((group) => (
                  <div key={group.afdeling} className="grocery-group">
                    <h3 className="grocery-section-heading">{group.afdeling}</h3>
                    <ul className="check-list">
                      {group.items.map((item) => {
                        const isChecked = checkedGroceriesSet.has(item.key);
                        const groceryChange = getGroceryInlineChange(item.key);
                        const groceryDiffKey = `grocery:${item.key}`;
                        const isOriginalShown =
                          revealedOriginals.has(groceryDiffKey);

                        return (
                          <li
                            key={item.key}
                            className={
                              groceryChange
                                ? 'inline-modified-item'
                                : undefined
                            }
                          >
                            {groceryChange && (
                              <div className="inline-modified-bar">
                                <span className="inline-modified-badge">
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
                                      ? 'Verberg'
                                      : 'Toon origineel'}
                                  </button>
                                )}
                              </div>
                            )}
                            <label
                              className={`check-row${
                                isChecked ? ' check-row--checked' : ''
                              }`}
                            >
                              <input
                                type="checkbox"
                                className="check-input"
                                checked={isChecked}
                                onChange={() => toggleGrocery(item.key)}
                              />
                              <span className="check-content">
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
                                <span className="row-pills">
                                  {item.sourceLabel && (
                                    <span className="source-pill">
                                      {item.sourceLabel}
                                    </span>
                                  )}
                                  {item.inVoorraad && (
                                    <span className="pantry-pill">Voorraad</span>
                                  )}
                                </span>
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
                    Verwijderd uit origineel ({allRemovedGroceries.length})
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

            <section className="section-card">
              <div className="section-header">
                <h2>Keukengerei</h2>
              </div>
              <ul className="utensil-list">
                {meal.keukengerei.map((tool) => (
                  <li key={tool} className="utensil-item">
                    <span className="utensil-bullet" aria-hidden="true" />
                    <span>{tool}</span>
                  </li>
                ))}
              </ul>
            </section>
          </aside>

          <div className="recipe-main-col">
            <section className="section-card">
              <div className="section-header">
                <h2>Mise-en-place</h2>
                <span className="progress-pill">
                  {checkedMiseCount} / {allMiseKeys.length} klaar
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
                          <ArrowUpRight size={15} aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  )}

                  <ul className="check-list">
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
                          className={
                            miseChange ? 'inline-modified-item' : undefined
                          }
                        >
                          {miseChange && (
                            <div className="inline-modified-bar">
                              <span className="inline-modified-badge">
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
                                    ? 'Verberg'
                                    : 'Toon origineel'}
                                </button>
                              )}
                            </div>
                          )}
                          <label
                            className={`check-row${
                              isChecked ? ' check-row--checked' : ''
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
                        Verwijderd uit originele mise-en-place (
                        {
                          inlineDiffByRecipeId.get(section.recipeId)!
                            .removedMise.length
                        }
                        )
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

            <section className="section-card">
              <div className="section-header">
                <h2>Bereidingswijze</h2>
                <span className="progress-pill">
                  {checkedStepsCount} / {allStepKeys.length} stappen
                </span>
              </div>

              {meal.stepSections.map((section) => (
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
                          <ArrowUpRight size={15} aria-hidden="true" />
                        </Link>
                      )}
                    </div>
                  )}

                  <ol className="steps-list">
                    {section.steps.map((step) => {
                      const isDone = checkedStepsSet.has(step.key);
                      const secDiff = inlineDiffByRecipeId.get(section.recipeId);
                      const stepChange =
                        secDiff?.changedStepsByNumber.get(step.stap) ?? null;
                      const stepDiffKey = `step:${section.recipeId}:${step.stap}`;
                      const isOriginalShown =
                        revealedOriginals.has(stepDiffKey);
                      return (
                        <li
                          key={step.key}
                          className={`step-card${
                            isDone ? ' step-card--done' : ''
                          }${stepChange ? ' step-card--modified' : ''}`}
                        >
                          {stepChange && (
                            <div className="inline-modified-bar inline-modified-bar--step">
                              <span className="inline-modified-badge">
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
                                    ? 'Verberg'
                                    : 'Toon origineel'}
                                </button>
                              )}
                            </div>
                          )}
                          <label className="step-label">
                            <input
                              type="checkbox"
                              className="check-input"
                              checked={isDone}
                              onChange={() => toggleStep(step.key)}
                              aria-label={`${
                                meal.isComposed ? `${section.shortTitle} — ` : ''
                              }Stap ${step.stap}: ${step.titel}`}
                            />
                            <span className="step-number" aria-hidden="true">
                              {step.stap}
                            </span>
                            <span className="step-body">
                              <span
                                className="step-title"
                                style={{ display: 'block' }}
                              >
                                {step.titel}
                              </span>
                              <span className="step-text">{step.tekst}</span>
                            </span>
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
                        Verwijderde originele stappen (
                        {
                          inlineDiffByRecipeId.get(section.recipeId)!
                            .removedSteps.length
                        }
                        )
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
              ))}

              <div className="cooking-notes-box">
                <div className="cooking-notes-head">
                  <span className="cooking-notes-title">
                    <StickyNote size={16} aria-hidden="true" />
                    <span>
                      Persoonlijke kooknotities
                      {primaryNotes.length > 0 ? ` (${primaryNotes.length})` : ''}
                    </span>
                  </span>
                  {!showNoteForm && (
                    <button
                      type="button"
                      className="btn btn-ghost cooking-notes-add-btn"
                      onClick={() => setShowNoteForm(true)}
                    >
                      <Plus size={15} aria-hidden="true" />
                      <span>Notitie toevoegen</span>
                    </button>
                  )}
                </div>

                {primaryNotes.length > 0 && (
                  <ul className="cooking-notes-list">
                    {primaryNotes.map((note) => (
                      <li key={note.id} className="cooking-note-row">
                        <span className="cooking-note-text">{note.text}</span>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon cooking-note-del"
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
                      className="sync-input"
                      maxLength={MAX_COOKING_NOTE_LENGTH}
                      placeholder="Bijv. Oven op 190 °C, 5 min langer voor extra krokante korst"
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
                        className="btn btn-ghost"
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

              <div
                className={`post-cook-card${
                  allStepsDone ? ' post-cook-card--ready' : ''
                }`}
              >
                <div className="post-cook-copy">
                  <strong className="post-cook-title">
                    {allStepsDone ? 'Alle stappen klaar!' : 'Klaar met koken?'}
                  </strong>
                  <p className="post-cook-text">
                    {allStepsDone
                      ? 'Tik kort aan welke ingrediënten nu op zijn — zo blijven je voorraad en receptprijzen direct kloppen.'
                      : 'Ook handig als je vanaf de A4-printkaart kookt: werk in 10 seconden bij wat nu op is.'}
                  </p>
                </div>
                <div className="post-cook-actions">
                  <button
                    ref={cookedTriggerRef}
                    type="button"
                    className={`btn ${
                      allStepsDone ? 'btn-primary' : 'btn-secondary'
                    } post-cook-btn`}
                    aria-haspopup="dialog"
                    onClick={() => setShowCookedDrawer(true)}
                  >
                    <Utensils size={17} aria-hidden="true" />
                    <span>
                      {allStepsDone
                        ? 'Gekookt! Voorraad bijwerken'
                        : 'Gekookt — voorraad bijwerken'}
                    </span>
                  </button>
                  <button
                    ref={postCookRefineRef}
                    type="button"
                    className="btn btn-ghost post-cook-refine-btn"
                    aria-haspopup="dialog"
                    onClick={() => {
                      activeAssistantTriggerRef.current = postCookRefineRef;
                      setAssistantInitialPrompt(
                        'Ik heb dit recept net gemaakt en wil iets aanpassen voor de volgende keer: '
                      );
                      setShowAssistantDrawer(true);
                    }}
                  >
                    <Sparkles size={15} aria-hidden="true" />
                    <span>Iets aanpassen voor volgende keer?</span>
                  </button>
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
                      <Undo2 size={16} aria-hidden="true" />
                      <span>Ongedaan maken</span>
                    </button>
                  )}
                </div>
              )}

              {totalProgressChecks > 0 && (
                <div className="reset-footer-row">
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={resetAllChecks}
                  >
                    <RotateCcw size={16} aria-hidden="true" />
                    <span>Reset alle vinkjes ({totalProgressChecks})</span>
                  </button>
                </div>
              )}
            </section>
          </div>
        </div>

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
          <Sparkles size={19} aria-hidden="true" />
          <span className="cook-assistant-fab-label">Kookhulp</span>
        </button>
      </div>

      {/* Verborgen op scherm; wordt exact de 1-pagina A4-printkaart onder @media print */}
      <div className="print-only-sheet" aria-hidden="true">
        <PrintCard
          meal={meal}
          personen={state.personen}
          hidePantry={state.hidePantryOnPrint}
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
        returnFocusRef={previewTriggerRef}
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
