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
import { SupermarketSection } from '../types/recipe';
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

export type PantryDrawerFilter = 'all' | 'in' | 'out' | 'recipe';

export interface ActiveRecipePantryContext {
  title: string;
  pantryIds: string[];
}

export interface OpenPantryDrawerOptions {
  initialFilter?: PantryDrawerFilter;
  returnFocusRef?: React.RefObject<HTMLButtonElement | null>;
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
  // Drawer control + context van huidige receptpagina
  isDrawerOpen: boolean;
  drawerFilter: PantryDrawerFilter;
  setDrawerFilter: (filter: PantryDrawerFilter) => void;
  drawerReturnFocusRef: React.RefObject<HTMLButtonElement | null> | undefined;
  activeRecipeContext: ActiveRecipePantryContext | null;
  setActiveRecipeContext: (ctx: ActiveRecipePantryContext | null) => void;
  openPantryDrawer: (options?: OpenPantryDrawerOptions) => void;
  closePantryDrawer: () => void;
}

const PantryContext = createContext<PantryContextValue | null>(null);

export function PantryProvider({ children }: { children: ReactNode }) {
  const allRecipes = useMemo(() => getAllRecipes(), []);
  const [storage, setStorage] = useState<PantryStorageState>(() =>
    loadPantryStorageState()
  );
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [drawerFilter, setDrawerFilter] = useState<PantryDrawerFilter>('all');
  const [activeRecipeContext, setActiveRecipeContext] =
    useState<ActiveRecipePantryContext | null>(null);
  const returnFocusRefHolder = useRef<
    React.RefObject<HTMLButtonElement | null> | undefined
  >(undefined);

  useEffect(() => {
    savePantryStorageState(storage);
  }, [storage]);

  const catalog = useMemo(
    () => buildPantryCatalogIndex(allRecipes, storage.customItems),
    [allRecipes, storage.customItems]
  );

  const activePantryIds = useMemo(
    () => computeActivePantryIds(catalog, storage),
    [catalog, storage]
  );

  const isDefault = useMemo(() => isPantryAtDefaults(storage), [storage]);

  const togglePantryItem = useCallback(
    (itemId: string) => {
      const entry = catalog.byId.get(itemId);
      if (!entry) return;

      setStorage((prev) => {
        if (entry.defaultInPantry) {
          const isRemoved = prev.removedDefaultIds.includes(itemId);
          return {
            ...prev,
            removedDefaultIds: isRemoved
              ? prev.removedDefaultIds.filter((id) => id !== itemId)
              : [...prev.removedDefaultIds, itemId],
          };
        }

        const isAdded = prev.addedIds.includes(itemId);
        return {
          ...prev,
          addedIds: isAdded
            ? prev.addedIds.filter((id) => id !== itemId)
            : [...prev.addedIds, itemId],
        };
      });
    },
    [catalog]
  );

  const addCustomPantryItem = useCallback(
    (label: string, afdeling: SupermarketSection) => {
      const trimmed = label.trim();
      if (!trimmed) return null;
      const norm = normalizeIngredientName(trimmed);

      // Als dit ingrediënt al via naam of alias bestaat: zet hem gewoon AAN
      const existingId = catalog.aliasToId.get(norm);
      if (existingId) {
        const entry = catalog.byId.get(existingId)!;
        setStorage((prev) => {
          if (entry.defaultInPantry) {
            return {
              ...prev,
              removedDefaultIds: prev.removedDefaultIds.filter(
                (id) => id !== existingId
              ),
            };
          }
          if (prev.addedIds.includes(existingId)) return prev;
          return {
            ...prev,
            addedIds: [...prev.addedIds, existingId],
          };
        });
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

      setStorage((prev) => ({
        ...prev,
        customItems: prev.customItems.some((item) => item.id === customId)
          ? prev.customItems
          : [...prev.customItems, newCustom],
        addedIds: prev.addedIds.includes(customId)
          ? prev.addedIds
          : [...prev.addedIds, customId],
      }));

      return { id: customId, alreadyExisted: false };
    },
    [catalog]
  );

  const removeCustomPantryItem = useCallback((itemId: string) => {
    setStorage((prev) => ({
      ...prev,
      customItems: prev.customItems.filter((item) => item.id !== itemId),
      addedIds: prev.addedIds.filter((id) => id !== itemId),
    }));
  }, []);

  const resetPantryToDefaults = useCallback(() => {
    setStorage((prev) => ({
      ...getDefaultPantryStorageState(),
      customItems: prev.customItems,
    }));
  }, []);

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
      returnFocusRefHolder.current = options?.returnFocusRef;
      setIsDrawerOpen(true);
    },
    [activeRecipeContext]
  );

  const closePantryDrawer = useCallback(() => {
    setIsDrawerOpen(false);
  }, []);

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
      isDrawerOpen,
      drawerFilter,
      setDrawerFilter,
      drawerReturnFocusRef: returnFocusRefHolder.current,
      activeRecipeContext,
      setActiveRecipeContext,
      openPantryDrawer,
      closePantryDrawer,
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
      isDrawerOpen,
      drawerFilter,
      activeRecipeContext,
      openPantryDrawer,
      closePantryDrawer,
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
