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
import { Recipe, SupermarketSection } from '../types/recipe';
import {
  clearSyncConfig,
  clearSyncPairingHashFromUrl,
  createPantryGist,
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
import {
  buildPantryCatalogIndex,
  computeActivePantryIds,
  CustomPantryItem,
  getDefaultPantryStorageState,
  isPantryAtDefaults,
  loadPantryStorageState,
  normalizeIngredientName,
  PantryCatalogIndex,
  PantryStorageState,
  savePantryStorageState,
  slugifyPantryLabel,
} from '../utils/pantry';
import {
  loadPinnedRecipesState,
  mergePinnedStates,
  PinnedRecipesState,
  savePinnedRecipesState,
  togglePinnedRecipeState,
} from '../utils/pins';
import {
  addCustomShoppingItemState,
  buildShoppingList,
  BuiltShoppingList,
  clearCheckedShoppingItemsState,
  clearEntireShoppingListState,
  loadShoppingListState,
  mergeShoppingListStates,
  removeCustomShoppingItemState,
  removeShoppingEntryState,
  restoreShoppingListSnapshotState,
  saveShoppingListState,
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
export type PantryDrawerView = 'list' | 'sync';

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

export interface SyncErrorInfo {
  code: GistSyncErrorCode;
  message: string;
  needsTokenRefresh: boolean;
}

export interface PantryContextValue {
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
  // Vastgezette recepten (lokaal + automatisch meegesynct via GitHub Gist)
  pinnedIds: string[];
  pinnedIdSet: ReadonlySet<string>;
  isRecipePinned: (recipeId: string) => boolean;
  togglePinRecipe: (recipeId: string) => void;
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
    variantId?: string | null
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
  const allRecipes = useMemo(() => getAllRecipes(), []);
  const validRecipeIds = useMemo(
    () => new Set(allRecipes.map((recipe) => recipe.id)),
    [allRecipes]
  );

  const [storage, setStorage] = useState<PantryStorageState>(() =>
    loadPantryStorageState()
  );
  const [pinnedState, setPinnedState] = useState<PinnedRecipesState>(() =>
    loadPinnedRecipesState()
  );
  const [shoppingListState, setShoppingListState] =
    useState<ShoppingListStorageState>(() => loadShoppingListState());
  const [clearedShoppingSnapshot, setClearedShoppingSnapshot] =
    useState<ShoppingListStorageState | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerView, setDrawerView] = useState<PantryDrawerView>('list');
  const [drawerFilter, setDrawerFilter] = useState<PantryDrawerFilter>('all');
  const [activeRecipeContext, setActiveRecipeContext] =
    useState<ActiveRecipePantryContext | null>(null);
  const returnFocusRefHolder = useRef<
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

  const storageRef = useRef(storage);
  storageRef.current = storage;

  const pinnedStateRef = useRef(pinnedState);
  pinnedStateRef.current = pinnedState;

  const shoppingListStateRef = useRef(shoppingListState);
  shoppingListStateRef.current = shoppingListState;

  const syncConfigRef = useRef(syncConfig);
  syncConfigRef.current = syncConfig;

  const syncInFlightRef = useRef(false);
  const rerunRequestedRef = useRef(false);
  const lastPullCompletedAtRef = useRef(0);
  const debounceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    savePantryStorageState(storage);
  }, [storage]);

  useEffect(() => {
    savePinnedRecipesState(pinnedState);
  }, [pinnedState]);

  useEffect(() => {
    saveShoppingListState(shoppingListState);
  }, [shoppingListState]);

  const persistSyncConfig = useCallback((next: GistSyncConfig | null) => {
    syncConfigRef.current = next;
    setSyncConfig(next);
    if (next) {
      saveSyncConfig(next);
    } else {
      clearSyncConfig();
    }
  }, []);

  const markLocalMutation = useCallback(() => {
    setLocalMutationVersion((v) => v + 1);
    const current = syncConfigRef.current;
    if (current && !current.pendingPush) {
      persistSyncConfig({ ...current, pendingPush: true });
    }
  }, [persistSyncConfig]);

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

  const isRecipePinned = useCallback(
    (recipeId: string) => pinnedIdSet.has(recipeId),
    [pinnedIdSet]
  );

  const togglePinRecipe = useCallback(
    (recipeId: string) => {
      if (!validRecipeIds.has(recipeId)) return;
      const now = new Date().toISOString();
      setPinnedState((prev) => togglePinnedRecipeState(prev, recipeId, now));
      markLocalMutation();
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
    [validRecipeIds, markLocalMutation]
  );

  const removeShoppingEntry = useCallback(
    (entryId: string) => {
      const now = new Date().toISOString();
      setShoppingListState((prev) => removeShoppingEntryState(prev, entryId, now));
      markLocalMutation();
    },
    [markLocalMutation]
  );

  const toggleRecipeOnShoppingList = useCallback(
    (recipe: Recipe, variantId?: string | null): boolean => {
      const now = new Date().toISOString();
      const exists = shoppingListStateRef.current.entries.some(
        (e) => e.id === recipe.id
      );
      if (exists) {
        setShoppingListState((prev) =>
          removeShoppingEntryState(prev, recipe.id, now)
        );
        markLocalMutation();
        return false;
      }
      setClearedShoppingSnapshot(null);
      setShoppingListState((prev) =>
        upsertShoppingEntryState(
          prev,
          {
            recipeId: recipe.id,
            variantId: variantId ?? undefined,
            addonIds: [],
            personen: recipe.basisPersonen,
          },
          now
        )
      );
      markLocalMutation();
      return true;
    },
    [markLocalMutation]
  );

  const updateShoppingEntryPersonen = useCallback(
    (entryId: string, personen: number) => {
      const now = new Date().toISOString();
      setShoppingListState((prev) =>
        updateShoppingEntryPersonenState(prev, entryId, personen, now)
      );
      markLocalMutation();
    },
    [markLocalMutation]
  );

  const updateShoppingEntryVariant = useCallback(
    (entryId: string, variantId: string | null | undefined) => {
      const now = new Date().toISOString();
      setShoppingListState((prev) =>
        updateShoppingEntryVariantState(prev, entryId, variantId, now)
      );
      markLocalMutation();
    },
    [markLocalMutation]
  );

  const addPinnedRecipesToShoppingList = useCallback((): number => {
    const recipeById = new Map(allRecipes.map((r) => [r.id, r]));
    const existingIds = new Set(
      shoppingListStateRef.current.entries.map((e) => e.recipeId)
    );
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
        next = upsertShoppingEntryState(
          next,
          {
            recipeId: recipe.id,
            addonIds: [],
            personen: recipe.basisPersonen,
          },
          now
        );
      }
      return next;
    });
    markLocalMutation();
    return toAdd.length;
  }, [allRecipes, pinnedIds, markLocalMutation]);

  const addCustomShoppingItem = useCallback(
    (label: string, afdeling: ShoppingListSection) => {
      const now = new Date().toISOString();
      const result = addCustomShoppingItemState(
        shoppingListStateRef.current,
        label,
        afdeling,
        now
      );
      if (!result) return null;
      setClearedShoppingSnapshot(null);
      setShoppingListState(result.state);
      markLocalMutation();
      return { itemId: result.itemId };
    },
    [markLocalMutation]
  );

  const removeCustomShoppingItem = useCallback(
    (itemId: string) => {
      const now = new Date().toISOString();
      setShoppingListState((prev) =>
        removeCustomShoppingItemState(prev, itemId, now)
      );
      markLocalMutation();
    },
    [markLocalMutation]
  );

  const toggleCheckedShoppingItem = useCallback(
    (itemKey: string, quantitySignature: string) => {
      const now = new Date().toISOString();
      setShoppingListState((prev) =>
        toggleCheckedShoppingItemState(prev, itemKey, quantitySignature, now)
      );
      markLocalMutation();
    },
    [markLocalMutation]
  );

  const toggleForceBuyShoppingItem = useCallback(
    (itemKey: string) => {
      const now = new Date().toISOString();
      setShoppingListState((prev) =>
        toggleForceBuyShoppingItemState(prev, itemKey, now)
      );
      markLocalMutation();
    },
    [markLocalMutation]
  );

  const clearCheckedShoppingItems = useCallback(() => {
    const now = new Date().toISOString();
    setShoppingListState((prev) => clearCheckedShoppingItemsState(prev, now));
    markLocalMutation();
  }, [markLocalMutation]);

  const clearEntireShoppingList = useCallback(() => {
    const current = shoppingListStateRef.current;
    if (current.entries.length === 0 && current.customItems.length === 0) return;
    setClearedShoppingSnapshot(current);
    const now = new Date().toISOString();
    setShoppingListState((prev) => clearEntireShoppingListState(prev, now));
    markLocalMutation();
  }, [markLocalMutation]);

  const undoClearShoppingList = useCallback(() => {
    if (!clearedShoppingSnapshot) return;
    const snapshot = clearedShoppingSnapshot;
    const now = new Date().toISOString();
    setClearedShoppingSnapshot(null);
    setShoppingListState((prev) =>
      restoreShoppingListSnapshotState(prev, snapshot, now)
    );
    markLocalMutation();
  }, [clearedShoppingSnapshot, markLocalMutation]);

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
    [catalog, markLocalMutation]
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
    [catalog, markLocalMutation]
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
    [markLocalMutation]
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
  }, [markLocalMutation]);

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
        const latestLocalPantry = storageRef.current;
        const latestLocalPins = pinnedStateRef.current;
        const latestLocalShopping = shoppingListStateRef.current;

        if (fetched.notModified) {
          if (activeConfig.pendingPush) {
            const pushed = await updatePantryGist(
              activeConfig,
              latestLocalPantry,
              fetch,
              latestLocalPins,
              latestLocalShopping
            );
            nextEtag = pushed.etag ?? nextEtag;
          }
        } else {
          const pantryMerge = mergePantryStates(latestLocalPantry, fetched.pantry);
          if (pantryMerge.changedLocally) {
            storageRef.current = pantryMerge.merged;
            setStorage(pantryMerge.merged);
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
              shoppingListStateRef.current = shoppingMerge.merged;
              setShoppingListState(shoppingMerge.merged);
            }
          } else if (
            latestLocalShopping.entries.length > 0 ||
            latestLocalShopping.customItems.length > 0
          ) {
            shoppingNeedsPush = true;
          }

          if (
            pantryMerge.needsRemotePush ||
            pinsNeedPush ||
            shoppingNeedsPush ||
            activeConfig.pendingPush
          ) {
            const pantryToPush =
              storageRef.current === pantryMerge.merged
                ? pantryMerge.merged
                : mergePantryStates(storageRef.current, fetched.pantry).merged;
            const pinsToPush =
              fetched.pins && pinnedStateRef.current !== nextPins
                ? mergePinnedStates(pinnedStateRef.current, fetched.pins).merged
                : nextPins;
            const shoppingToPush =
              fetched.shoppingList && shoppingListStateRef.current !== nextShopping
                ? mergeShoppingListStates(
                    shoppingListStateRef.current,
                    fetched.shoppingList
                  ).merged
                : nextShopping;
            const pushed = await updatePantryGist(
              activeConfig,
              pantryToPush,
              fetch,
              pinsToPush,
              shoppingToPush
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
    [persistSyncConfig]
  );

  const connectNewGist = useCallback(
    async (token: string): Promise<void> => {
      const cleanToken = token.trim();
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const now = new Date().toISOString();
        const pantrySnapshot: PantryStorageState = {
          ...storageRef.current,
          updatedAt: storageRef.current.updatedAt ?? now,
        };
        const pinsSnapshot: PinnedRecipesState = {
          ...pinnedStateRef.current,
          updatedAt: pinnedStateRef.current.updatedAt ?? now,
        };
        const shoppingSnapshot: ShoppingListStorageState = {
          ...shoppingListStateRef.current,
          updatedAt: shoppingListStateRef.current.updatedAt ?? now,
        };
        const created = await createPantryGist(
          cleanToken,
          pantrySnapshot,
          fetch,
          pinsSnapshot,
          shoppingSnapshot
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
          const pantryMerge = mergePantryStates(storageRef.current, fetched.pantry);
          if (pantryMerge.changedLocally) {
            storageRef.current = pantryMerge.merged;
            setStorage(pantryMerge.merged);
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

          let mergedShopping = shoppingListStateRef.current;
          let shoppingNeedsPush = false;
          if (fetched.shoppingList) {
            const shoppingMerge = mergeShoppingListStates(
              shoppingListStateRef.current,
              fetched.shoppingList
            );
            mergedShopping = shoppingMerge.merged;
            shoppingNeedsPush = shoppingMerge.needsRemotePush;
            if (shoppingMerge.changedLocally) {
              shoppingListStateRef.current = shoppingMerge.merged;
              setShoppingListState(shoppingMerge.merged);
            }
          } else if (
            shoppingListStateRef.current.entries.length > 0 ||
            shoppingListStateRef.current.customItems.length > 0
          ) {
            shoppingNeedsPush = true;
          }

          if (
            pantryMerge.needsRemotePush ||
            pinsNeedPush ||
            shoppingNeedsPush
          ) {
            const pushed = await updatePantryGist(
              { gistId: cleanGistId, token: cleanToken },
              pantryMerge.merged,
              fetch,
              mergedPins,
              mergedShopping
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
    [persistSyncConfig]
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
    await connectExistingGist(pendingPairing.gistId, pendingPairing.token);
    setPendingPairing(null);
  }, [pendingPairing, connectExistingGist]);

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

  const value = useMemo<PantryContextValue>(
    () => ({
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
      isRecipePinned,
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
      canUndoClearShoppingList: Boolean(clearedShoppingSnapshot),
      undoClearShoppingList,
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
      isRecipePinned,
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
      isDrawerOpen,
      drawerView,
      drawerFilter,
      activeRecipeContext,
      openPantryDrawer,
      closePantryDrawer,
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
