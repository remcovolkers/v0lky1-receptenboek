import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { getAllRecipes } from '../data/recipes';
import {
  Recipe,
  RecipeCategory,
  RecipeCuisine,
  SupermarketSection,
} from '../types/recipe';
import {
  AiAssistantConfig,
  clearAiConfig,
  DEFAULT_AI_MODEL,
  loadAiConfig,
  sanitizeModelName,
  saveAiConfig,
} from '../utils/aiAssistant';
import {
  CustomRecipeEntry,
  CustomRecipesState,
  deleteCustomRecipeState,
  ensureUniqueRecipeSlug,
  isCustomRecipePublishedPendingBuild,
  loadCustomRecipesState,
  markCustomRecipePublishedState,
  mergeCustomRecipesStates,
  prunePublishedCustomRecipesState,
  restoreCustomRecipeSnapshotState,
  saveCustomRecipesState,
  upsertCustomRecipeState,
} from '../utils/customRecipes';
import {
  clearSyncConfig,
  clearSyncPairingHashFromUrl,
  createPantryGist,
  ExtraKitchensSyncPayload,
  extractGistId,
  fetchPantryGist,
  GistSyncConfig,
  GistSyncError,
  GistSyncErrorCode,
  GistSyncStatus,
  loadSyncConfig,
  mergePantryStates,
  parseSyncPairingHash,
  saveSyncConfig,
  SyncPairingPayload,
  updatePantryGist,
} from '../utils/gistSync';
import { publishRecipeToGitHub, PublishRecipeResult } from '../utils/githubPublish';
import {
  DEFAULT_KITCHEN_ID,
  getKitchenById,
  KitchenDefinition,
  KitchenId,
  KITCHENS,
  loadActiveKitchenId,
  loadKitchenPantryState,
  loadKitchenShoppingListState,
  saveActiveKitchenId,
  saveKitchenPantryState,
  saveKitchenShoppingListState,
  SECOND_KITCHEN_ID,
} from '../utils/kitchens';
import {
  applyPantryBatchUpdateState,
  buildPantryCatalogIndex,
  computeActivePantryIds,
  CustomPantryItem,
  getDefaultPantryStorageState,
  isPantryAtDefaults,
  normalizeIngredientName,
  PantryCatalogIndex,
  PantryStorageState,
  restorePantrySnapshotState,
  slugifyPantryLabel,
} from '../utils/pantry';
import {
  loadPinnedRecipesState,
  mergePinnedStates,
  normalizePinnedConfig,
  pinnedConfigsEqual,
  PinnedRecipeConfig,
  PinnedRecipesState,
  removeRecipeFromPinsState,
  savePinnedRecipesState,
  TogglePinOutcome,
  togglePinnedRecipeState,
} from '../utils/pins';
import {
  addManualCookingNoteState,
  applyAllRecipeOverrides,
  applyValidatedProposalToOverridesState,
  computeRecipeSignature,
  hasEffectiveBodyOverride,
  isEntryPublishedPendingBuild,
  keukensEqual,
  loadRecipeOverridesState,
  markRecipeOverridePublishedState,
  mergeRecipeOverridesStates,
  normalizeKeukens,
  PreviewProposalResult,
  prunePublishedOverridesState,
  RecipeOverrideEntry,
  RecipeOverridesState,
  removeCookingNoteState,
  resetRecipeBodyOverrideState,
  restoreRecipeOverrideSnapshotState,
  saveRecipeOverridesState,
  setRecipeCategoryOverrideState,
} from '../utils/recipeOverrides';
import {
  addCustomShoppingItemState,
  buildShoppingList,
  BuiltShoppingList,
  clearCheckedShoppingItemsState,
  clearEntireShoppingListState,
  completeCheckedShoppingItemsState,
  mergeShoppingListStates,
  removeCustomShoppingItemState,
  removeShoppingEntryState,
  restoreShoppingListSnapshotState,
  ShoppingListEntry,
  ShoppingListSection,
  ShoppingListStorageState,
  toggleCheckedShoppingItemState,
  toggleForceBuyShoppingItemState,
  updateShoppingEntryPersonenState,
  updateShoppingEntryVariantState,
  upsertShoppingEntryState,
  UpsertShoppingEntryInput,
} from '../utils/shoppingList';

export type PantryDrawerFilter = 'all' | 'in' | 'out' | 'recipe';
export type PantryDrawerView = 'list' | 'sync' | 'ai';

export interface ActiveRecipePantryContext {
  title: string;
  pantryIds: string[];
  chipLabel?: string;
  introHint?: string;
}

export interface OpenPantryDrawerOptions {
  initialFilter?: PantryDrawerFilter;
  initialView?: PantryDrawerView;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

export interface OpenRecipeCoachOptions {
  preferredCategory?: RecipeCategory | null;
  preferredCuisine?: RecipeCuisine | null;
  seedSearchQuery?: string | null;
  initialPrompt?: string | null;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
}

export interface SyncErrorInfo {
  code: GistSyncErrorCode;
  message: string;
  needsTokenRefresh: boolean;
}

export interface CompleteShoppingToPantryInput {
  turnOnIds: string[];
  newCustomItems: Array<{ label: string; afdeling: SupermarketSection }>;
  checkedItemKeys: string[];
  checkedCustomItemIds: string[];
  checkedForceBuyKeys: string[];
  clearAllEntries: boolean;
}

export interface CompleteShoppingToPantryResult {
  addedCount: number;
  clearedEntries: boolean;
  summary: string;
  undoId: number;
}

export interface PostCookPantryUpdateInput {
  turnOffIds: string[];
  turnOnIds?: string[];
  removeShoppingEntryId?: string;
}

export interface PostCookPantryUpdateResult {
  turnedOffCount: number;
  turnedOnCount: number;
  removedFromShopping: boolean;
  summary: string;
  undoId: number;
}

export interface RecipeToPantryResult {
  addedCount: number;
  summary: string;
  undoId: number;
}

export interface PantryCycleUndoInfo {
  id: number;
  kind: 'shopping-complete' | 'post-cook' | 'recipe-to-pantry';
  summary: string;
}

export interface RecipeOverrideUndoInfo {
  id: number;
  recipeId: string;
  summary: string;
}

export interface PantryContextValue {
  // Centrale effectieve recepten (originele + eigen Gist-recepten + lokale/Gist aanpassingen)
  baseRecipes: Recipe[];
  effectiveRecipes: Recipe[];
  customRecipesState: CustomRecipesState;
  customRecipeCount: number;
  isCustomRecipe: (recipeId: string) => boolean;
  getCustomRecipeEntry: (recipeId: string) => CustomRecipeEntry | undefined;
  isCustomRecipePendingPublish: (recipeId: string) => boolean;
  addCustomRecipe: (
    recipe: Recipe,
    options?: { source?: 'kookcoach' | 'manual' }
  ) => Recipe;
  deleteCustomRecipe: (recipeId: string) => boolean;
  getBaseRecipeById: (id: string) => Recipe | undefined;
  getEffectiveRecipeById: (id: string) => Recipe | undefined;
  recipeOverridesState: RecipeOverridesState;
  getRecipeOverrideEntry: (recipeId: string) => RecipeOverrideEntry | undefined;
  hasRecipeDraftChanges: (recipeId: string) => boolean;
  applyRecipeProposalOverride: (
    recipeId: string,
    preview: PreviewProposalResult,
    summaryLabel?: string
  ) => { undoId: number; summary: string };
  addRecipeCookingNote: (recipeId: string, text: string) => void;
  removeRecipeCookingNote: (recipeId: string, noteId: string) => void;
  setRecipeCategoryOverride: (
    recipeId: string,
    nextCategory: RecipeCategory,
    nextKeukens?: RecipeCuisine[]
  ) => { undoId: number; summary: string } | null;
  resetRecipeBodyOverride: (
    recipeId: string,
    options?: { keepNotes?: boolean }
  ) => { undoId: number; summary: string } | null;
  publishRecipeOverrideToGitHub: (
    recipeId: string,
    commitMessage?: string
  ) => Promise<PublishRecipeResult>;
  lastRecipeOverrideUndo: RecipeOverrideUndoInfo | null;
  undoLastRecipeOverrideAction: () => boolean;
  // AI-kookassistent configuratie (lokaal op apparaat, nooit in Gist)
  aiConfig: AiAssistantConfig | null;
  isAiConfigured: boolean;
  canPublishToGitHub: boolean;
  updateAiConfig: (next: AiAssistantConfig | null) => void;
  // Keukens (Remco / Melany) — elke keuken heeft eigen voorraad & eigen boodschappenlijst
  kitchens: readonly KitchenDefinition[];
  activeKitchenId: KitchenId;
  activeKitchen: KitchenDefinition;
  setActiveKitchenId: (kitchenId: KitchenId) => void;
  catalog: PantryCatalogIndex;
  storage: PantryStorageState;
  activePantryIds: Set<string>;
  activeCount: number;
  isDefault: boolean;
  togglePantryItem: (itemId: string) => void;
  addCustomPantryItem: (
    label: string,
    afdeling: SupermarketSection
  ) => { id: string; alreadyExisted: boolean } | null;
  removeCustomPantryItem: (itemId: string) => void;
  resetPantryToDefaults: () => void;
  // Vastgezette recepten (lokaal + automatisch meegesynct via GitHub Gist, incl. variant & erbij-combinatie)
  pinnedIds: string[];
  pinnedIdSet: ReadonlySet<string>;
  pinnedConfigs: Record<string, PinnedRecipeConfig>;
  isRecipePinned: (recipeId: string) => boolean;
  getPinnedConfig: (recipeId: string) => PinnedRecipeConfig | undefined;
  isExactPinConfigMatch: (
    recipeId: string,
    config?: Partial<PinnedRecipeConfig>
  ) => boolean;
  togglePinRecipe: (
    recipeId: string,
    config?: Partial<PinnedRecipeConfig>
  ) => TogglePinOutcome;
  // Meer-gerechten boodschappenlijst (lokaal + automatisch meegesynct via GitHub Gist)
  shoppingListState: ShoppingListStorageState;
  shoppingList: BuiltShoppingList;
  shoppingListEntryCount: number;
  shoppingListBadgeCount: number;
  isRecipeOnShoppingList: (recipeId: string) => boolean;
  getShoppingListEntry: (recipeId: string) => ShoppingListEntry | undefined;
  upsertShoppingEntry: (input: UpsertShoppingEntryInput) => void;
  removeShoppingEntry: (entryId: string) => void;
  toggleRecipeOnShoppingList: (
    recipe: Recipe,
    variantId?: string | null,
    addonIds?: string[]
  ) => boolean;
  updateShoppingEntryPersonen: (entryId: string, personen: number) => void;
  updateShoppingEntryVariant: (
    entryId: string,
    variantId: string | null | undefined
  ) => void;
  addPinnedRecipesToShoppingList: () => number;
  addCustomShoppingItem: (
    label: string,
    afdeling: ShoppingListSection
  ) => { itemId: string } | null;
  removeCustomShoppingItem: (itemId: string) => void;
  toggleCheckedShoppingItem: (itemKey: string, quantitySignature: string) => void;
  toggleForceBuyShoppingItem: (itemKey: string) => void;
  clearCheckedShoppingItems: () => void;
  clearEntireShoppingList: () => void;
  canUndoClearShoppingList: boolean;
  undoClearShoppingList: () => void;
  // Gesloten voorraad-kringloop (Winkelen -> Voorraad & Koken -> Voorraad) + sync-veilige Undo
  completeShoppingToPantry: (
    input: CompleteShoppingToPantryInput
  ) => CompleteShoppingToPantryResult;
  applyPostCookPantryUpdate: (
    input: PostCookPantryUpdateInput
  ) => PostCookPantryUpdateResult;
  addRecipeCheckedToPantry: (turnOnIds: string[]) => RecipeToPantryResult;
  lastPantryCycleUndo: PantryCycleUndoInfo | null;
  undoLastPantryCycleAction: () => PantryCycleUndoInfo | null;
  dismissPantryCycleUndo: () => void;
  // Drawer control + context van huidige receptpagina
  isDrawerOpen: boolean;
  drawerView: PantryDrawerView;
  setDrawerView: (view: PantryDrawerView) => void;
  drawerFilter: PantryDrawerFilter;
  setDrawerFilter: (filter: PantryDrawerFilter) => void;
  drawerReturnFocusRef: React.RefObject<HTMLButtonElement | null> | undefined;
  activeRecipeContext: ActiveRecipePantryContext | null;
  setActiveRecipeContext: (ctx: ActiveRecipePantryContext | null) => void;
  openPantryDrawer: (options?: OpenPantryDrawerOptions) => void;
  closePantryDrawer: () => void;
  // Centrale Kookcoach drawer (nieuwe gerechten bedenken & opslaan in Gist)
  isCoachOpen: boolean;
  coachOptions: OpenRecipeCoachOptions | null;
  coachReturnFocusRef: React.RefObject<HTMLButtonElement | null> | undefined;
  openRecipeCoach: (options?: OpenRecipeCoachOptions) => void;
  closeRecipeCoach: () => void;
  // GitHub Gist cloud-sync
  syncConfig: GistSyncConfig | null;
  syncStatus: GistSyncStatus;
  syncError: SyncErrorInfo | null;
  pendingPairing: SyncPairingPayload | null;
  syncNow: (options?: { forceFull?: boolean }) => Promise<boolean>;
  connectNewGist: (token: string) => Promise<void>;
  connectExistingGist: (gistIdInput: string, token: string) => Promise<void>;
  updateSyncToken: (newToken: string) => Promise<void>;
  disconnectSync: () => void;
  acceptPendingPairing: () => Promise<void>;
  dismissPendingPairing: () => void;
}

const AUTO_PUSH_DEBOUNCE_MS = 1200;
const AUTO_PULL_COOLDOWN_MS = 30_000;

const PantryContext = createContext<PantryContextValue | null>(null);

function toSyncErrorInfo(err: unknown): SyncErrorInfo {
  if (err instanceof GistSyncError) {
    return {
      code: err.code,
      message: err.message,
      needsTokenRefresh: err.needsTokenRefresh,
    };
  }
  return {
    code: 'unknown',
    message: 'Onverwachte fout tijdens synchroniseren. Probeer het zo opnieuw.',
    needsTokenRefresh: false,
  };
}

function isBrowserOnline(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean') {
    return true;
  }
  return navigator.onLine;
}

export function PantryProvider({ children }: { children: ReactNode }) {
  const bundledBaseRecipes = useMemo(() => getAllRecipes(), []);
  const bundledBaseRecipeMap = useMemo(
    () => new Map<string, Recipe>(bundledBaseRecipes.map((r) => [r.id, r])),
    [bundledBaseRecipes]
  );

  const [customRecipesState, setCustomRecipesState] =
    useState<CustomRecipesState>(() => {
      const loaded = loadCustomRecipesState();
      const pruned = prunePublishedCustomRecipesState(
        loaded,
        bundledBaseRecipes,
        new Date().toISOString()
      );
      return pruned.state;
    });

  const baseRecipes = useMemo(() => {
    const customList = Object.values(customRecipesState.byId)
      .filter((entry) => !bundledBaseRecipeMap.has(entry.recipe.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((entry) => entry.recipe);
    return [...bundledBaseRecipes, ...customList];
  }, [bundledBaseRecipes, bundledBaseRecipeMap, customRecipesState]);

  const baseRecipeMap = useMemo(
    () => new Map<string, Recipe>(baseRecipes.map((r) => [r.id, r])),
    [baseRecipes]
  );
  const validRecipeIds = useMemo(
    () => new Set(baseRecipes.map((recipe) => recipe.id)),
    [baseRecipes]
  );

  const [recipeOverridesState, setRecipeOverridesState] =
    useState<RecipeOverridesState>(() => {
      const loaded = loadRecipeOverridesState();
      const pruned = prunePublishedOverridesState(
        loaded,
        bundledBaseRecipes,
        new Date().toISOString()
      );
      return pruned.state;
    });
  const [recipeOverrideUndoRecord, setRecipeOverrideUndoRecord] = useState<{
    id: number;
    recipeId: string;
    summary: string;
    snapshot: RecipeOverridesState;
    customSnapshot?: CustomRecipesState;
  } | null>(null);
  const [aiConfig, setAiConfig] = useState<AiAssistantConfig | null>(() =>
    loadAiConfig()
  );

  const effectiveRecipes = useMemo(
    () => applyAllRecipeOverrides(baseRecipes, recipeOverridesState),
    [baseRecipes, recipeOverridesState]
  );
  const effectiveRecipeMap = useMemo(
    () => new Map<string, Recipe>(effectiveRecipes.map((r) => [r.id, r])),
    [effectiveRecipes]
  );
  const allRecipes = effectiveRecipes;

  const [activeKitchenId, setActiveKitchenIdState] = useState<KitchenId>(() =>
    loadActiveKitchenId()
  );
  const [pantryByKitchen, setPantryByKitchen] = useState<
    Record<KitchenId, PantryStorageState>
  >(() => ({
    remco: loadKitchenPantryState(DEFAULT_KITCHEN_ID),
    melany: loadKitchenPantryState(SECOND_KITCHEN_ID),
  }));
  const [pinnedState, setPinnedState] = useState<PinnedRecipesState>(() =>
    loadPinnedRecipesState()
  );
  const [shoppingListByKitchen, setShoppingListByKitchen] = useState<
    Record<KitchenId, ShoppingListStorageState>
  >(() => ({
    remco: loadKitchenShoppingListState(DEFAULT_KITCHEN_ID),
    melany: loadKitchenShoppingListState(SECOND_KITCHEN_ID),
  }));
  const [clearedShoppingSnapshot, setClearedShoppingSnapshot] = useState<{
    kitchenId: KitchenId;
    state: ShoppingListStorageState;
  } | null>(null);
  const [pantryCycleUndoRecord, setPantryCycleUndoRecord] = useState<{
    id: number;
    kitchenId: KitchenId;
    kind: 'shopping-complete' | 'post-cook' | 'recipe-to-pantry';
    summary: string;
    pantrySnapshot: PantryStorageState;
    pantryAffectedIds: string[];
    shoppingSnapshot?: ShoppingListStorageState;
  } | null>(null);

  const storage = pantryByKitchen[activeKitchenId];
  const shoppingListState = shoppingListByKitchen[activeKitchenId];
  const activeKitchen = useMemo(
    () => getKitchenById(activeKitchenId),
    [activeKitchenId]
  );

  const setActiveKitchenId = useCallback((nextId: KitchenId) => {
    setActiveKitchenIdState(nextId);
    saveActiveKitchenId(nextId);
  }, []);

  const setStorage = useCallback(
    (
      updater:
        | PantryStorageState
        | ((prev: PantryStorageState) => PantryStorageState),
      targetKitchenId?: KitchenId
    ) => {
      const kId = targetKitchenId ?? activeKitchenIdRef.current;
      setPantryByKitchen((prevMap) => {
        const current = prevMap[kId];
        const next = typeof updater === 'function' ? updater(current) : updater;
        if (next === current) return prevMap;
        return { ...prevMap, [kId]: next };
      });
    },
    []
  );

  const setShoppingListState = useCallback(
    (
      updater:
        | ShoppingListStorageState
        | ((prev: ShoppingListStorageState) => ShoppingListStorageState),
      targetKitchenId?: KitchenId
    ) => {
      const kId = targetKitchenId ?? activeKitchenIdRef.current;
      setShoppingListByKitchen((prevMap) => {
        const current = prevMap[kId];
        const next = typeof updater === 'function' ? updater(current) : updater;
        if (next === current) return prevMap;
        return { ...prevMap, [kId]: next };
      });
    },
    []
  );
  const undoSeqRef = useRef(0);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerView, setDrawerView] = useState<PantryDrawerView>('list');
  const [drawerFilter, setDrawerFilter] = useState<PantryDrawerFilter>('all');
  const [activeRecipeContext, setActiveRecipeContext] =
    useState<ActiveRecipePantryContext | null>(null);
  const returnFocusRefHolder = useRef<
    React.RefObject<HTMLButtonElement | null> | undefined
  >(undefined);
  const [isCoachOpen, setIsCoachOpen] = useState(false);
  const [coachOptions, setCoachOptions] = useState<OpenRecipeCoachOptions | null>(
    null
  );
  const coachReturnFocusRefHolder = useRef<
    React.RefObject<HTMLButtonElement | null> | undefined
  >(undefined);

  // Sync state
  const [syncConfig, setSyncConfig] = useState<GistSyncConfig | null>(() =>
    loadSyncConfig()
  );
  const [syncStatus, setSyncStatus] = useState<GistSyncStatus>(() => {
    const initial = loadSyncConfig();
    if (!initial) return 'unconfigured';
    if (!isBrowserOnline() || initial.pendingPush) return 'offline';
    return initial.lastSyncedAt ? 'synced' : 'idle';
  });
  const [syncError, setSyncError] = useState<SyncErrorInfo | null>(null);
  const [pendingPairing, setPendingPairing] = useState<SyncPairingPayload | null>(
    () => {
      if (typeof window === 'undefined') return null;
      const parsed = parseSyncPairingHash(window.location.hash);
      if (parsed) {
        clearSyncPairingHashFromUrl();
      }
      return parsed;
    }
  );
  const [localMutationVersion, setLocalMutationVersion] = useState(0);

  const activeKitchenIdRef = useRef(activeKitchenId);
  activeKitchenIdRef.current = activeKitchenId;

  const pantryByKitchenRef = useRef(pantryByKitchen);
  pantryByKitchenRef.current = pantryByKitchen;

  const pinnedStateRef = useRef(pinnedState);
  pinnedStateRef.current = pinnedState;

  const shoppingListByKitchenRef = useRef(shoppingListByKitchen);
  shoppingListByKitchenRef.current = shoppingListByKitchen;

  const recipeOverridesStateRef = useRef(recipeOverridesState);
  recipeOverridesStateRef.current = recipeOverridesState;

  const customRecipesStateRef = useRef(customRecipesState);
  customRecipesStateRef.current = customRecipesState;

  const aiConfigRef = useRef(aiConfig);
  aiConfigRef.current = aiConfig;

  const syncConfigRef = useRef(syncConfig);
  syncConfigRef.current = syncConfig;

  const syncInFlightRef = useRef(false);
  const rerunRequestedRef = useRef(false);
  const lastPullCompletedAtRef = useRef(0);
  const debounceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    saveKitchenPantryState(DEFAULT_KITCHEN_ID, pantryByKitchen.remco);
  }, [pantryByKitchen.remco]);

  useEffect(() => {
    saveKitchenPantryState(SECOND_KITCHEN_ID, pantryByKitchen.melany);
  }, [pantryByKitchen.melany]);

  useEffect(() => {
    savePinnedRecipesState(pinnedState);
  }, [pinnedState]);

  useEffect(() => {
    saveKitchenShoppingListState(DEFAULT_KITCHEN_ID, shoppingListByKitchen.remco);
  }, [shoppingListByKitchen.remco]);

  useEffect(() => {
    saveKitchenShoppingListState(SECOND_KITCHEN_ID, shoppingListByKitchen.melany);
  }, [shoppingListByKitchen.melany]);

  useEffect(() => {
    saveRecipeOverridesState(recipeOverridesState);
  }, [recipeOverridesState]);

  useEffect(() => {
    saveCustomRecipesState(customRecipesState);
  }, [customRecipesState]);

  const updateAiConfig = useCallback((next: AiAssistantConfig | null) => {
    const cleaned =
      next && (next.geminiApiKey.trim() || next.repoWriteToken?.trim())
        ? {
            version: 1 as const,
            geminiApiKey: next.geminiApiKey.trim(),
            model: sanitizeModelName(next.model),
            ...(next.repoWriteToken?.trim()
              ? { repoWriteToken: next.repoWriteToken.trim() }
              : {}),
          }
        : null;
    aiConfigRef.current = cleaned;
    setAiConfig(cleaned);
    if (cleaned) {
      saveAiConfig(cleaned);
    } else {
      clearAiConfig();
    }
  }, []);

  const persistSyncConfig = useCallback((next: GistSyncConfig | null) => {
    syncConfigRef.current = next;
    setSyncConfig(next);
    if (next) {
      saveSyncConfig(next);
    } else {
      clearSyncConfig();
    }
  }, []);

  const markLocalMutation = useCallback(
    (options?: { preserveCycleUndo?: boolean; preserveRecipeUndo?: boolean }) => {
      if (!options?.preserveCycleUndo) {
        setPantryCycleUndoRecord(null);
      }
      if (!options?.preserveRecipeUndo) {
        setRecipeOverrideUndoRecord(null);
      }
      setLocalMutationVersion((v) => v + 1);
      const current = syncConfigRef.current;
      if (current && !current.pendingPush) {
        persistSyncConfig({ ...current, pendingPush: true });
      }
    },
    [persistSyncConfig]
  );

  const isCustomRecipe = useCallback(
    (recipeId: string) =>
      Boolean(customRecipesState.byId[recipeId]) &&
      !bundledBaseRecipeMap.has(recipeId),
    [customRecipesState.byId, bundledBaseRecipeMap]
  );

  const getCustomRecipeEntry = useCallback(
    (recipeId: string) => customRecipesState.byId[recipeId],
    [customRecipesState.byId]
  );

  const isCustomRecipePendingPublish = useCallback(
    (recipeId: string) =>
      isCustomRecipePublishedPendingBuild(
        customRecipesState.byId[recipeId],
        bundledBaseRecipeMap.get(recipeId)
      ),
    [customRecipesState.byId, bundledBaseRecipeMap]
  );

  const customRecipeCount = useMemo(
    () =>
      Object.keys(customRecipesState.byId).filter(
        (id) => !bundledBaseRecipeMap.has(id)
      ).length,
    [customRecipesState.byId, bundledBaseRecipeMap]
  );

  const addCustomRecipe = useCallback(
    (
      recipe: Recipe,
      options?: { source?: 'kookcoach' | 'manual' }
    ): Recipe => {
      const existingIds = new Set<string>([
        ...bundledBaseRecipeMap.keys(),
        ...Object.keys(customRecipesStateRef.current.byId),
      ]);
      const uniqueId = ensureUniqueRecipeSlug(
        recipe.id || recipe.titel,
        existingIds
      );
      const savedRecipe: Recipe = { ...recipe, id: uniqueId };
      const now = new Date().toISOString();
      const nextState = upsertCustomRecipeState(
        customRecipesStateRef.current,
        savedRecipe,
        now,
        options
      );
      customRecipesStateRef.current = nextState;
      setCustomRecipesState(nextState);
      markLocalMutation();
      return savedRecipe;
    },
    [bundledBaseRecipeMap, markLocalMutation]
  );

  const deleteCustomRecipe = useCallback(
    (recipeId: string): boolean => {
      if (!customRecipesStateRef.current.byId[recipeId]) return false;
      const now = new Date().toISOString();
      const nextCustom = deleteCustomRecipeState(
        customRecipesStateRef.current,
        recipeId,
        now
      );
      customRecipesStateRef.current = nextCustom;
      setCustomRecipesState(nextCustom);

      // Ruim eventuele pins (incl. addon-referenties), boodschappenlijst-vermeldingen en overrides op
      setPinnedState((prev) => removeRecipeFromPinsState(prev, recipeId, now));
      for (const kId of [DEFAULT_KITCHEN_ID, SECOND_KITCHEN_ID] as const) {
        if (
          shoppingListByKitchenRef.current[kId].entries.some(
            (e) => e.id === recipeId || e.recipeId === recipeId
          )
        ) {
          setShoppingListState(
            (prev) => removeShoppingEntryState(prev, recipeId, now),
            kId
          );
        }
      }
      if (recipeOverridesStateRef.current.byRecipeId[recipeId]) {
        const nextOv = resetRecipeBodyOverrideState(
          recipeOverridesStateRef.current,
          recipeId,
          now,
          { keepNotes: false }
        );
        recipeOverridesStateRef.current = nextOv;
        setRecipeOverridesState(nextOv);
      }

      markLocalMutation();
      return true;
    },
    [markLocalMutation, setShoppingListState]
  );

  const getBaseRecipeById = useCallback(
    (id: string) => baseRecipeMap.get(id),
    [baseRecipeMap]
  );

  const getEffectiveRecipeById = useCallback(
    (id: string) => effectiveRecipeMap.get(id),
    [effectiveRecipeMap]
  );

  const getRecipeOverrideEntry = useCallback(
    (recipeId: string) => recipeOverridesState.byRecipeId[recipeId],
    [recipeOverridesState]
  );

  const hasRecipeDraftChanges = useCallback(
    (recipeId: string) => {
      const base = baseRecipeMap.get(recipeId);
      const entry = recipeOverridesState.byRecipeId[recipeId];
      if (!base || !entry) return false;
      if (isEntryPublishedPendingBuild(base, entry)) return false;
      return hasEffectiveBodyOverride(base, entry);
    },
    [baseRecipeMap, recipeOverridesState]
  );

  const applyRecipeProposalOverride = useCallback(
    (
      recipeId: string,
      preview: PreviewProposalResult,
      summaryLabel?: string
    ): { undoId: number; summary: string } => {
      const now = new Date().toISOString();
      const prevOverridesSnapshot = recipeOverridesStateRef.current;
      const prevCustomSnapshot = customRecipesStateRef.current;
      const isCustom =
        Boolean(prevCustomSnapshot.byId[recipeId]) &&
        !bundledBaseRecipeMap.has(recipeId);

      undoSeqRef.current += 1;
      const undoId = undoSeqRef.current;

      if (isCustom) {
        let nextCustom = prevCustomSnapshot;
        if (preview.hasBodyChanges) {
          nextCustom = upsertCustomRecipeState(
            prevCustomSnapshot,
            preview.updatedRecipe,
            now
          );
          customRecipesStateRef.current = nextCustom;
          setCustomRecipesState(nextCustom);
        }
        let nextOverrides = prevOverridesSnapshot;
        if (preview.newNotes.length > 0) {
          for (const noteText of preview.newNotes) {
            nextOverrides = addManualCookingNoteState(
              nextOverrides,
              recipeId,
              noteText,
              now
            );
          }
          recipeOverridesStateRef.current = nextOverrides;
          setRecipeOverridesState(nextOverrides);
        }
        const summary =
          summaryLabel?.trim() ||
          (preview.hasBodyChanges
            ? 'Eigen recept bijgewerkt en opgeslagen.'
            : 'Persoonlijke kooknotitie opgeslagen.');
        setRecipeOverrideUndoRecord({
          id: undoId,
          recipeId,
          summary,
          snapshot: prevOverridesSnapshot,
          customSnapshot: prevCustomSnapshot,
        });
        markLocalMutation({ preserveRecipeUndo: true });
        return { undoId, summary };
      }

      const nextState = applyValidatedProposalToOverridesState(
        prevOverridesSnapshot,
        recipeId,
        preview,
        now
      );
      const summary =
        summaryLabel?.trim() ||
        (preview.hasBodyChanges
          ? 'Recept aangepast (uitproberen actief — nog niet definitief in receptenboek).'
          : 'Persoonlijke kooknotitie opgeslagen.');

      recipeOverridesStateRef.current = nextState;
      setRecipeOverridesState(nextState);
      setRecipeOverrideUndoRecord({
        id: undoId,
        recipeId,
        summary,
        snapshot: prevOverridesSnapshot,
      });
      markLocalMutation({ preserveRecipeUndo: true });
      return { undoId, summary };
    },
    [bundledBaseRecipeMap, markLocalMutation]
  );

  const addRecipeCookingNote = useCallback(
    (recipeId: string, text: string) => {
      if (!validRecipeIds.has(recipeId) || !text.trim()) return;
      const now = new Date().toISOString();
      setRecipeOverridesState((prev) =>
        addManualCookingNoteState(prev, recipeId, text, now)
      );
      markLocalMutation();
    },
    [validRecipeIds, markLocalMutation]
  );

  const removeRecipeCookingNote = useCallback(
    (recipeId: string, noteId: string) => {
      const now = new Date().toISOString();
      setRecipeOverridesState((prev) =>
        removeCookingNoteState(prev, recipeId, noteId, now)
      );
      markLocalMutation();
    },
    [markLocalMutation]
  );

  const setRecipeCategoryOverride = useCallback(
    (
      recipeId: string,
      nextCategory: RecipeCategory,
      nextKeukens?: RecipeCuisine[]
    ): { undoId: number; summary: string } | null => {
      const base = baseRecipeMap.get(recipeId);
      const effective = effectiveRecipeMap.get(recipeId);
      if (!base || !effective) return null;

      const catChanged = effective.categorie !== nextCategory;
      const cleanNextKeukens =
        nextKeukens !== undefined ? normalizeKeukens(nextKeukens) : undefined;
      const keukensChanged =
        cleanNextKeukens !== undefined &&
        !keukensEqual(effective.keukens, cleanNextKeukens);

      if (!catChanged && !keukensChanged) return null;

      const prevSnapshot = recipeOverridesStateRef.current;
      const prevCustomSnapshot = customRecipesStateRef.current;
      const now = new Date().toISOString();
      const isCustom =
        Boolean(prevCustomSnapshot.byId[recipeId]) &&
        !bundledBaseRecipeMap.has(recipeId);

      undoSeqRef.current += 1;
      const undoId = undoSeqRef.current;

      let summary: string;
      if (catChanged && keukensChanged) {
        const keukenLabel =
          cleanNextKeukens && cleanNextKeukens.length > 0
            ? cleanNextKeukens.join(' · ')
            : 'geen wereldkeuken';
        summary = `Bijgewerkt: ${nextCategory} (${keukenLabel}).`;
      } else if (keukensChanged) {
        const isBack = !isCustom && keukensEqual(base.keukens, cleanNextKeukens);
        if (cleanNextKeukens && cleanNextKeukens.length > 0) {
          summary = isBack
            ? `Wereldkeuken hersteld naar ${cleanNextKeukens.join(' · ')}.`
            : `Wereldkeuken gewijzigd naar ${cleanNextKeukens.join(' · ')}.`;
        } else {
          summary = isBack
            ? 'Wereldkeuken hersteld naar origineel.'
            : 'Wereldkeuken verwijderd.';
        }
      } else {
        summary =
          !isCustom && nextCategory === base.categorie
            ? `Categorie hersteld naar ${nextCategory}.`
            : `Categorie gewijzigd naar ${nextCategory}.`;
      }

      if (isCustom) {
        const updatedCustomRecipe: Recipe = {
          ...effective,
          categorie: nextCategory,
        };
        if (cleanNextKeukens !== undefined) {
          if (cleanNextKeukens.length > 0) {
            updatedCustomRecipe.keukens = cleanNextKeukens;
          } else {
            delete updatedCustomRecipe.keukens;
          }
        }
        const nextCustom = upsertCustomRecipeState(
          prevCustomSnapshot,
          updatedCustomRecipe,
          now
        );
        customRecipesStateRef.current = nextCustom;
        setCustomRecipesState(nextCustom);
        setRecipeOverrideUndoRecord({
          id: undoId,
          recipeId,
          summary,
          snapshot: prevSnapshot,
          customSnapshot: prevCustomSnapshot,
        });
        markLocalMutation({ preserveRecipeUndo: true });
        return { undoId, summary };
      }

      const nextState = setRecipeCategoryOverrideState(
        prevSnapshot,
        base,
        nextCategory,
        now,
        cleanNextKeukens
      );

      recipeOverridesStateRef.current = nextState;
      setRecipeOverridesState(nextState);
      setRecipeOverrideUndoRecord({
        id: undoId,
        recipeId,
        summary,
        snapshot: prevSnapshot,
      });
      markLocalMutation({ preserveRecipeUndo: true });
      return { undoId, summary };
    },
    [baseRecipeMap, bundledBaseRecipeMap, effectiveRecipeMap, markLocalMutation]
  );

  const resetRecipeBodyOverride = useCallback(
    (
      recipeId: string,
      options?: { keepNotes?: boolean }
    ): { undoId: number; summary: string } | null => {
      const prevSnapshot = recipeOverridesStateRef.current;
      if (!prevSnapshot.byRecipeId[recipeId]) return null;
      const now = new Date().toISOString();
      const nextState = resetRecipeBodyOverrideState(
        prevSnapshot,
        recipeId,
        now,
        options
      );
      undoSeqRef.current += 1;
      const undoId = undoSeqRef.current;
      const summary = 'Origineel recept hersteld.';

      recipeOverridesStateRef.current = nextState;
      setRecipeOverridesState(nextState);
      setRecipeOverrideUndoRecord({
        id: undoId,
        recipeId,
        summary,
        snapshot: prevSnapshot,
      });
      markLocalMutation({ preserveRecipeUndo: true });
      return { undoId, summary };
    },
    [markLocalMutation]
  );

  const undoLastRecipeOverrideAction = useCallback((): boolean => {
    if (!recipeOverrideUndoRecord) return false;
    const rec = recipeOverrideUndoRecord;
    const now = new Date().toISOString();
    setRecipeOverrideUndoRecord(null);
    if (rec.customSnapshot) {
      setCustomRecipesState((prev) =>
        restoreCustomRecipeSnapshotState(prev, rec.customSnapshot!, rec.recipeId, now)
      );
    }
    setRecipeOverridesState((prev) =>
      restoreRecipeOverrideSnapshotState(prev, rec.snapshot, rec.recipeId, now)
    );
    markLocalMutation();
    return true;
  }, [recipeOverrideUndoRecord, markLocalMutation]);

  const publishRecipeOverrideToGitHub = useCallback(
    async (
      recipeId: string,
      commitMessage?: string
    ): Promise<PublishRecipeResult> => {
      const token = aiConfigRef.current?.repoWriteToken?.trim() ?? '';
      const effective = effectiveRecipeMap.get(recipeId);
      if (!effective) {
        throw new Error('Recept niet gevonden.');
      }
      const isCustom =
        Boolean(customRecipesStateRef.current.byId[recipeId]) &&
        !bundledBaseRecipeMap.has(recipeId);
      const result = await publishRecipeToGitHub({
        token,
        recipe: effective,
        commitMessage,
        isNewRecipe: isCustom,
      });
      const now = new Date().toISOString();
      const signature = computeRecipeSignature(effective);
      if (isCustom) {
        setCustomRecipesState((prev) =>
          markCustomRecipePublishedState(prev, recipeId, signature, now)
        );
      } else {
        setRecipeOverridesState((prev) =>
          markRecipeOverridePublishedState(prev, recipeId, signature, now)
        );
      }
      setRecipeOverrideUndoRecord(null);
      markLocalMutation();
      return result;
    },
    [bundledBaseRecipeMap, effectiveRecipeMap, markLocalMutation]
  );

  const catalog = useMemo(
    () => buildPantryCatalogIndex(allRecipes, storage.customItems),
    [allRecipes, storage.customItems]
  );

  const activePantryIds = useMemo(
    () => computeActivePantryIds(catalog, storage),
    [catalog, storage]
  );

  const isDefault = useMemo(() => isPantryAtDefaults(storage), [storage]);

  const pinnedIds = useMemo(
    () => pinnedState.pinnedIds.filter((id) => validRecipeIds.has(id)),
    [pinnedState.pinnedIds, validRecipeIds]
  );

  const pinnedIdSet = useMemo<ReadonlySet<string>>(
    () => new Set(pinnedIds),
    [pinnedIds]
  );

  const pinnedConfigs = useMemo<Record<string, PinnedRecipeConfig>>(() => {
    const out: Record<string, PinnedRecipeConfig> = {};
    if (!pinnedState.configs) return out;
    for (const id of pinnedIds) {
      const normalized = normalizePinnedConfig(
        pinnedState.configs[id],
        id,
        validRecipeIds
      );
      if (normalized) {
        out[id] = normalized;
      }
    }
    return out;
  }, [pinnedState.configs, pinnedIds, validRecipeIds]);

  const isRecipePinned = useCallback(
    (recipeId: string) => pinnedIdSet.has(recipeId),
    [pinnedIdSet]
  );

  const getPinnedConfig = useCallback(
    (recipeId: string) => pinnedConfigs[recipeId],
    [pinnedConfigs]
  );

  const isExactPinConfigMatch = useCallback(
    (recipeId: string, config?: Partial<PinnedRecipeConfig>) => {
      if (!pinnedIdSet.has(recipeId)) return false;
      const incoming = normalizePinnedConfig(config, recipeId, validRecipeIds);
      return pinnedConfigsEqual(pinnedConfigs[recipeId], incoming);
    },
    [pinnedIdSet, pinnedConfigs, validRecipeIds]
  );

  const togglePinRecipe = useCallback(
    (recipeId: string, config?: Partial<PinnedRecipeConfig>): TogglePinOutcome => {
      if (!validRecipeIds.has(recipeId)) return 'unpinned';
      const now = new Date().toISOString();
      const prev = pinnedStateRef.current;
      const wasPinned = prev.pinnedIds.includes(recipeId);
      const incoming =
        config !== undefined
          ? normalizePinnedConfig(config, recipeId, validRecipeIds)
          : undefined;
      const currentSaved = prev.configs?.[recipeId];
      let outcome: TogglePinOutcome;
      if (!wasPinned) {
        outcome = 'pinned';
      } else if (config !== undefined && !pinnedConfigsEqual(currentSaved, incoming)) {
        outcome = 'updated';
      } else {
        outcome = 'unpinned';
      }
      setPinnedState((statePrev) =>
        togglePinnedRecipeState(statePrev, recipeId, now, config !== undefined ? (incoming ?? { addonIds: [] }) : undefined)
      );
      markLocalMutation();
      return outcome;
    },
    [validRecipeIds, markLocalMutation]
  );

  // --- Meer-gerechten boodschappenlijst ---
  const shoppingList = useMemo(
    () =>
      buildShoppingList(
        shoppingListState,
        allRecipes,
        catalog,
        activePantryIds
      ),
    [shoppingListState, allRecipes, catalog, activePantryIds]
  );

  const shoppingEntryMap = useMemo(
    () =>
      new Map<string, ShoppingListEntry>(
        shoppingList.resolvedEntries.map((r) => [r.entry.recipeId, r.entry])
      ),
    [shoppingList.resolvedEntries]
  );

  const shoppingListEntryCount = shoppingList.resolvedEntries.length;
  const shoppingListBadgeCount =
    shoppingListEntryCount > 0
      ? shoppingListEntryCount
      : shoppingListState.customItems.length;

  const isRecipeOnShoppingList = useCallback(
    (recipeId: string) => shoppingEntryMap.has(recipeId),
    [shoppingEntryMap]
  );

  const getShoppingListEntry = useCallback(
    (recipeId: string) => shoppingEntryMap.get(recipeId),
    [shoppingEntryMap]
  );

  const upsertShoppingEntry = useCallback(
    (input: UpsertShoppingEntryInput) => {
      if (!validRecipeIds.has(input.recipeId)) return;
      const now = new Date().toISOString();
      setClearedShoppingSnapshot(null);
      setShoppingListState((prev) => upsertShoppingEntryState(prev, input, now));
      markLocalMutation();
    },
    [validRecipeIds, markLocalMutation, setShoppingListState]
  );

  const removeShoppingEntry = useCallback(
    (entryId: string) => {
      const now = new Date().toISOString();
      setShoppingListState((prev) => removeShoppingEntryState(prev, entryId, now));
      markLocalMutation();
    },
    [markLocalMutation, setShoppingListState]
  );

  const toggleRecipeOnShoppingList = useCallback(
    (
      recipe: Recipe,
      variantId?: string | null,
      addonIds: string[] = []
    ): boolean => {
      const now = new Date().toISOString();
      const kId = activeKitchenIdRef.current;
      const currentShopping = shoppingListByKitchenRef.current[kId];
      const exists = currentShopping.entries.some((e) => e.id === recipe.id);
      if (exists) {
        setShoppingListState(
          (prev) => removeShoppingEntryState(prev, recipe.id, now),
          kId
        );
        markLocalMutation();
        return false;
      }
      setClearedShoppingSnapshot(null);
      setShoppingListState(
        (prev) =>
          upsertShoppingEntryState(
            prev,
            {
              recipeId: recipe.id,
              variantId: variantId ?? undefined,
              addonIds: addonIds.filter((id) => validRecipeIds.has(id) && id !== recipe.id),
              personen: recipe.basisPersonen,
            },
            now
          ),
        kId
      );
      markLocalMutation();
      return true;
    },
    [validRecipeIds, markLocalMutation, setShoppingListState]
  );

  const updateShoppingEntryPersonen = useCallback(
    (entryId: string, personen: number) => {
      const now = new Date().toISOString();
      setShoppingListState((prev) =>
        updateShoppingEntryPersonenState(prev, entryId, personen, now)
      );
      markLocalMutation();
    },
    [markLocalMutation, setShoppingListState]
  );

  const updateShoppingEntryVariant = useCallback(
    (entryId: string, variantId: string | null | undefined) => {
      const now = new Date().toISOString();
      setShoppingListState((prev) =>
        updateShoppingEntryVariantState(prev, entryId, variantId, now)
      );
      markLocalMutation();
    },
    [markLocalMutation, setShoppingListState]
  );

  const addPinnedRecipesToShoppingList = useCallback((): number => {
    const kId = activeKitchenIdRef.current;
    const currentShopping = shoppingListByKitchenRef.current[kId];
    const recipeById = new Map(allRecipes.map((r) => [r.id, r]));
    const existingIds = new Set(currentShopping.entries.map((e) => e.recipeId));
    const toAdd = pinnedIds
      .filter((id) => !existingIds.has(id))
      .map((id) => recipeById.get(id))
      .filter((r): r is Recipe => Boolean(r));
    if (toAdd.length === 0) return 0;

    const now = new Date().toISOString();
    setClearedShoppingSnapshot(null);
    setShoppingListState((prev) => {
      let next = prev;
      for (const recipe of toAdd) {
        const savedConfig = pinnedConfigs[recipe.id];
        next = upsertShoppingEntryState(
          next,
          {
            recipeId: recipe.id,
            variantId: savedConfig?.variantId,
            addonIds: savedConfig?.addonIds ?? [],
            personen: recipe.basisPersonen,
          },
          now
        );
      }
      return next;
    }, kId);
    markLocalMutation();
    return toAdd.length;
  }, [allRecipes, pinnedIds, pinnedConfigs, markLocalMutation, setShoppingListState]);

  const addCustomShoppingItem = useCallback(
    (label: string, afdeling: ShoppingListSection) => {
      const now = new Date().toISOString();
      const kId = activeKitchenIdRef.current;
      const currentShopping = shoppingListByKitchenRef.current[kId];
      const result = addCustomShoppingItemState(
        currentShopping,
        label,
        afdeling,
        now
      );
      if (!result) return null;
      setClearedShoppingSnapshot(null);
      setShoppingListState(result.state, kId);
      markLocalMutation();
      return { itemId: result.itemId };
    },
    [markLocalMutation, setShoppingListState]
  );

  const removeCustomShoppingItem = useCallback(
    (itemId: string) => {
      const now = new Date().toISOString();
      setShoppingListState((prev) =>
        removeCustomShoppingItemState(prev, itemId, now)
      );
      markLocalMutation();
    },
    [markLocalMutation, setShoppingListState]
  );

  const toggleCheckedShoppingItem = useCallback(
    (itemKey: string, quantitySignature: string) => {
      const now = new Date().toISOString();
      setShoppingListState((prev) =>
        toggleCheckedShoppingItemState(prev, itemKey, quantitySignature, now)
      );
      markLocalMutation();
    },
    [markLocalMutation, setShoppingListState]
  );

  const toggleForceBuyShoppingItem = useCallback(
    (itemKey: string) => {
      const now = new Date().toISOString();
      setShoppingListState((prev) =>
        toggleForceBuyShoppingItemState(prev, itemKey, now)
      );
      markLocalMutation();
    },
    [markLocalMutation, setShoppingListState]
  );

  const clearCheckedShoppingItems = useCallback(() => {
    const now = new Date().toISOString();
    setShoppingListState((prev) => clearCheckedShoppingItemsState(prev, now));
    markLocalMutation();
  }, [markLocalMutation, setShoppingListState]);

  const clearEntireShoppingList = useCallback(() => {
    const kId = activeKitchenIdRef.current;
    const current = shoppingListByKitchenRef.current[kId];
    if (current.entries.length === 0 && current.customItems.length === 0) return;
    setClearedShoppingSnapshot({ kitchenId: kId, state: current });
    const now = new Date().toISOString();
    setShoppingListState((prev) => clearEntireShoppingListState(prev, now), kId);
    markLocalMutation();
  }, [markLocalMutation, setShoppingListState]);

  const undoClearShoppingList = useCallback(() => {
    if (!clearedShoppingSnapshot) return;
    const { kitchenId, state: snapshot } = clearedShoppingSnapshot;
    const now = new Date().toISOString();
    setClearedShoppingSnapshot(null);
    setShoppingListState(
      (prev) => restoreShoppingListSnapshotState(prev, snapshot, now),
      kitchenId
    );
    markLocalMutation();
  }, [clearedShoppingSnapshot, markLocalMutation, setShoppingListState]);

  const completeShoppingToPantry = useCallback(
    (input: CompleteShoppingToPantryInput): CompleteShoppingToPantryResult => {
      const kId = activeKitchenIdRef.current;
      const kitchenName = getKitchenById(kId).name;
      const now = new Date().toISOString();
      const prevPantry = pantryByKitchenRef.current[kId];
      const prevShopping = shoppingListByKitchenRef.current[kId];

      const batch = applyPantryBatchUpdateState(
        prevPantry,
        catalog,
        {
          turnOnIds: input.turnOnIds,
          newCustomItems: input.newCustomItems,
        },
        now
      );
      const nextShopping = completeCheckedShoppingItemsState(
        prevShopping,
        {
          checkedItemKeys: input.checkedItemKeys,
          checkedCustomItemIds: input.checkedCustomItemIds,
          checkedForceBuyKeys: input.checkedForceBuyKeys,
          clearAllEntries: input.clearAllEntries,
        },
        now
      );

      const addedCount = batch.changedOnIds.length;
      const clearedEntries = input.clearAllEntries && prevShopping.entries.length > 0;
      const summary =
        addedCount > 0
          ? `${addedCount} ${
              addedCount === 1 ? 'product' : 'producten'
            } toegevoegd aan voorraad ${kitchenName}${
              clearedEntries ? ' en boodschappenlijst geleegd.' : '.'
            }`
          : clearedEntries
          ? `Winkelen afgerond (${kitchenName}) en boodschappenlijst geleegd.`
          : `Afgevinkte boodschappen opgeruimd (${kitchenName}).`;

      undoSeqRef.current += 1;
      const undoId = undoSeqRef.current;

      setClearedShoppingSnapshot(null);
      if (batch.affectedIds.length > 0) {
        setStorage(batch.state, kId);
      }
      setShoppingListState(nextShopping, kId);
      setPantryCycleUndoRecord({
        id: undoId,
        kitchenId: kId,
        kind: 'shopping-complete',
        summary,
        pantrySnapshot: prevPantry,
        pantryAffectedIds: batch.affectedIds,
        shoppingSnapshot: prevShopping,
      });
      markLocalMutation({ preserveCycleUndo: true });

      return { addedCount, clearedEntries, summary, undoId };
    },
    [catalog, markLocalMutation, setStorage, setShoppingListState]
  );

  const applyPostCookPantryUpdate = useCallback(
    (input: PostCookPantryUpdateInput): PostCookPantryUpdateResult => {
      const kId = activeKitchenIdRef.current;
      const kitchenName = getKitchenById(kId).name;
      const now = new Date().toISOString();
      const prevPantry = pantryByKitchenRef.current[kId];
      const prevShopping = shoppingListByKitchenRef.current[kId];

      const batch = applyPantryBatchUpdateState(
        prevPantry,
        catalog,
        {
          turnOffIds: input.turnOffIds,
          turnOnIds: input.turnOnIds ?? [],
        },
        now
      );

      const shouldRemoveEntry =
        Boolean(input.removeShoppingEntryId) &&
        prevShopping.entries.some((e) => e.id === input.removeShoppingEntryId);
      const nextShopping = shouldRemoveEntry
        ? removeShoppingEntryState(prevShopping, input.removeShoppingEntryId!, now)
        : prevShopping;

      const turnedOffCount = batch.changedOffIds.length;
      const turnedOnCount = batch.changedOnIds.length;
      const parts: string[] = [];
      if (turnedOffCount > 0) {
        parts.push(
          `${turnedOffCount} ${turnedOffCount === 1 ? 'item' : 'items'} als op gemarkeerd`
        );
      }
      if (turnedOnCount > 0) {
        parts.push(
          `${turnedOnCount} ${turnedOnCount === 1 ? 'restje' : 'restjes'} op voorraad gezet`
        );
      }
      let summary =
        parts.length > 0
          ? `Voorraad ${kitchenName} bijgewerkt: ${parts.join(' en ')}.`
          : `Alles nog in huis (${kitchenName}) — voorraad ongewijzigd.`;
      if (shouldRemoveEntry) {
        summary = `${summary} Gerecht van boodschappenlijst gehaald.`;
      }

      undoSeqRef.current += 1;
      const undoId = undoSeqRef.current;

      if (batch.affectedIds.length > 0) {
        setStorage(batch.state, kId);
      }
      if (shouldRemoveEntry) {
        setClearedShoppingSnapshot(null);
        setShoppingListState(nextShopping, kId);
      }
      if (batch.affectedIds.length > 0 || shouldRemoveEntry) {
        setPantryCycleUndoRecord({
          id: undoId,
          kitchenId: kId,
          kind: 'post-cook',
          summary,
          pantrySnapshot: prevPantry,
          pantryAffectedIds: batch.affectedIds,
          shoppingSnapshot: shouldRemoveEntry ? prevShopping : undefined,
        });
        markLocalMutation({ preserveCycleUndo: true });
      } else {
        setPantryCycleUndoRecord(null);
      }

      return {
        turnedOffCount,
        turnedOnCount,
        removedFromShopping: shouldRemoveEntry,
        summary,
        undoId,
      };
    },
    [catalog, markLocalMutation, setStorage, setShoppingListState]
  );

  const addRecipeCheckedToPantry = useCallback(
    (turnOnIds: string[]): RecipeToPantryResult => {
      const kId = activeKitchenIdRef.current;
      const kitchenName = getKitchenById(kId).name;
      const now = new Date().toISOString();
      const prevPantry = pantryByKitchenRef.current[kId];
      const batch = applyPantryBatchUpdateState(
        prevPantry,
        catalog,
        { turnOnIds },
        now
      );
      const addedCount = batch.changedOnIds.length;
      const summary =
        addedCount > 0
          ? `${addedCount} ${
              addedCount === 1 ? 'product' : 'producten'
            } toegevoegd aan voorraad ${kitchenName}.`
          : `Alle gekozen producten stonden al op voorraad (${kitchenName}).`;

      undoSeqRef.current += 1;
      const undoId = undoSeqRef.current;

      if (batch.affectedIds.length > 0) {
        setStorage(batch.state, kId);
        setPantryCycleUndoRecord({
          id: undoId,
          kitchenId: kId,
          kind: 'recipe-to-pantry',
          summary,
          pantrySnapshot: prevPantry,
          pantryAffectedIds: batch.affectedIds,
        });
        markLocalMutation({ preserveCycleUndo: true });
      }
      return { addedCount, summary, undoId };
    },
    [catalog, markLocalMutation, setStorage]
  );

  const undoLastPantryCycleAction = useCallback((): PantryCycleUndoInfo | null => {
    if (!pantryCycleUndoRecord) return null;
    const record = pantryCycleUndoRecord;
    const now = new Date().toISOString();
    setPantryCycleUndoRecord(null);

    if (record.pantryAffectedIds.length > 0) {
      setStorage(
        (prev) =>
          restorePantrySnapshotState(
            prev,
            record.pantrySnapshot,
            record.pantryAffectedIds,
            now
          ),
        record.kitchenId
      );
    }
    if (record.shoppingSnapshot) {
      const shoppingSnap = record.shoppingSnapshot;
      setShoppingListState(
        (prev) => restoreShoppingListSnapshotState(prev, shoppingSnap, now),
        record.kitchenId
      );
    }
    markLocalMutation();
    return { id: record.id, kind: record.kind, summary: record.summary };
  }, [pantryCycleUndoRecord, markLocalMutation, setStorage, setShoppingListState]);

  const dismissPantryCycleUndo = useCallback(() => {
    setPantryCycleUndoRecord(null);
  }, []);

  const togglePantryItem = useCallback(
    (itemId: string) => {
      const entry = catalog.byId.get(itemId);
      if (!entry) return;

      const now = new Date().toISOString();
      setStorage((prev) => {
        const nextItemTs = { ...(prev.itemUpdatedAt ?? {}), [itemId]: now };
        if (entry.defaultInPantry) {
          const isRemoved = prev.removedDefaultIds.includes(itemId);
          return {
            ...prev,
            removedDefaultIds: isRemoved
              ? prev.removedDefaultIds.filter((id) => id !== itemId)
              : [...prev.removedDefaultIds, itemId],
            updatedAt: now,
            itemUpdatedAt: nextItemTs,
          };
        }

        const isAdded = prev.addedIds.includes(itemId);
        return {
          ...prev,
          addedIds: isAdded
            ? prev.addedIds.filter((id) => id !== itemId)
            : [...prev.addedIds, itemId],
          updatedAt: now,
          itemUpdatedAt: nextItemTs,
        };
      });
      markLocalMutation();
    },
    [catalog, markLocalMutation, setStorage]
  );

  const addCustomPantryItem = useCallback(
    (label: string, afdeling: SupermarketSection) => {
      const trimmed = label.trim();
      if (!trimmed) return null;
      const norm = normalizeIngredientName(trimmed);
      const now = new Date().toISOString();

      // Als dit ingrediënt al via naam of alias bestaat: zet hem gewoon AAN
      const existingId = catalog.aliasToId.get(norm);
      if (existingId) {
        const entry = catalog.byId.get(existingId)!;
        setStorage((prev) => {
          const nextItemTs = { ...(prev.itemUpdatedAt ?? {}), [existingId]: now };
          if (entry.defaultInPantry) {
            return {
              ...prev,
              removedDefaultIds: prev.removedDefaultIds.filter(
                (id) => id !== existingId
              ),
              updatedAt: now,
              itemUpdatedAt: nextItemTs,
            };
          }
          if (prev.addedIds.includes(existingId)) return prev;
          return {
            ...prev,
            addedIds: [...prev.addedIds, existingId],
            updatedAt: now,
            itemUpdatedAt: nextItemTs,
          };
        });
        markLocalMutation();
        return { id: existingId, alreadyExisted: true };
      }

      const customId = `custom:${slugifyPantryLabel(trimmed)}`;
      const formattedLabel =
        trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
      const newCustom: CustomPantryItem = {
        id: customId,
        label: formattedLabel,
        afdeling,
      };

      setStorage((prev) => {
        const nextDeleted = prev.deletedCustomIds
          ? { ...prev.deletedCustomIds }
          : undefined;
        if (nextDeleted && customId in nextDeleted) {
          delete nextDeleted[customId];
        }
        return {
          ...prev,
          customItems: prev.customItems.some((item) => item.id === customId)
            ? prev.customItems
            : [...prev.customItems, newCustom],
          addedIds: prev.addedIds.includes(customId)
            ? prev.addedIds
            : [...prev.addedIds, customId],
          updatedAt: now,
          itemUpdatedAt: { ...(prev.itemUpdatedAt ?? {}), [customId]: now },
          deletedCustomIds:
            nextDeleted && Object.keys(nextDeleted).length > 0
              ? nextDeleted
              : undefined,
        };
      });
      markLocalMutation();

      return { id: customId, alreadyExisted: false };
    },
    [catalog, markLocalMutation, setStorage]
  );

  const removeCustomPantryItem = useCallback(
    (itemId: string) => {
      const now = new Date().toISOString();
      setStorage((prev) => ({
        ...prev,
        customItems: prev.customItems.filter((item) => item.id !== itemId),
        addedIds: prev.addedIds.filter((id) => id !== itemId),
        updatedAt: now,
        itemUpdatedAt: { ...(prev.itemUpdatedAt ?? {}), [itemId]: now },
        deletedCustomIds: { ...(prev.deletedCustomIds ?? {}), [itemId]: now },
      }));
      markLocalMutation();
    },
    [markLocalMutation, setStorage]
  );

  const resetPantryToDefaults = useCallback(() => {
    const now = new Date().toISOString();
    setStorage((prev) => {
      const nextItemTs = { ...(prev.itemUpdatedAt ?? {}) };
      for (const id of prev.addedIds) {
        nextItemTs[id] = now;
      }
      for (const id of prev.removedDefaultIds) {
        nextItemTs[id] = now;
      }
      return {
        ...getDefaultPantryStorageState(),
        customItems: prev.customItems,
        updatedAt: now,
        itemUpdatedAt: nextItemTs,
        deletedCustomIds: prev.deletedCustomIds,
      };
    });
    markLocalMutation();
  }, [markLocalMutation, setStorage]);

  const syncNow = useCallback(
    async (options?: { forceFull?: boolean }): Promise<boolean> => {
      const activeConfig = syncConfigRef.current;
      if (!activeConfig) return false;

      if (!isBrowserOnline()) {
        setSyncStatus('offline');
        setSyncError(null);
        return false;
      }

      if (syncInFlightRef.current) {
        rerunRequestedRef.current = true;
        return false;
      }

      syncInFlightRef.current = true;
      setSyncStatus('syncing');
      setSyncError(null);

      try {
        const shouldIgnoreEtag = Boolean(
          options?.forceFull || activeConfig.pendingPush
        );
        const fetched = await fetchPantryGist(activeConfig, fetch, {
          ignoreEtag: shouldIgnoreEtag,
        });

        let nextEtag = fetched.etag;
        const latestLocalPantry = pantryByKitchenRef.current.remco;
        const latestLocalPins = pinnedStateRef.current;
        const latestLocalShopping = shoppingListByKitchenRef.current.remco;
        const latestLocalOverrides = recipeOverridesStateRef.current;
        const latestLocalCustomRecipes = customRecipesStateRef.current;
        const latestLocalMelanyPantry = pantryByKitchenRef.current.melany;
        const latestLocalMelanyShopping = shoppingListByKitchenRef.current.melany;

        const buildExtraKitchensPayload = (
          melanyPantry: PantryStorageState,
          melanyShopping: ShoppingListStorageState
        ): ExtraKitchensSyncPayload => ({
          [SECOND_KITCHEN_ID]: {
            pantry: melanyPantry,
            shoppingList: melanyShopping,
          },
        });

        if (fetched.notModified) {
          if (activeConfig.pendingPush) {
            const pushed = await updatePantryGist(
              activeConfig,
              latestLocalPantry,
              fetch,
              latestLocalPins,
              latestLocalShopping,
              latestLocalOverrides,
              buildExtraKitchensPayload(
                latestLocalMelanyPantry,
                latestLocalMelanyShopping
              ),
              latestLocalCustomRecipes
            );
            nextEtag = pushed.etag ?? nextEtag;
          }
        } else {
          const pantryMerge = mergePantryStates(latestLocalPantry, fetched.pantry);
          if (pantryMerge.changedLocally) {
            pantryByKitchenRef.current = {
              ...pantryByKitchenRef.current,
              remco: pantryMerge.merged,
            };
            setStorage(pantryMerge.merged, DEFAULT_KITCHEN_ID);
          }

          let nextPins = latestLocalPins;
          let pinsNeedPush = false;
          if (fetched.pins) {
            const pinsMerge = mergePinnedStates(latestLocalPins, fetched.pins);
            nextPins = pinsMerge.merged;
            pinsNeedPush = pinsMerge.needsRemotePush;
            if (pinsMerge.changedLocally) {
              pinnedStateRef.current = pinsMerge.merged;
              setPinnedState(pinsMerge.merged);
            }
          } else if (latestLocalPins.pinnedIds.length > 0) {
            // Bestaande Gist had nog geen pins-veld -> schrijf lokale pins mee
            pinsNeedPush = true;
          }

          let nextShopping = latestLocalShopping;
          let shoppingNeedsPush = false;
          if (fetched.shoppingList) {
            const shoppingMerge = mergeShoppingListStates(
              latestLocalShopping,
              fetched.shoppingList
            );
            nextShopping = shoppingMerge.merged;
            shoppingNeedsPush = shoppingMerge.needsRemotePush;
            if (shoppingMerge.changedLocally) {
              shoppingListByKitchenRef.current = {
                ...shoppingListByKitchenRef.current,
                remco: shoppingMerge.merged,
              };
              setShoppingListState(shoppingMerge.merged, DEFAULT_KITCHEN_ID);
            }
          } else if (
            latestLocalShopping.entries.length > 0 ||
            latestLocalShopping.customItems.length > 0
          ) {
            shoppingNeedsPush = true;
          }

          let nextOverrides = latestLocalOverrides;
          let overridesNeedPush = false;
          if (fetched.recipeOverrides) {
            const overridesMerge = mergeRecipeOverridesStates(
              latestLocalOverrides,
              fetched.recipeOverrides
            );
            const pruned = prunePublishedOverridesState(
              overridesMerge.merged,
              bundledBaseRecipes,
              new Date().toISOString()
            );
            nextOverrides = pruned.state;
            overridesNeedPush =
              overridesMerge.needsRemotePush || pruned.prunedIds.length > 0;
            if (overridesMerge.changedLocally || pruned.prunedIds.length > 0) {
              recipeOverridesStateRef.current = pruned.state;
              setRecipeOverridesState(pruned.state);
            }
          } else if (Object.keys(latestLocalOverrides.byRecipeId).length > 0) {
            overridesNeedPush = true;
          }

          let nextCustomRecipes = latestLocalCustomRecipes;
          let customRecipesNeedPush = false;
          if (fetched.customRecipes) {
            const customMerge = mergeCustomRecipesStates(
              latestLocalCustomRecipes,
              fetched.customRecipes
            );
            const prunedCustom = prunePublishedCustomRecipesState(
              customMerge.merged,
              bundledBaseRecipes,
              new Date().toISOString()
            );
            nextCustomRecipes = prunedCustom.state;
            customRecipesNeedPush =
              customMerge.needsRemotePush || prunedCustom.prunedIds.length > 0;
            if (customMerge.changedLocally || prunedCustom.prunedIds.length > 0) {
              customRecipesStateRef.current = prunedCustom.state;
              setCustomRecipesState(prunedCustom.state);
            }
          } else if (
            Object.keys(latestLocalCustomRecipes.byId).length > 0 ||
            Object.keys(latestLocalCustomRecipes.deletedIds ?? {}).length > 0
          ) {
            customRecipesNeedPush = true;
          }

          // Tweede keuken (Melany) — eigen voorraad & eigen boodschappenlijst
          const remoteMelany = fetched.kitchens?.[SECOND_KITCHEN_ID];
          let nextMelanyPantry = latestLocalMelanyPantry;
          let nextMelanyShopping = latestLocalMelanyShopping;
          let extraKitchensNeedPush = false;

          if (remoteMelany?.pantry) {
            const mPantryMerge = mergePantryStates(
              latestLocalMelanyPantry,
              remoteMelany.pantry
            );
            nextMelanyPantry = mPantryMerge.merged;
            if (mPantryMerge.needsRemotePush) extraKitchensNeedPush = true;
            if (mPantryMerge.changedLocally) {
              pantryByKitchenRef.current = {
                ...pantryByKitchenRef.current,
                melany: mPantryMerge.merged,
              };
              setStorage(mPantryMerge.merged, SECOND_KITCHEN_ID);
            }
          } else if (!isPantryAtDefaults(latestLocalMelanyPantry)) {
            extraKitchensNeedPush = true;
          }

          if (remoteMelany?.shoppingList) {
            const mShoppingMerge = mergeShoppingListStates(
              latestLocalMelanyShopping,
              remoteMelany.shoppingList
            );
            nextMelanyShopping = mShoppingMerge.merged;
            if (mShoppingMerge.needsRemotePush) extraKitchensNeedPush = true;
            if (mShoppingMerge.changedLocally) {
              shoppingListByKitchenRef.current = {
                ...shoppingListByKitchenRef.current,
                melany: mShoppingMerge.merged,
              };
              setShoppingListState(mShoppingMerge.merged, SECOND_KITCHEN_ID);
            }
          } else if (
            latestLocalMelanyShopping.entries.length > 0 ||
            latestLocalMelanyShopping.customItems.length > 0
          ) {
            extraKitchensNeedPush = true;
          }

          if (
            pantryMerge.needsRemotePush ||
            pinsNeedPush ||
            shoppingNeedsPush ||
            overridesNeedPush ||
            customRecipesNeedPush ||
            extraKitchensNeedPush ||
            activeConfig.pendingPush
          ) {
            const pantryToPush =
              pantryByKitchenRef.current.remco === pantryMerge.merged
                ? pantryMerge.merged
                : mergePantryStates(pantryByKitchenRef.current.remco, fetched.pantry)
                    .merged;
            const pinsToPush =
              pinnedStateRef.current !== nextPins
                ? fetched.pins
                  ? mergePinnedStates(pinnedStateRef.current, fetched.pins).merged
                  : pinnedStateRef.current
                : nextPins;
            const shoppingToPush =
              shoppingListByKitchenRef.current.remco !== nextShopping
                ? fetched.shoppingList
                  ? mergeShoppingListStates(
                      shoppingListByKitchenRef.current.remco,
                      fetched.shoppingList
                    ).merged
                  : shoppingListByKitchenRef.current.remco
                : nextShopping;
            const overridesToPush =
              recipeOverridesStateRef.current !== nextOverrides
                ? fetched.recipeOverrides
                  ? mergeRecipeOverridesStates(
                      recipeOverridesStateRef.current,
                      fetched.recipeOverrides
                    ).merged
                  : recipeOverridesStateRef.current
                : nextOverrides;
            const melanyPantryToPush =
              pantryByKitchenRef.current.melany !== nextMelanyPantry
                ? remoteMelany?.pantry
                  ? mergePantryStates(
                      pantryByKitchenRef.current.melany,
                      remoteMelany.pantry
                    ).merged
                  : pantryByKitchenRef.current.melany
                : nextMelanyPantry;
            const melanyShoppingToPush =
              shoppingListByKitchenRef.current.melany !== nextMelanyShopping
                ? remoteMelany?.shoppingList
                  ? mergeShoppingListStates(
                      shoppingListByKitchenRef.current.melany,
                      remoteMelany.shoppingList
                    ).merged
                  : shoppingListByKitchenRef.current.melany
                : nextMelanyShopping;

            const customRecipesToPush =
              customRecipesStateRef.current !== nextCustomRecipes
                ? fetched.customRecipes
                  ? mergeCustomRecipesStates(
                      customRecipesStateRef.current,
                      fetched.customRecipes
                    ).merged
                  : customRecipesStateRef.current
                : nextCustomRecipes;

            const pushed = await updatePantryGist(
              activeConfig,
              pantryToPush,
              fetch,
              pinsToPush,
              shoppingToPush,
              overridesToPush,
              buildExtraKitchensPayload(melanyPantryToPush, melanyShoppingToPush),
              customRecipesToPush
            );
            nextEtag = pushed.etag ?? nextEtag;
          }
        }

        const nowIso = new Date().toISOString();
        lastPullCompletedAtRef.current = Date.now();

        if (syncConfigRef.current?.gistId === activeConfig.gistId) {
          persistSyncConfig({
            ...syncConfigRef.current,
            etag: nextEtag,
            lastSyncedAt: nowIso,
            pendingPush: false,
          });
          setSyncStatus('synced');
          setSyncError(null);
        }
        return true;
      } catch (err) {
        const info = toSyncErrorInfo(err);
        if (info.code === 'network' || !isBrowserOnline()) {
          setSyncStatus('offline');
          setSyncError(null);
        } else {
          setSyncStatus('error');
          setSyncError(info);
        }
        return false;
      } finally {
        syncInFlightRef.current = false;
        if (rerunRequestedRef.current && syncConfigRef.current && isBrowserOnline()) {
          rerunRequestedRef.current = false;
          void syncNow();
        }
      }
    },
    [bundledBaseRecipes, persistSyncConfig, setStorage, setShoppingListState]
  );

  const connectNewGist = useCallback(
    async (token: string): Promise<void> => {
      const cleanToken = token.trim();
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const now = new Date().toISOString();
        const pantrySnapshot: PantryStorageState = {
          ...pantryByKitchenRef.current.remco,
          updatedAt: pantryByKitchenRef.current.remco.updatedAt ?? now,
        };
        const pinsSnapshot: PinnedRecipesState = {
          ...pinnedStateRef.current,
          updatedAt: pinnedStateRef.current.updatedAt ?? now,
        };
        const shoppingSnapshot: ShoppingListStorageState = {
          ...shoppingListByKitchenRef.current.remco,
          updatedAt: shoppingListByKitchenRef.current.remco.updatedAt ?? now,
        };
        const overridesSnapshot: RecipeOverridesState = {
          ...recipeOverridesStateRef.current,
          updatedAt: recipeOverridesStateRef.current.updatedAt ?? now,
        };
        const extraKitchensSnapshot: ExtraKitchensSyncPayload = {
          [SECOND_KITCHEN_ID]: {
            pantry: {
              ...pantryByKitchenRef.current.melany,
              updatedAt: pantryByKitchenRef.current.melany.updatedAt ?? now,
            },
            shoppingList: {
              ...shoppingListByKitchenRef.current.melany,
              updatedAt: shoppingListByKitchenRef.current.melany.updatedAt ?? now,
            },
          },
        };
        const created = await createPantryGist(
          cleanToken,
          pantrySnapshot,
          fetch,
          pinsSnapshot,
          shoppingSnapshot,
          overridesSnapshot,
          extraKitchensSnapshot,
          customRecipesStateRef.current
        );
        const nextConfig: GistSyncConfig = {
          version: 1,
          gistId: created.gistId,
          token: cleanToken,
          etag: created.etag,
          lastSyncedAt: now,
          pendingPush: false,
        };
        persistSyncConfig(nextConfig);
        lastPullCompletedAtRef.current = Date.now();
        setSyncStatus('synced');
        setSyncError(null);
      } catch (err) {
        const info = toSyncErrorInfo(err);
        setSyncStatus(syncConfigRef.current ? 'error' : 'unconfigured');
        setSyncError(info);
        throw err;
      }
    },
    [persistSyncConfig]
  );

  const connectExistingGist = useCallback(
    async (gistIdInput: string, token: string): Promise<void> => {
      const cleanGistId = extractGistId(gistIdInput);
      const cleanToken = token.trim();
      if (!cleanGistId) {
        const err = new GistSyncError(
          'not_found',
          'Ongeldig Gist-ID of Gist-URL. Plak het ID (bijv. a1b2c3d4...) of de volledige gist.github.com-link.'
        );
        setSyncError(toSyncErrorInfo(err));
        throw err;
      }
      if (!cleanToken) {
        const err = new GistSyncError('unauthorized', 'Vul eerst een GitHub-token in.', {
          needsTokenRefresh: true,
        });
        setSyncError(toSyncErrorInfo(err));
        throw err;
      }

      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const fetched = await fetchPantryGist(
          { gistId: cleanGistId, token: cleanToken, etag: null },
          fetch,
          { ignoreEtag: true }
        );

        let nextEtag = fetched.etag;
        if (!fetched.notModified) {
          const pantryMerge = mergePantryStates(
            pantryByKitchenRef.current.remco,
            fetched.pantry
          );
          if (pantryMerge.changedLocally) {
            pantryByKitchenRef.current = {
              ...pantryByKitchenRef.current,
              remco: pantryMerge.merged,
            };
            setStorage(pantryMerge.merged, DEFAULT_KITCHEN_ID);
          }

          let mergedPins = pinnedStateRef.current;
          let pinsNeedPush = false;
          if (fetched.pins) {
            const pinsMerge = mergePinnedStates(
              pinnedStateRef.current,
              fetched.pins
            );
            mergedPins = pinsMerge.merged;
            pinsNeedPush = pinsMerge.needsRemotePush;
            if (pinsMerge.changedLocally) {
              pinnedStateRef.current = pinsMerge.merged;
              setPinnedState(pinsMerge.merged);
            }
          } else if (pinnedStateRef.current.pinnedIds.length > 0) {
            pinsNeedPush = true;
          }

          let mergedShopping = shoppingListByKitchenRef.current.remco;
          let shoppingNeedsPush = false;
          if (fetched.shoppingList) {
            const shoppingMerge = mergeShoppingListStates(
              shoppingListByKitchenRef.current.remco,
              fetched.shoppingList
            );
            mergedShopping = shoppingMerge.merged;
            shoppingNeedsPush = shoppingMerge.needsRemotePush;
            if (shoppingMerge.changedLocally) {
              shoppingListByKitchenRef.current = {
                ...shoppingListByKitchenRef.current,
                remco: shoppingMerge.merged,
              };
              setShoppingListState(shoppingMerge.merged, DEFAULT_KITCHEN_ID);
            }
          } else if (
            shoppingListByKitchenRef.current.remco.entries.length > 0 ||
            shoppingListByKitchenRef.current.remco.customItems.length > 0
          ) {
            shoppingNeedsPush = true;
          }

          let mergedOverrides = recipeOverridesStateRef.current;
          let overridesNeedPush = false;
          if (fetched.recipeOverrides) {
            const overridesMerge = mergeRecipeOverridesStates(
              recipeOverridesStateRef.current,
              fetched.recipeOverrides
            );
            const pruned = prunePublishedOverridesState(
              overridesMerge.merged,
              bundledBaseRecipes,
              new Date().toISOString()
            );
            mergedOverrides = pruned.state;
            overridesNeedPush =
              overridesMerge.needsRemotePush || pruned.prunedIds.length > 0;
            if (overridesMerge.changedLocally || pruned.prunedIds.length > 0) {
              recipeOverridesStateRef.current = pruned.state;
              setRecipeOverridesState(pruned.state);
            }
          } else if (Object.keys(recipeOverridesStateRef.current.byRecipeId).length > 0) {
            overridesNeedPush = true;
          }

          let mergedCustomRecipes = customRecipesStateRef.current;
          let customRecipesNeedPush = false;
          if (fetched.customRecipes) {
            const customMerge = mergeCustomRecipesStates(
              customRecipesStateRef.current,
              fetched.customRecipes
            );
            const prunedCustom = prunePublishedCustomRecipesState(
              customMerge.merged,
              bundledBaseRecipes,
              new Date().toISOString()
            );
            mergedCustomRecipes = prunedCustom.state;
            customRecipesNeedPush =
              customMerge.needsRemotePush || prunedCustom.prunedIds.length > 0;
            if (customMerge.changedLocally || prunedCustom.prunedIds.length > 0) {
              customRecipesStateRef.current = prunedCustom.state;
              setCustomRecipesState(prunedCustom.state);
            }
          } else if (Object.keys(customRecipesStateRef.current.byId).length > 0) {
            customRecipesNeedPush = true;
          }

          const remoteMelany = fetched.kitchens?.[SECOND_KITCHEN_ID];
          let mergedMelanyPantry = pantryByKitchenRef.current.melany;
          let mergedMelanyShopping = shoppingListByKitchenRef.current.melany;
          let extraKitchensNeedPush = false;

          if (remoteMelany?.pantry) {
            const mPantryMerge = mergePantryStates(
              pantryByKitchenRef.current.melany,
              remoteMelany.pantry
            );
            mergedMelanyPantry = mPantryMerge.merged;
            if (mPantryMerge.needsRemotePush) extraKitchensNeedPush = true;
            if (mPantryMerge.changedLocally) {
              pantryByKitchenRef.current = {
                ...pantryByKitchenRef.current,
                melany: mPantryMerge.merged,
              };
              setStorage(mPantryMerge.merged, SECOND_KITCHEN_ID);
            }
          } else if (!isPantryAtDefaults(pantryByKitchenRef.current.melany)) {
            extraKitchensNeedPush = true;
          }

          if (remoteMelany?.shoppingList) {
            const mShoppingMerge = mergeShoppingListStates(
              shoppingListByKitchenRef.current.melany,
              remoteMelany.shoppingList
            );
            mergedMelanyShopping = mShoppingMerge.merged;
            if (mShoppingMerge.needsRemotePush) extraKitchensNeedPush = true;
            if (mShoppingMerge.changedLocally) {
              shoppingListByKitchenRef.current = {
                ...shoppingListByKitchenRef.current,
                melany: mShoppingMerge.merged,
              };
              setShoppingListState(mShoppingMerge.merged, SECOND_KITCHEN_ID);
            }
          } else if (
            shoppingListByKitchenRef.current.melany.entries.length > 0 ||
            shoppingListByKitchenRef.current.melany.customItems.length > 0
          ) {
            extraKitchensNeedPush = true;
          }

          if (
            pantryMerge.needsRemotePush ||
            pinsNeedPush ||
            shoppingNeedsPush ||
            overridesNeedPush ||
            customRecipesNeedPush ||
            extraKitchensNeedPush
          ) {
            const pushed = await updatePantryGist(
              { gistId: cleanGistId, token: cleanToken },
              pantryMerge.merged,
              fetch,
              mergedPins,
              mergedShopping,
              mergedOverrides,
              {
                [SECOND_KITCHEN_ID]: {
                  pantry: mergedMelanyPantry,
                  shoppingList: mergedMelanyShopping,
                },
              },
              mergedCustomRecipes
            );
            nextEtag = pushed.etag ?? nextEtag;
          }
        }

        const now = new Date().toISOString();
        persistSyncConfig({
          version: 1,
          gistId: cleanGistId,
          token: cleanToken,
          etag: nextEtag,
          lastSyncedAt: now,
          pendingPush: false,
        });
        lastPullCompletedAtRef.current = Date.now();
        setSyncStatus('synced');
        setSyncError(null);
      } catch (err) {
        const info = toSyncErrorInfo(err);
        setSyncStatus(syncConfigRef.current ? 'error' : 'unconfigured');
        setSyncError(info);
        throw err;
      }
    },
    [bundledBaseRecipes, persistSyncConfig, setStorage, setShoppingListState]
  );

  const updateSyncToken = useCallback(
    async (newToken: string): Promise<void> => {
      const current = syncConfigRef.current;
      if (!current) return;
      await connectExistingGist(current.gistId, newToken);
    },
    [connectExistingGist]
  );

  const disconnectSync = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    persistSyncConfig(null);
    setSyncStatus('unconfigured');
    setSyncError(null);
  }, [persistSyncConfig]);

  const acceptPendingPairing = useCallback(async () => {
    if (!pendingPairing) return;
    if (pendingPairing.gistId && pendingPairing.token) {
      await connectExistingGist(pendingPairing.gistId, pendingPairing.token);
    }
    if (pendingPairing.aiApiKey || pendingPairing.repoWriteToken) {
      const existing = aiConfigRef.current;
      updateAiConfig({
        version: 1,
        geminiApiKey: pendingPairing.aiApiKey ?? existing?.geminiApiKey ?? '',
        model: sanitizeModelName(
          pendingPairing.aiModel ?? existing?.model ?? DEFAULT_AI_MODEL
        ),
        ...(pendingPairing.repoWriteToken ?? existing?.repoWriteToken
          ? {
              repoWriteToken:
                pendingPairing.repoWriteToken ?? existing?.repoWriteToken,
            }
          : {}),
      });
    }
    setPendingPairing(null);
  }, [pendingPairing, connectExistingGist, updateAiConfig]);

  const dismissPendingPairing = useCallback(() => {
    setPendingPairing(null);
  }, []);

  useEffect(() => {
    const handleHashChange = () => {
      const parsed = parseSyncPairingHash(window.location.hash);
      if (parsed) {
        clearSyncPairingHashFromUrl();
        setPendingPairing(parsed);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  useEffect(() => {
    if (syncConfigRef.current) {
      void syncNow();
    }
  }, [syncNow]);

  useEffect(() => {
    if (localMutationVersion === 0) return;
    if (!syncConfigRef.current) return;

    if (!isBrowserOnline()) {
      setSyncStatus('offline');
      return;
    }

    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = window.setTimeout(() => {
      debounceTimerRef.current = null;
      void syncNow();
    }, AUTO_PUSH_DEBOUNCE_MS);

    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
    };
  }, [localMutationVersion, syncNow]);

  useEffect(() => {
    const handleOnline = () => {
      if (syncConfigRef.current) {
        void syncNow();
      }
    };

    const handleOffline = () => {
      if (syncConfigRef.current) {
        setSyncStatus('offline');
      }
    };

    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        syncConfigRef.current &&
        isBrowserOnline()
      ) {
        const elapsed = Date.now() - lastPullCompletedAtRef.current;
        if (syncConfigRef.current.pendingPush || elapsed >= AUTO_PULL_COOLDOWN_MS) {
          void syncNow();
        }
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [syncNow]);

  const openPantryDrawer = useCallback(
    (options?: OpenPantryDrawerOptions) => {
      const requested = options?.initialFilter ?? 'all';
      const nextFilter: PantryDrawerFilter =
        requested === 'recipe' && activeRecipeContext?.pantryIds.length
          ? 'recipe'
          : requested === 'recipe'
          ? 'all'
          : requested;
      setDrawerFilter(nextFilter);
      setDrawerView(options?.initialView ?? 'list');
      returnFocusRefHolder.current = options?.returnFocusRef;
      setIsDrawerOpen(true);

      if (syncConfigRef.current && isBrowserOnline()) {
        const elapsed = Date.now() - lastPullCompletedAtRef.current;
        if (syncConfigRef.current.pendingPush || elapsed >= AUTO_PULL_COOLDOWN_MS) {
          void syncNow();
        }
      }
    },
    [activeRecipeContext, syncNow]
  );

  const closePantryDrawer = useCallback(() => {
    setIsDrawerOpen(false);
    if (syncConfigRef.current?.pendingPush && isBrowserOnline()) {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      void syncNow();
    }
  }, [syncNow]);

  const openRecipeCoach = useCallback((options?: OpenRecipeCoachOptions) => {
    setCoachOptions(options ?? null);
    coachReturnFocusRefHolder.current = options?.returnFocusRef;
    setIsCoachOpen(true);
  }, []);

  const closeRecipeCoach = useCallback(() => {
    setIsCoachOpen(false);
  }, []);

  const value = useMemo<PantryContextValue>(
    () => ({
      baseRecipes,
      effectiveRecipes,
      customRecipesState,
      customRecipeCount,
      isCustomRecipe,
      getCustomRecipeEntry,
      isCustomRecipePendingPublish,
      addCustomRecipe,
      deleteCustomRecipe,
      getBaseRecipeById,
      getEffectiveRecipeById,
      recipeOverridesState,
      getRecipeOverrideEntry,
      hasRecipeDraftChanges,
      applyRecipeProposalOverride,
      addRecipeCookingNote,
      removeRecipeCookingNote,
      setRecipeCategoryOverride,
      resetRecipeBodyOverride,
      publishRecipeOverrideToGitHub,
      lastRecipeOverrideUndo: recipeOverrideUndoRecord
        ? {
            id: recipeOverrideUndoRecord.id,
            recipeId: recipeOverrideUndoRecord.recipeId,
            summary: recipeOverrideUndoRecord.summary,
          }
        : null,
      undoLastRecipeOverrideAction,
      aiConfig,
      isAiConfigured: Boolean(aiConfig?.geminiApiKey?.trim()),
      canPublishToGitHub: Boolean(aiConfig?.repoWriteToken?.trim()),
      updateAiConfig,
      kitchens: KITCHENS,
      activeKitchenId,
      activeKitchen,
      setActiveKitchenId,
      catalog,
      storage,
      activePantryIds,
      activeCount: activePantryIds.size,
      isDefault,
      togglePantryItem,
      addCustomPantryItem,
      removeCustomPantryItem,
      resetPantryToDefaults,
      pinnedIds,
      pinnedIdSet,
      pinnedConfigs,
      isRecipePinned,
      getPinnedConfig,
      isExactPinConfigMatch,
      togglePinRecipe,
      shoppingListState,
      shoppingList,
      shoppingListEntryCount,
      shoppingListBadgeCount,
      isRecipeOnShoppingList,
      getShoppingListEntry,
      upsertShoppingEntry,
      removeShoppingEntry,
      toggleRecipeOnShoppingList,
      updateShoppingEntryPersonen,
      updateShoppingEntryVariant,
      addPinnedRecipesToShoppingList,
      addCustomShoppingItem,
      removeCustomShoppingItem,
      toggleCheckedShoppingItem,
      toggleForceBuyShoppingItem,
      clearCheckedShoppingItems,
      clearEntireShoppingList,
      canUndoClearShoppingList: Boolean(
        clearedShoppingSnapshot &&
          clearedShoppingSnapshot.kitchenId === activeKitchenId
      ),
      undoClearShoppingList,
      completeShoppingToPantry,
      applyPostCookPantryUpdate,
      addRecipeCheckedToPantry,
      lastPantryCycleUndo:
        pantryCycleUndoRecord &&
        pantryCycleUndoRecord.kitchenId === activeKitchenId
          ? {
              id: pantryCycleUndoRecord.id,
              kind: pantryCycleUndoRecord.kind,
              summary: pantryCycleUndoRecord.summary,
            }
          : null,
      undoLastPantryCycleAction,
      dismissPantryCycleUndo,
      isDrawerOpen,
      drawerView,
      setDrawerView,
      drawerFilter,
      setDrawerFilter,
      drawerReturnFocusRef: returnFocusRefHolder.current,
      activeRecipeContext,
      setActiveRecipeContext,
      openPantryDrawer,
      closePantryDrawer,
      isCoachOpen,
      coachOptions,
      coachReturnFocusRef: coachReturnFocusRefHolder.current,
      openRecipeCoach,
      closeRecipeCoach,
      syncConfig,
      syncStatus,
      syncError,
      pendingPairing,
      syncNow,
      connectNewGist,
      connectExistingGist,
      updateSyncToken,
      disconnectSync,
      acceptPendingPairing,
      dismissPendingPairing,
    }),
    [
      baseRecipes,
      effectiveRecipes,
      customRecipesState,
      customRecipeCount,
      isCustomRecipe,
      getCustomRecipeEntry,
      isCustomRecipePendingPublish,
      addCustomRecipe,
      deleteCustomRecipe,
      getBaseRecipeById,
      getEffectiveRecipeById,
      recipeOverridesState,
      getRecipeOverrideEntry,
      hasRecipeDraftChanges,
      applyRecipeProposalOverride,
      addRecipeCookingNote,
      removeRecipeCookingNote,
      setRecipeCategoryOverride,
      resetRecipeBodyOverride,
      publishRecipeOverrideToGitHub,
      recipeOverrideUndoRecord,
      undoLastRecipeOverrideAction,
      aiConfig,
      updateAiConfig,
      activeKitchenId,
      activeKitchen,
      setActiveKitchenId,
      catalog,
      storage,
      activePantryIds,
      isDefault,
      togglePantryItem,
      addCustomPantryItem,
      removeCustomPantryItem,
      resetPantryToDefaults,
      pinnedIds,
      pinnedIdSet,
      pinnedConfigs,
      isRecipePinned,
      getPinnedConfig,
      isExactPinConfigMatch,
      togglePinRecipe,
      shoppingListState,
      shoppingList,
      shoppingListEntryCount,
      shoppingListBadgeCount,
      isRecipeOnShoppingList,
      getShoppingListEntry,
      upsertShoppingEntry,
      removeShoppingEntry,
      toggleRecipeOnShoppingList,
      updateShoppingEntryPersonen,
      updateShoppingEntryVariant,
      addPinnedRecipesToShoppingList,
      addCustomShoppingItem,
      removeCustomShoppingItem,
      toggleCheckedShoppingItem,
      toggleForceBuyShoppingItem,
      clearCheckedShoppingItems,
      clearEntireShoppingList,
      clearedShoppingSnapshot,
      undoClearShoppingList,
      completeShoppingToPantry,
      applyPostCookPantryUpdate,
      addRecipeCheckedToPantry,
      pantryCycleUndoRecord,
      undoLastPantryCycleAction,
      dismissPantryCycleUndo,
      isDrawerOpen,
      drawerView,
      drawerFilter,
      activeRecipeContext,
      openPantryDrawer,
      closePantryDrawer,
      isCoachOpen,
      coachOptions,
      openRecipeCoach,
      closeRecipeCoach,
      syncConfig,
      syncStatus,
      syncError,
      pendingPairing,
      syncNow,
      connectNewGist,
      connectExistingGist,
      updateSyncToken,
      disconnectSync,
      acceptPendingPairing,
      dismissPendingPairing,
    ]
  );

  return (
    <PantryContext.Provider value={value}>{children}</PantryContext.Provider>
  );
}

export function usePantry(): PantryContextValue {
  const ctx = useContext(PantryContext);
  if (!ctx) {
    throw new Error('usePantry moet binnen PantryProvider worden gebruikt.');
  }
  return ctx;
}
