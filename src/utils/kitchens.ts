import {
  getDefaultPantryStorageState,
  PANTRY_STORAGE_KEY,
  PantryStorageState,
  parsePantryStorageState,
} from './pantry';
import {
  getDefaultShoppingListState,
  parseShoppingListState,
  SHOPPING_LIST_STORAGE_KEY,
  ShoppingListStorageState,
} from './shoppingList';

export const ACTIVE_KITCHEN_STORAGE_KEY = 'receptenboek:v1:active-kitchen';
export const DEFAULT_KITCHEN_ID = 'remco' as const;
export const SECOND_KITCHEN_ID = 'melany' as const;

export type KitchenId = typeof DEFAULT_KITCHEN_ID | typeof SECOND_KITCHEN_ID;

export interface KitchenDefinition {
  id: KitchenId;
  name: string;
}

export const KITCHENS: readonly KitchenDefinition[] = [
  { id: DEFAULT_KITCHEN_ID, name: 'Remco' },
  { id: SECOND_KITCHEN_ID, name: 'Melany' },
] as const;

export interface KitchenDataSnapshot {
  pantry: PantryStorageState;
  shoppingList: ShoppingListStorageState;
}

export type KitchensDataMap = Record<KitchenId, KitchenDataSnapshot>;

export function isKitchenId(raw: unknown): raw is KitchenId {
  return raw === DEFAULT_KITCHEN_ID || raw === SECOND_KITCHEN_ID;
}

export function getKitchenById(id: KitchenId): KitchenDefinition {
  return KITCHENS.find((k) => k.id === id) ?? KITCHENS[0];
}

export function getPantryStorageKeyForKitchen(kitchenId: KitchenId): string {
  return kitchenId === DEFAULT_KITCHEN_ID
    ? PANTRY_STORAGE_KEY
    : `${PANTRY_STORAGE_KEY}:${kitchenId}`;
}

export function getShoppingListStorageKeyForKitchen(kitchenId: KitchenId): string {
  return kitchenId === DEFAULT_KITCHEN_ID
    ? SHOPPING_LIST_STORAGE_KEY
    : `${SHOPPING_LIST_STORAGE_KEY}:${kitchenId}`;
}

export function loadActiveKitchenId(): KitchenId {
  try {
    const raw = window.localStorage.getItem(ACTIVE_KITCHEN_STORAGE_KEY);
    return isKitchenId(raw) ? raw : DEFAULT_KITCHEN_ID;
  } catch {
    return DEFAULT_KITCHEN_ID;
  }
}

export function saveActiveKitchenId(kitchenId: KitchenId): void {
  try {
    window.localStorage.setItem(ACTIVE_KITCHEN_STORAGE_KEY, kitchenId);
  } catch {
    // Negeer opslagfouten in privémodus/quota
  }
}

export function loadKitchenPantryState(kitchenId: KitchenId): PantryStorageState {
  try {
    const raw = window.localStorage.getItem(getPantryStorageKeyForKitchen(kitchenId));
    if (!raw) return getDefaultPantryStorageState();
    return parsePantryStorageState(JSON.parse(raw));
  } catch {
    return getDefaultPantryStorageState();
  }
}

export function saveKitchenPantryState(
  kitchenId: KitchenId,
  state: PantryStorageState
): void {
  try {
    window.localStorage.setItem(
      getPantryStorageKeyForKitchen(kitchenId),
      JSON.stringify(state)
    );
  } catch {
    // Negeer opslagfouten in privémodus/quota
  }
}

export function loadKitchenShoppingListState(
  kitchenId: KitchenId
): ShoppingListStorageState {
  try {
    const raw = window.localStorage.getItem(
      getShoppingListStorageKeyForKitchen(kitchenId)
    );
    if (!raw) return getDefaultShoppingListState();
    return parseShoppingListState(JSON.parse(raw));
  } catch {
    return getDefaultShoppingListState();
  }
}

export function saveKitchenShoppingListState(
  kitchenId: KitchenId,
  state: ShoppingListStorageState
): void {
  try {
    window.localStorage.setItem(
      getShoppingListStorageKeyForKitchen(kitchenId),
      JSON.stringify(state)
    );
  } catch {
    // Negeer opslagfouten in privémodus/quota
  }
}
