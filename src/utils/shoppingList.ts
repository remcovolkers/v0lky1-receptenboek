import {
  Recipe,
  SUPERMARKET_SECTIONS,
  SupermarketSection,
} from '../types/recipe';
import { ComposedMeal, getShortRecipeTitle, MAX_ADDONS } from './compose';
import {
  calculateDynamicMealCost,
  guessSupermarketSection,
  isLegacySaltAndPepperName,
  normalizeIngredientName,
  PantryCatalogIndex,
  resolveGroceryItemPantry,
  slugifyPantryLabel,
} from './pantry';
import {
  formatAmount,
  formatUnitForAmount,
  MAX_PERSONEN,
  MIN_PERSONEN,
  roundCulinaryAmount,
} from './scaling';
import { BASIS_VARIANT_ID, resolveRecipeVariant } from './variants';

export const SHOPPING_LIST_STORAGE_KEY = 'receptenboek:v1:shopping-list';
export const SHOPPING_LIST_SECTIONS = [...SUPERMARKET_SECTIONS, 'Overig'] as const;
export type ShoppingListSection = (typeof SHOPPING_LIST_SECTIONS)[number];

const LEGACY_FALLBACK_TS = '1970-01-01T00:00:00.000Z';
const VALID_SECTIONS_SET = new Set<string>(SHOPPING_LIST_SECTIONS);

export interface ShoppingListEntry {
  /** Stabiele entry-id (gelijk aan recipeId zodat elk hoofdgerecht 1x op de lijst staat en netjes bijgewerkt wordt). */
  id: string;
  recipeId: string;
  /** Gekozen variant-id (weggelaten voor basisversie). */
  variantId?: string;
  /** Optionele gekoppelde erbij-recepten (max MAX_ADDONS). */
  addonIds: string[];
  personen: number;
  addedAt: string;
}

export interface ShoppingListCustomItem {
  id: string;
  label: string;
  afdeling: ShoppingListSection;
  addedAt: string;
}

export interface ShoppingListCheckedEntry {
  checkedAt: string;
  /** Hoeveelheids-handtekening tijdens afvinken; als de benodigde hoeveelheid later stijgt/wijzigt springt het item weer open. */
  quantitySignature: string;
}

export interface ShoppingListStorageState {
  version: 1;
  entries: ShoppingListEntry[];
  customItems: ShoppingListCustomItem[];
  checkedItems: Record<string, ShoppingListCheckedEntry>;
  forceBuyKeys: string[];
  updatedAt?: string;
  entryUpdatedAt?: Record<string, string>;
  deletedEntryIds?: Record<string, string>;
  customItemUpdatedAt?: Record<string, string>;
  deletedCustomItemIds?: Record<string, string>;
  checkedUpdatedAt?: Record<string, string>;
  forceBuyUpdatedAt?: Record<string, string>;
}

export interface MergeShoppingListResult {
  merged: ShoppingListStorageState;
  changedLocally: boolean;
  needsRemotePush: boolean;
}

export interface ResolvedShoppingEntry {
  entry: ShoppingListEntry;
  baseRecipe: Recipe;
  variantId: string;
  variantLabel: string | null;
  hasVariants: boolean;
  activePrimaryRecipe: Recipe;
  addons: Recipe[];
  displayTitle: string;
  recipeUrl: string;
}

export interface AggregatedShoppingItem {
  key: string;
  afdeling: ShoppingListSection;
  displayName: string;
  quantityText: string | null;
  quantitySignature: string;
  sourceTitles: string[];
  isCustom: boolean;
  customItemId?: string;
  isInPantry: boolean;
  isForcedToBuy: boolean;
  pantryIds: string[];
  isChecked: boolean;
  wasQuantityChanged: boolean;
}

export interface ShoppingListGroup {
  afdeling: ShoppingListSection;
  items: AggregatedShoppingItem[];
}

export interface BuiltShoppingList {
  resolvedEntries: ResolvedShoppingEntry[];
  toBuyGroups: ShoppingListGroup[];
  pantryCheckItems: AggregatedShoppingItem[];
  pantryIdsForDrawer: string[];
  totalToBuyCount: number;
  checkedToBuyCount: number;
  remainingToBuyCount: number;
  pantryCheckCount: number;
  estimatedCost: number;
}

export interface UpsertShoppingEntryInput {
  recipeId: string;
  variantId?: string | null;
  addonIds?: string[];
  personen: number;
}

function clampPersonen(raw: number): number {
  if (!Number.isFinite(raw)) return 4;
  return Math.max(MIN_PERSONEN, Math.min(MAX_PERSONEN, Math.round(raw)));
}

function sanitizeVariantId(raw: string | null | undefined): string | undefined {
  const clean = (raw ?? '').trim();
  if (!clean || clean === BASIS_VARIANT_ID) return undefined;
  return clean;
}

function sanitizeAddonIds(recipeId: string, raw: string[] | undefined): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>([recipeId]);
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id !== 'string') continue;
    const clean = id.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= MAX_ADDONS) break;
  }
  return out;
}

function parseTimestampMap(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, string> = {};
  let count = 0;
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (
      typeof key === 'string' &&
      key.length > 0 &&
      typeof value === 'string' &&
      value.length > 0
    ) {
      out[key] = value;
      count++;
    }
  }
  return count > 0 ? out : undefined;
}

export function getDefaultShoppingListState(): ShoppingListStorageState {
  return {
    version: 1,
    entries: [],
    customItems: [],
    checkedItems: {},
    forceBuyKeys: [],
  };
}

export function parseShoppingListState(raw: unknown): ShoppingListStorageState {
  const fallback = getDefaultShoppingListState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return fallback;
  }

  const parsed = raw as Record<string, unknown>;

  const entries: ShoppingListEntry[] = [];
  const seenEntryIds = new Set<string>();
  if (Array.isArray(parsed.entries)) {
    for (const item of parsed.entries) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const recipeId =
        typeof rec.recipeId === 'string' ? rec.recipeId.trim() : '';
      const id =
        typeof rec.id === 'string' && rec.id.trim().length > 0
          ? rec.id.trim()
          : recipeId;
      if (!recipeId || !id || seenEntryIds.has(id)) continue;
      seenEntryIds.add(id);

      const variantId =
        typeof rec.variantId === 'string'
          ? sanitizeVariantId(rec.variantId)
          : undefined;
      const addonIds = sanitizeAddonIds(
        recipeId,
        Array.isArray(rec.addonIds) ? (rec.addonIds as string[]) : undefined
      );
      const personen = clampPersonen(
        typeof rec.personen === 'number' ? rec.personen : 4
      );
      const addedAt =
        typeof rec.addedAt === 'string' && rec.addedAt.length > 0
          ? rec.addedAt
          : LEGACY_FALLBACK_TS;

      const entry: ShoppingListEntry = {
        id,
        recipeId,
        addonIds,
        personen,
        addedAt,
      };
      if (variantId) entry.variantId = variantId;
      entries.push(entry);
    }
  }

  const customItems: ShoppingListCustomItem[] = [];
  const seenCustomIds = new Set<string>();
  if (Array.isArray(parsed.customItems)) {
    for (const item of parsed.customItems) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.trim() : '';
      const label = typeof rec.label === 'string' ? rec.label.trim() : '';
      const afdeling =
        typeof rec.afdeling === 'string' && VALID_SECTIONS_SET.has(rec.afdeling)
          ? (rec.afdeling as ShoppingListSection)
          : 'Overig';
      if (!id || !label || seenCustomIds.has(id)) continue;
      seenCustomIds.add(id);
      customItems.push({
        id,
        label,
        afdeling,
        addedAt:
          typeof rec.addedAt === 'string' && rec.addedAt.length > 0
            ? rec.addedAt
            : LEGACY_FALLBACK_TS,
      });
    }
  }

  const checkedItems: Record<string, ShoppingListCheckedEntry> = {};
  if (
    parsed.checkedItems &&
    typeof parsed.checkedItems === 'object' &&
    !Array.isArray(parsed.checkedItems)
  ) {
    for (const [key, val] of Object.entries(
      parsed.checkedItems as Record<string, unknown>
    )) {
      if (!key || !val || typeof val !== 'object') continue;
      const rec = val as Record<string, unknown>;
      if (typeof rec.quantitySignature === 'string') {
        checkedItems[key] = {
          checkedAt:
            typeof rec.checkedAt === 'string' && rec.checkedAt.length > 0
              ? rec.checkedAt
              : LEGACY_FALLBACK_TS,
          quantitySignature: rec.quantitySignature,
        };
      }
    }
  }

  const forceBuyKeys = Array.isArray(parsed.forceBuyKeys)
    ? Array.from(
        new Set(
          parsed.forceBuyKeys.filter(
            (x): x is string => typeof x === 'string' && x.length > 0
          )
        )
      )
    : [];

  const state: ShoppingListStorageState = {
    version: 1,
    entries,
    customItems,
    checkedItems,
    forceBuyKeys,
  };

  if (typeof parsed.updatedAt === 'string' && parsed.updatedAt.length > 0) {
    state.updatedAt = parsed.updatedAt;
  }
  const entryUpdatedAt = parseTimestampMap(parsed.entryUpdatedAt);
  if (entryUpdatedAt) state.entryUpdatedAt = entryUpdatedAt;
  const deletedEntryIds = parseTimestampMap(parsed.deletedEntryIds);
  if (deletedEntryIds) state.deletedEntryIds = deletedEntryIds;
  const customItemUpdatedAt = parseTimestampMap(parsed.customItemUpdatedAt);
  if (customItemUpdatedAt) state.customItemUpdatedAt = customItemUpdatedAt;
  const deletedCustomItemIds = parseTimestampMap(parsed.deletedCustomItemIds);
  if (deletedCustomItemIds) state.deletedCustomItemIds = deletedCustomItemIds;
  const checkedUpdatedAt = parseTimestampMap(parsed.checkedUpdatedAt);
  if (checkedUpdatedAt) state.checkedUpdatedAt = checkedUpdatedAt;
  const forceBuyUpdatedAt = parseTimestampMap(parsed.forceBuyUpdatedAt);
  if (forceBuyUpdatedAt) state.forceBuyUpdatedAt = forceBuyUpdatedAt;

  return state;
}

export function loadShoppingListState(): ShoppingListStorageState {
  const fallback = getDefaultShoppingListState();
  try {
    const raw = window.localStorage.getItem(SHOPPING_LIST_STORAGE_KEY);
    if (!raw) return fallback;
    return parseShoppingListState(JSON.parse(raw));
  } catch {
    return fallback;
  }
}

export function saveShoppingListState(state: ShoppingListStorageState): void {
  try {
    window.localStorage.setItem(SHOPPING_LIST_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Negeer opslagfouten (bijv. privémodus of quota)
  }
}

/**
 * Herkent supermarktafdeling voor losse zelf-toegevoegde boodschappen, incl. "Overig" voor non-food.
 */
export function guessShoppingListSection(
  label: string,
  catalog?: PantryCatalogIndex
): ShoppingListSection {
  const norm = normalizeIngredientName(label);
  if (
    /(wc-papier|toiletpapier|keukenrol|vaatwas|wasmiddel|afwasmiddel|zeep|shampoo|douchegel|tandpasta|tandenborstel|\bdeo\b|deodorant|vuilniszak|aluminiumfolie|bakpapier|vershoudfolie|batterij|schoonmaak|allesreiniger|bleek|spons|zakdoek|tissues|luiers|kattenbak|hondenvoer|kattenvoer|bloemen|kaars|paracetamol)/.test(
      norm
    )
  ) {
    return 'Overig';
  }
  return guessSupermarketSection(label, catalog);
}

// --- Pure state-mutaties (met item-level timestamps + tombstones voor Gist-sync) ---

export function upsertShoppingEntryState(
  prev: ShoppingListStorageState,
  input: UpsertShoppingEntryInput,
  nowIso: string = new Date().toISOString()
): ShoppingListStorageState {
  const id = input.recipeId.trim();
  if (!id) return prev;
  const variantId = sanitizeVariantId(input.variantId);
  const addonIds = sanitizeAddonIds(id, input.addonIds);
  const personen = clampPersonen(input.personen);

  const existing = prev.entries.find((e) => e.id === id);
  const nextEntry: ShoppingListEntry = {
    id,
    recipeId: id,
    addonIds,
    personen,
    addedAt: existing?.addedAt ?? nowIso,
  };
  if (variantId) nextEntry.variantId = variantId;

  const nextEntries = existing
    ? prev.entries.map((e) => (e.id === id ? nextEntry : e))
    : [...prev.entries, nextEntry];

  const nextDeleted = prev.deletedEntryIds ? { ...prev.deletedEntryIds } : undefined;
  if (nextDeleted && id in nextDeleted) {
    delete nextDeleted[id];
  }

  return {
    ...prev,
    entries: nextEntries,
    updatedAt: nowIso,
    entryUpdatedAt: { ...(prev.entryUpdatedAt ?? {}), [id]: nowIso },
    deletedEntryIds:
      nextDeleted && Object.keys(nextDeleted).length > 0 ? nextDeleted : undefined,
  };
}

export function removeShoppingEntryState(
  prev: ShoppingListStorageState,
  entryId: string,
  nowIso: string = new Date().toISOString()
): ShoppingListStorageState {
  if (!prev.entries.some((e) => e.id === entryId)) return prev;
  return {
    ...prev,
    entries: prev.entries.filter((e) => e.id !== entryId),
    updatedAt: nowIso,
    entryUpdatedAt: { ...(prev.entryUpdatedAt ?? {}), [entryId]: nowIso },
    deletedEntryIds: { ...(prev.deletedEntryIds ?? {}), [entryId]: nowIso },
  };
}

export function updateShoppingEntryPersonenState(
  prev: ShoppingListStorageState,
  entryId: string,
  personen: number,
  nowIso: string = new Date().toISOString()
): ShoppingListStorageState {
  const clamped = clampPersonen(personen);
  const target = prev.entries.find((e) => e.id === entryId);
  if (!target || target.personen === clamped) return prev;

  return {
    ...prev,
    entries: prev.entries.map((e) =>
      e.id === entryId ? { ...e, personen: clamped } : e
    ),
    updatedAt: nowIso,
    entryUpdatedAt: { ...(prev.entryUpdatedAt ?? {}), [entryId]: nowIso },
  };
}

export function updateShoppingEntryVariantState(
  prev: ShoppingListStorageState,
  entryId: string,
  variantId: string | null | undefined,
  nowIso: string = new Date().toISOString()
): ShoppingListStorageState {
  const cleanVariant = sanitizeVariantId(variantId);
  const target = prev.entries.find((e) => e.id === entryId);
  if (!target || target.variantId === cleanVariant) return prev;

  return {
    ...prev,
    entries: prev.entries.map((e) => {
      if (e.id !== entryId) return e;
      const updated: ShoppingListEntry = {
        id: e.id,
        recipeId: e.recipeId,
        addonIds: e.addonIds,
        personen: e.personen,
        addedAt: e.addedAt,
      };
      if (cleanVariant) updated.variantId = cleanVariant;
      return updated;
    }),
    updatedAt: nowIso,
    entryUpdatedAt: { ...(prev.entryUpdatedAt ?? {}), [entryId]: nowIso },
  };
}

export function addCustomShoppingItemState(
  prev: ShoppingListStorageState,
  label: string,
  afdeling: ShoppingListSection,
  nowIso: string = new Date().toISOString()
): { state: ShoppingListStorageState; itemId: string } | null {
  const trimmed = label.trim();
  if (!trimmed) return null;

  const formattedLabel = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
  const slug = slugifyPantryLabel(trimmed);
  const itemId = `shop-custom:${slug}`;

  const existing = prev.customItems.find((i) => i.id === itemId);
  const nextItem: ShoppingListCustomItem = {
    id: itemId,
    label: formattedLabel,
    afdeling,
    addedAt: existing?.addedAt ?? nowIso,
  };

  const nextCustomItems = existing
    ? prev.customItems.map((i) => (i.id === itemId ? nextItem : i))
    : [...prev.customItems, nextItem];

  const nextDeleted = prev.deletedCustomItemIds
    ? { ...prev.deletedCustomItemIds }
    : undefined;
  if (nextDeleted && itemId in nextDeleted) {
    delete nextDeleted[itemId];
  }

  // Als het losse item eerder was afgevinkt en opnieuw wordt toegevoegd: zet het weer open
  const checkedKey = `custom:${itemId}`;
  const nextChecked = { ...prev.checkedItems };
  const nextCheckedTs = { ...(prev.checkedUpdatedAt ?? {}) };
  if (checkedKey in nextChecked) {
    delete nextChecked[checkedKey];
    nextCheckedTs[checkedKey] = nowIso;
  }

  return {
    itemId,
    state: {
      ...prev,
      customItems: nextCustomItems,
      checkedItems: nextChecked,
      updatedAt: nowIso,
      customItemUpdatedAt: { ...(prev.customItemUpdatedAt ?? {}), [itemId]: nowIso },
      deletedCustomItemIds:
        nextDeleted && Object.keys(nextDeleted).length > 0 ? nextDeleted : undefined,
      checkedUpdatedAt:
        Object.keys(nextCheckedTs).length > 0 ? nextCheckedTs : undefined,
    },
  };
}

export function removeCustomShoppingItemState(
  prev: ShoppingListStorageState,
  itemId: string,
  nowIso: string = new Date().toISOString()
): ShoppingListStorageState {
  if (!prev.customItems.some((i) => i.id === itemId)) return prev;
  const checkedKey = `custom:${itemId}`;
  const nextChecked = { ...prev.checkedItems };
  const nextCheckedTs = { ...(prev.checkedUpdatedAt ?? {}) };
  if (checkedKey in nextChecked) {
    delete nextChecked[checkedKey];
    nextCheckedTs[checkedKey] = nowIso;
  }

  return {
    ...prev,
    customItems: prev.customItems.filter((i) => i.id !== itemId),
    checkedItems: nextChecked,
    updatedAt: nowIso,
    customItemUpdatedAt: { ...(prev.customItemUpdatedAt ?? {}), [itemId]: nowIso },
    deletedCustomItemIds: { ...(prev.deletedCustomItemIds ?? {}), [itemId]: nowIso },
    checkedUpdatedAt:
      Object.keys(nextCheckedTs).length > 0 ? nextCheckedTs : undefined,
  };
}

export function toggleCheckedShoppingItemState(
  prev: ShoppingListStorageState,
  itemKey: string,
  quantitySignature: string,
  nowIso: string = new Date().toISOString()
): ShoppingListStorageState {
  const existing = prev.checkedItems[itemKey];
  const isCurrentlyChecked =
    Boolean(existing) && existing.quantitySignature === quantitySignature;

  const nextChecked = { ...prev.checkedItems };
  if (isCurrentlyChecked) {
    delete nextChecked[itemKey];
  } else {
    nextChecked[itemKey] = {
      checkedAt: nowIso,
      quantitySignature,
    };
  }

  return {
    ...prev,
    checkedItems: nextChecked,
    updatedAt: nowIso,
    checkedUpdatedAt: { ...(prev.checkedUpdatedAt ?? {}), [itemKey]: nowIso },
  };
}

export function toggleForceBuyShoppingItemState(
  prev: ShoppingListStorageState,
  itemKey: string,
  nowIso: string = new Date().toISOString()
): ShoppingListStorageState {
  const exists = prev.forceBuyKeys.includes(itemKey);
  const nextForceBuy = exists
    ? prev.forceBuyKeys.filter((k) => k !== itemKey)
    : [...prev.forceBuyKeys, itemKey];

  // Als gebruiker terugzet naar voorraad, ruim eventueel winkelvinkje op
  const nextChecked = { ...prev.checkedItems };
  const nextCheckedTs = { ...(prev.checkedUpdatedAt ?? {}) };
  if (exists && itemKey in nextChecked) {
    delete nextChecked[itemKey];
    nextCheckedTs[itemKey] = nowIso;
  }

  return {
    ...prev,
    forceBuyKeys: nextForceBuy,
    checkedItems: nextChecked,
    updatedAt: nowIso,
    forceBuyUpdatedAt: { ...(prev.forceBuyUpdatedAt ?? {}), [itemKey]: nowIso },
    checkedUpdatedAt:
      Object.keys(nextCheckedTs).length > 0 ? nextCheckedTs : undefined,
  };
}

export function clearCheckedShoppingItemsState(
  prev: ShoppingListStorageState,
  nowIso: string = new Date().toISOString()
): ShoppingListStorageState {
  const keys = Object.keys(prev.checkedItems);
  if (keys.length === 0) return prev;

  const nextCheckedTs = { ...(prev.checkedUpdatedAt ?? {}) };
  for (const key of keys) {
    nextCheckedTs[key] = nowIso;
  }

  return {
    ...prev,
    checkedItems: {},
    updatedAt: nowIso,
    checkedUpdatedAt: nextCheckedTs,
  };
}

export function clearEntireShoppingListState(
  prev: ShoppingListStorageState,
  nowIso: string = new Date().toISOString()
): ShoppingListStorageState {
  const nextEntryTs = { ...(prev.entryUpdatedAt ?? {}) };
  const nextDeletedEntries = { ...(prev.deletedEntryIds ?? {}) };
  for (const entry of prev.entries) {
    nextEntryTs[entry.id] = nowIso;
    nextDeletedEntries[entry.id] = nowIso;
  }

  const nextCustomTs = { ...(prev.customItemUpdatedAt ?? {}) };
  const nextDeletedCustom = { ...(prev.deletedCustomItemIds ?? {}) };
  for (const custom of prev.customItems) {
    nextCustomTs[custom.id] = nowIso;
    nextDeletedCustom[custom.id] = nowIso;
  }

  const nextCheckedTs = { ...(prev.checkedUpdatedAt ?? {}) };
  for (const key of Object.keys(prev.checkedItems)) {
    nextCheckedTs[key] = nowIso;
  }

  const nextForceTs = { ...(prev.forceBuyUpdatedAt ?? {}) };
  for (const key of prev.forceBuyKeys) {
    nextForceTs[key] = nowIso;
  }

  return {
    version: 1,
    entries: [],
    customItems: [],
    checkedItems: {},
    forceBuyKeys: [],
    updatedAt: nowIso,
    entryUpdatedAt:
      Object.keys(nextEntryTs).length > 0 ? nextEntryTs : undefined,
    deletedEntryIds:
      Object.keys(nextDeletedEntries).length > 0 ? nextDeletedEntries : undefined,
    customItemUpdatedAt:
      Object.keys(nextCustomTs).length > 0 ? nextCustomTs : undefined,
    deletedCustomItemIds:
      Object.keys(nextDeletedCustom).length > 0 ? nextDeletedCustom : undefined,
    checkedUpdatedAt:
      Object.keys(nextCheckedTs).length > 0 ? nextCheckedTs : undefined,
    forceBuyUpdatedAt:
      Object.keys(nextForceTs).length > 0 ? nextForceTs : undefined,
  };
}

export function restoreShoppingListSnapshotState(
  prev: ShoppingListStorageState,
  snapshot: ShoppingListStorageState,
  nowIso: string = new Date().toISOString()
): ShoppingListStorageState {
  const nextEntryTs = { ...(prev.entryUpdatedAt ?? {}) };
  const nextDeletedEntries = prev.deletedEntryIds
    ? { ...prev.deletedEntryIds }
    : {};
  for (const entry of snapshot.entries) {
    nextEntryTs[entry.id] = nowIso;
    delete nextDeletedEntries[entry.id];
  }

  const nextCustomTs = { ...(prev.customItemUpdatedAt ?? {}) };
  const nextDeletedCustom = prev.deletedCustomItemIds
    ? { ...prev.deletedCustomItemIds }
    : {};
  for (const item of snapshot.customItems) {
    nextCustomTs[item.id] = nowIso;
    delete nextDeletedCustom[item.id];
  }

  const nextCheckedTs = { ...(prev.checkedUpdatedAt ?? {}) };
  for (const key of Object.keys(snapshot.checkedItems)) {
    nextCheckedTs[key] = nowIso;
  }

  const nextForceTs = { ...(prev.forceBuyUpdatedAt ?? {}) };
  for (const key of snapshot.forceBuyKeys) {
    nextForceTs[key] = nowIso;
  }

  return {
    version: 1,
    entries: snapshot.entries,
    customItems: snapshot.customItems,
    checkedItems: snapshot.checkedItems,
    forceBuyKeys: snapshot.forceBuyKeys,
    updatedAt: nowIso,
    entryUpdatedAt:
      Object.keys(nextEntryTs).length > 0 ? nextEntryTs : undefined,
    deletedEntryIds:
      Object.keys(nextDeletedEntries).length > 0 ? nextDeletedEntries : undefined,
    customItemUpdatedAt:
      Object.keys(nextCustomTs).length > 0 ? nextCustomTs : undefined,
    deletedCustomItemIds:
      Object.keys(nextDeletedCustom).length > 0 ? nextDeletedCustom : undefined,
    checkedUpdatedAt:
      Object.keys(nextCheckedTs).length > 0 ? nextCheckedTs : undefined,
    forceBuyUpdatedAt:
      Object.keys(nextForceTs).length > 0 ? nextForceTs : undefined,
  };
}

// --- Conflictloze item-level merge voor privé GitHub Gist sync ---

function compareIsoTs(a: string | undefined, b: string | undefined): number {
  const normA = a ?? '';
  const normB = b ?? '';
  if (normA === normB) return 0;
  return normA > normB ? 1 : -1;
}

function maxIsoTs(a: string | undefined, b: string | undefined): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return a >= b ? a : b;
}

function entryEquals(a: ShoppingListEntry, b: ShoppingListEntry): boolean {
  return (
    a.id === b.id &&
    a.recipeId === b.recipeId &&
    (a.variantId ?? '') === (b.variantId ?? '') &&
    a.personen === b.personen &&
    a.addonIds.length === b.addonIds.length &&
    a.addonIds.every((id, idx) => id === b.addonIds[idx])
  );
}

function hasShoppingListFunctionalDiff(
  a: ShoppingListStorageState,
  b: ShoppingListStorageState
): boolean {
  const entriesA = [...a.entries].sort((x, y) => x.id.localeCompare(y.id));
  const entriesB = [...b.entries].sort((x, y) => x.id.localeCompare(y.id));
  if (
    entriesA.length !== entriesB.length ||
    entriesA.some((e, idx) => !entryEquals(e, entriesB[idx]))
  ) {
    return true;
  }

  const customA = [...a.customItems].sort((x, y) => x.id.localeCompare(y.id));
  const customB = [...b.customItems].sort((x, y) => x.id.localeCompare(y.id));
  if (
    customA.length !== customB.length ||
    customA.some(
      (c, idx) =>
        c.id !== customB[idx].id ||
        c.label !== customB[idx].label ||
        c.afdeling !== customB[idx].afdeling
    )
  ) {
    return true;
  }

  const checkedKeysA = Object.keys(a.checkedItems).sort();
  const checkedKeysB = Object.keys(b.checkedItems).sort();
  if (
    checkedKeysA.length !== checkedKeysB.length ||
    checkedKeysA.some(
      (k, idx) =>
        k !== checkedKeysB[idx] ||
        a.checkedItems[k].quantitySignature !==
          b.checkedItems[k].quantitySignature
    )
  ) {
    return true;
  }

  const forceA = [...a.forceBuyKeys].sort();
  const forceB = [...b.forceBuyKeys].sort();
  if (forceA.length !== forceB.length || forceA.some((k, idx) => k !== forceB[idx])) {
    return true;
  }

  const delEntriesA = Object.keys(a.deletedEntryIds ?? {}).sort();
  const delEntriesB = Object.keys(b.deletedEntryIds ?? {}).sort();
  if (
    delEntriesA.length !== delEntriesB.length ||
    delEntriesA.some((k, idx) => k !== delEntriesB[idx])
  ) {
    return true;
  }

  const delCustomA = Object.keys(a.deletedCustomItemIds ?? {}).sort();
  const delCustomB = Object.keys(b.deletedCustomItemIds ?? {}).sort();
  if (
    delCustomA.length !== delCustomB.length ||
    delCustomA.some((k, idx) => k !== delCustomB[idx])
  ) {
    return true;
  }

  return false;
}

export function mergeShoppingListStates(
  local: ShoppingListStorageState,
  remote: ShoppingListStorageState
): MergeShoppingListResult {
  // 1. Entries + tombstones
  const localEntryMap = new Map(local.entries.map((e) => [e.id, e]));
  const remoteEntryMap = new Map(remote.entries.map((e) => [e.id, e]));
  const localEntryTs = local.entryUpdatedAt ?? {};
  const remoteEntryTs = remote.entryUpdatedAt ?? {};
  const localDeletedEntries = local.deletedEntryIds ?? {};
  const remoteDeletedEntries = remote.deletedEntryIds ?? {};

  const allEntryIds = new Set<string>([
    ...localEntryMap.keys(),
    ...remoteEntryMap.keys(),
    ...Object.keys(localEntryTs),
    ...Object.keys(remoteEntryTs),
    ...Object.keys(localDeletedEntries),
    ...Object.keys(remoteDeletedEntries),
  ]);

  const mergedEntries: ShoppingListEntry[] = [];
  const mergedEntryTs: Record<string, string> = {};
  const mergedDeletedEntries: Record<string, string> = {};

  for (const id of allEntryIds) {
    const deletedAt = maxIsoTs(localDeletedEntries[id], remoteDeletedEntries[id]);
    const localPresentTs = localEntryMap.has(id)
      ? localEntryTs[id] ?? localEntryMap.get(id)!.addedAt ?? local.updatedAt ?? LEGACY_FALLBACK_TS
      : undefined;
    const remotePresentTs = remoteEntryMap.has(id)
      ? remoteEntryTs[id] ?? remoteEntryMap.get(id)!.addedAt ?? remote.updatedAt ?? LEGACY_FALLBACK_TS
      : undefined;
    const latestPresentTs = maxIsoTs(localPresentTs, remotePresentTs);

    if (deletedAt && (!latestPresentTs || compareIsoTs(deletedAt, latestPresentTs) >= 0)) {
      mergedDeletedEntries[id] = deletedAt;
      mergedEntryTs[id] = deletedAt;
      continue;
    }

    const useRemote =
      remoteEntryMap.has(id) &&
      (!localEntryMap.has(id) || compareIsoTs(remotePresentTs, localPresentTs) > 0);
    const chosen = useRemote ? remoteEntryMap.get(id)! : localEntryMap.get(id);
    if (chosen) {
      mergedEntries.push(chosen);
      const winTs = useRemote ? remotePresentTs : localPresentTs;
      if (winTs) mergedEntryTs[id] = winTs;
    }
  }

  mergedEntries.sort((a, b) => {
    const cmp = compareIsoTs(a.addedAt, b.addedAt);
    return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
  });

  // 2. Custom items + tombstones
  const localCustomMap = new Map(local.customItems.map((c) => [c.id, c]));
  const remoteCustomMap = new Map(remote.customItems.map((c) => [c.id, c]));
  const localCustomTs = local.customItemUpdatedAt ?? {};
  const remoteCustomTs = remote.customItemUpdatedAt ?? {};
  const localDeletedCustom = local.deletedCustomItemIds ?? {};
  const remoteDeletedCustom = remote.deletedCustomItemIds ?? {};

  const allCustomIds = new Set<string>([
    ...localCustomMap.keys(),
    ...remoteCustomMap.keys(),
    ...Object.keys(localCustomTs),
    ...Object.keys(remoteCustomTs),
    ...Object.keys(localDeletedCustom),
    ...Object.keys(remoteDeletedCustom),
  ]);

  const mergedCustomItems: ShoppingListCustomItem[] = [];
  const mergedCustomTs: Record<string, string> = {};
  const mergedDeletedCustom: Record<string, string> = {};

  for (const id of allCustomIds) {
    const deletedAt = maxIsoTs(localDeletedCustom[id], remoteDeletedCustom[id]);
    const localPresentTs = localCustomMap.has(id)
      ? localCustomTs[id] ?? localCustomMap.get(id)!.addedAt ?? local.updatedAt ?? LEGACY_FALLBACK_TS
      : undefined;
    const remotePresentTs = remoteCustomMap.has(id)
      ? remoteCustomTs[id] ?? remoteCustomMap.get(id)!.addedAt ?? remote.updatedAt ?? LEGACY_FALLBACK_TS
      : undefined;
    const latestPresentTs = maxIsoTs(localPresentTs, remotePresentTs);

    if (deletedAt && (!latestPresentTs || compareIsoTs(deletedAt, latestPresentTs) >= 0)) {
      mergedDeletedCustom[id] = deletedAt;
      mergedCustomTs[id] = deletedAt;
      continue;
    }

    const useRemote =
      remoteCustomMap.has(id) &&
      (!localCustomMap.has(id) || compareIsoTs(remotePresentTs, localPresentTs) > 0);
    const chosen = useRemote ? remoteCustomMap.get(id)! : localCustomMap.get(id);
    if (chosen) {
      mergedCustomItems.push(chosen);
      const winTs = useRemote ? remotePresentTs : localPresentTs;
      if (winTs) mergedCustomTs[id] = winTs;
    }
  }

  mergedCustomItems.sort((a, b) => a.label.localeCompare(b.label, 'nl'));

  // 3. Checked items (LWW per itemKey)
  const localCheckedTs = local.checkedUpdatedAt ?? {};
  const remoteCheckedTs = remote.checkedUpdatedAt ?? {};
  const allCheckedKeys = new Set<string>([
    ...Object.keys(local.checkedItems),
    ...Object.keys(remote.checkedItems),
    ...Object.keys(localCheckedTs),
    ...Object.keys(remoteCheckedTs),
  ]);

  const mergedChecked: Record<string, ShoppingListCheckedEntry> = {};
  const mergedCheckedTs: Record<string, string> = {};

  for (const key of allCheckedKeys) {
    const localVal = local.checkedItems[key];
    const remoteVal = remote.checkedItems[key];
    const localTs =
      localCheckedTs[key] ??
      (localVal ? localVal.checkedAt ?? local.updatedAt ?? LEGACY_FALLBACK_TS : undefined);
    const remoteTs =
      remoteCheckedTs[key] ??
      (remoteVal ? remoteVal.checkedAt ?? remote.updatedAt ?? LEGACY_FALLBACK_TS : undefined);

    const useRemote = compareIsoTs(remoteTs, localTs) > 0;
    const winTs = useRemote ? remoteTs : localTs;
    const winVal = useRemote ? remoteVal : localVal;

    if (winTs) mergedCheckedTs[key] = winTs;
    if (winVal) mergedChecked[key] = winVal;
  }

  // 4. Force-buy keys (LWW per itemKey)
  const localForceSet = new Set(local.forceBuyKeys);
  const remoteForceSet = new Set(remote.forceBuyKeys);
  const localForceTs = local.forceBuyUpdatedAt ?? {};
  const remoteForceTs = remote.forceBuyUpdatedAt ?? {};
  const allForceKeys = new Set<string>([
    ...localForceSet,
    ...remoteForceSet,
    ...Object.keys(localForceTs),
    ...Object.keys(remoteForceTs),
  ]);

  const mergedForceKeys: string[] = [];
  const mergedForceTs: Record<string, string> = {};

  for (const key of allForceKeys) {
    const localOn = localForceSet.has(key);
    const remoteOn = remoteForceSet.has(key);
    const localTs =
      localForceTs[key] ?? (localOn ? local.updatedAt ?? LEGACY_FALLBACK_TS : undefined);
    const remoteTs =
      remoteForceTs[key] ?? (remoteOn ? remote.updatedAt ?? LEGACY_FALLBACK_TS : undefined);

    const useRemote = compareIsoTs(remoteTs, localTs) > 0;
    const winTs = useRemote ? remoteTs : localTs;
    const finalOn = useRemote ? remoteOn : localOn;

    if (winTs) mergedForceTs[key] = winTs;
    if (finalOn) mergedForceKeys.push(key);
  }

  mergedForceKeys.sort();

  const latestOverallTs = maxIsoTs(local.updatedAt, remote.updatedAt);
  const merged: ShoppingListStorageState = {
    version: 1,
    entries: mergedEntries,
    customItems: mergedCustomItems,
    checkedItems: mergedChecked,
    forceBuyKeys: mergedForceKeys,
  };

  if (latestOverallTs) merged.updatedAt = latestOverallTs;
  if (Object.keys(mergedEntryTs).length > 0) merged.entryUpdatedAt = mergedEntryTs;
  if (Object.keys(mergedDeletedEntries).length > 0) {
    merged.deletedEntryIds = mergedDeletedEntries;
  }
  if (Object.keys(mergedCustomTs).length > 0) {
    merged.customItemUpdatedAt = mergedCustomTs;
  }
  if (Object.keys(mergedDeletedCustom).length > 0) {
    merged.deletedCustomItemIds = mergedDeletedCustom;
  }
  if (Object.keys(mergedCheckedTs).length > 0) {
    merged.checkedUpdatedAt = mergedCheckedTs;
  }
  if (Object.keys(mergedForceTs).length > 0) {
    merged.forceBuyUpdatedAt = mergedForceTs;
  }

  return {
    merged,
    changedLocally: hasShoppingListFunctionalDiff(local, merged),
    needsRemotePush: hasShoppingListFunctionalDiff(remote, merged),
  };
}

// --- Canonieke product-normalisatie voor supermarktsamenvoeging ---

interface CanonicalProduct {
  key: string;
  displayName: string;
  /** Optionele telwoord-eenheid als het recept unit=null gebruikt (bijv. teentjes knoflook). */
  countUnitSingular?: string;
  countUnitPlural?: string;
}

const CANONICAL_SYNONYMS: Array<{
  matches: string[];
  product: CanonicalProduct;
}> = [
  {
    matches: ['ui', 'uien', 'gele ui', 'gele uien'],
    product: { key: 'ui', displayName: 'Uien' },
  },
  {
    matches: ['rode ui', 'rode uien'],
    product: { key: 'rode-ui', displayName: 'Rode uien' },
  },
  {
    matches: ['knoflook', 'teentje knoflook', 'teentjes knoflook', 'verse knoflook'],
    product: {
      key: 'knoflook',
      displayName: 'Knoflook',
      countUnitSingular: 'teentje',
      countUnitPlural: 'teentjes',
    },
  },
  {
    matches: ['ei', 'eieren', 'scharreleieren'],
    product: { key: 'ei', displayName: 'Eieren' },
  },
  {
    matches: ['roomboter', 'ongezouten roomboter', 'gezouten roomboter', 'boter'],
    product: { key: 'roomboter', displayName: 'Roomboter' },
  },
  {
    matches: ['kipdijfilet', 'kippendijfilet', 'kipdijfilet blokjes'],
    product: { key: 'kipdijfilet', displayName: 'Kipdijfilet' },
  },
  {
    matches: ['kipfilet', 'kipfilets', 'flinke kipfilets'],
    product: { key: 'kipfilet', displayName: 'Kipfilet' },
  },
  {
    matches: ['half-om-half gehakt', 'gehakt', 'h.o.h. gehakt'],
    product: { key: 'half-om-half-gehakt', displayName: 'Half-om-half gehakt' },
  },
  {
    matches: ['rundergehakt', 'mager rundergehakt'],
    product: { key: 'rundergehakt', displayName: 'Rundergehakt' },
  },
  {
    matches: ['rookworst', 'gelderse rookworst', 'stevige rookworst'],
    product: { key: 'rookworst', displayName: 'Rookworst' },
  },
  {
    matches: ['spekreepjes', 'gerookte spekreepjes', 'spekblokjes'],
    product: { key: 'spekreepjes', displayName: 'Gerookte spekreepjes' },
  },
  {
    matches: ['kruimige aardappelen', 'kruimige aardappels', 'aardappelen', 'aardappels'],
    product: { key: 'kruimige-aardappelen', displayName: 'Kruimige aardappelen' },
  },
  {
    matches: ['vastkokende aardappelen', 'vastkokende aardappels'],
    product: { key: 'vastkokende-aardappelen', displayName: 'Vastkokende aardappelen' },
  },
  {
    matches: ['winterpeen', 'wortel', 'wortels', 'peen'],
    product: { key: 'winterpeen', displayName: 'Winterpeen / wortels' },
  },
  {
    matches: ['prei', 'preien'],
    product: { key: 'prei', displayName: 'Prei' },
  },
  {
    matches: ['bleekselderij', 'stengels bleekselderij'],
    product: {
      key: 'bleekselderij',
      displayName: 'Bleekselderij',
      countUnitSingular: 'stengel',
      countUnitPlural: 'stengels',
    },
  },
  {
    matches: ['soepgroente', 'soepgroenten'],
    product: { key: 'soepgroenten', displayName: 'Soepgroenten' },
  },
  {
    matches: ['bosui', 'bosuitjes', 'lente-ui'],
    product: { key: 'bosui', displayName: 'Bosui' },
  },
  {
    matches: ['tomaten', 'tomaat'],
    product: { key: 'tomaten', displayName: 'Tomaten' },
  },
  {
    matches: ['bloem', 'tarwebloem', 'patentbloem'],
    product: { key: 'bloem', displayName: 'Bloem' },
  },
  {
    matches: ['suiker', 'kristalsuiker', 'fijne kristalsuiker'],
    product: { key: 'suiker', displayName: 'Suiker' },
  },
  {
    matches: [
      'peper en zout',
      'zout en peper',
      'zout en zwarte peper',
      'zout en versgemalen zwarte peper',
      'zwarte peper en zout',
      'zwarte peper (en evt. zout)',
    ],
    product: { key: 'peper-en-zout', displayName: 'Peper en zout' },
  },
  {
    matches: [
      'neutrale bakolie',
      'zonnebloemolie',
      'arachideolie',
      'bakolie',
      'olie',
    ],
    product: { key: 'bakolie', displayName: 'Neutrale bakolie' },
  },
  {
    matches: ['olie of boter'],
    product: { key: 'olie-of-boter', displayName: 'Olie of boter' },
  },
  {
    matches: ['olijfolie of boter'],
    product: { key: 'olijfolie-of-boter', displayName: 'Olijfolie of boter' },
  },
  {
    matches: ['bak- of olijfolie', 'olie of olijfolie'],
    product: { key: 'bak-of-olijfolie', displayName: 'Bak- of olijfolie' },
  },
  {
    matches: ['olijfolie', 'extra vierge olijfolie'],
    product: { key: 'olijfolie', displayName: 'Olijfolie' },
  },
  {
    matches: ['laurier', 'laurierblaadjes'],
    product: { key: 'laurierblaadjes', displayName: 'Laurierblaadjes' },
  },
  {
    matches: ['augurken', 'augurkenplakjes', 'zoetzure augurken'],
    product: { key: 'augurken', displayName: 'Augurken' },
  },
  {
    matches: ['paprikapoeder', 'zoet paprikapoeder', 'mild paprikapoeder'],
    product: { key: 'paprikapoeder', displayName: 'Paprikapoeder' },
  },
  {
    matches: [
      'zwarte peper',
      'versgemalen zwarte peper',
      'snufje versgemalen zwarte peper',
      'zwarte peperkorrels',
    ],
    product: { key: 'zwarte-peper', displayName: 'Zwarte peper' },
  },
  {
    matches: ['witte peper', 'gemalen witte peper'],
    product: { key: 'witte-peper', displayName: 'Witte peper' },
  },
  {
    matches: [
      'tricolore peper',
      'vierseizoenenpeper',
      '4-seizoenenpeper',
      'gekleurde peper',
      'gemengde peperkorrels',
    ],
    product: { key: 'tricolore-peper', displayName: 'Tricolore / 4-seizoenenpeper' },
  },
  {
    matches: ['zout', 'snufje zout', 'zeezout', 'keukenzout'],
    product: { key: 'zout', displayName: 'Zout' },
  },
  {
    matches: ['grof zeezout', 'zeezoutvlokken', 'zoutvlokken', 'vlokken zeezout'],
    product: { key: 'grof-zeezout', displayName: 'Grof zeezout / vlokken' },
  },
  {
    matches: ['melk', 'volle melk', 'halfvolle melk'],
    product: { key: 'melk', displayName: 'Melk' },
  },
  {
    matches: ['slagroom', 'ongeklopte slagroom'],
    product: { key: 'slagroom', displayName: 'Slagroom' },
  },
  {
    matches: ['poedersuiker'],
    product: { key: 'poedersuiker', displayName: 'Poedersuiker' },
  },
  {
    matches: ['kaneel', 'gemalen kaneel', 'kaneelpoeder'],
    product: { key: 'kaneel', displayName: 'Gemalen kaneel' },
  },
  {
    matches: ['kerriepoeder', 'kerrie', 'milde kerriepoeder'],
    product: { key: 'kerriepoeder', displayName: 'Kerriepoeder' },
  },
  {
    matches: ['verse peterselie', 'peterselie'],
    product: { key: 'verse-peterselie', displayName: 'Verse peterselie' },
  },
  {
    matches: ['verse dille', 'dille'],
    product: { key: 'verse-dille', displayName: 'Verse dille' },
  },
  {
    matches: ['verse basilicum', 'bosje verse basilicum'],
    product: { key: 'verse-basilicum', displayName: 'Verse basilicum' },
  },
  {
    matches: ['worcestershiresaus', 'worcestersaus'],
    product: { key: 'worcestershiresaus', displayName: 'Worcestershiresaus' },
  },
  {
    matches: ['diepvries doperwten', 'doperwten'],
    product: { key: 'diepvries-doperwten', displayName: 'Diepvries doperwten' },
  },
  {
    matches: ['verse roomkaas', 'roomkaas'],
    product: { key: 'verse-roomkaas', displayName: 'Verse roomkaas' },
  },
];

const SYNONYM_LOOKUP = new Map<string, CanonicalProduct>();
for (const group of CANONICAL_SYNONYMS) {
  for (const alias of group.matches) {
    SYNONYM_LOOKUP.set(alias, group.product);
  }
}

function stripCookingContextSuffixes(raw: string): string {
  return normalizeIngredientName(raw)
    .replace(/\s*\((?:cheesecake|chocoladecake|frosting|optioneel)\)\s*/g, ' ')
    .replace(
      /\s+(?:om te bakken en roosteren|om te bakken|om in te bakken|om te paneren|om in te vetten|om te bestuiven|om de broodjes te toasten|om de bollen te besmeren|naar smaak)$/g,
      ''
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function capitalizeFirst(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

export function canonicalizeShoppingProduct(
  rawName: string,
  afdeling: SupermarketSection
): { bucketKey: string; product: CanonicalProduct } {
  const stripped = stripCookingContextSuffixes(rawName);
  const matched = SYNONYM_LOOKUP.get(stripped);
  if (matched) {
    return {
      bucketKey: `${afdeling}::${matched.key}`,
      product: matched,
    };
  }
  return {
    bucketKey: `${afdeling}::${slugifyPantryLabel(stripped || rawName)}`,
    product: {
      key: slugifyPantryLabel(stripped || rawName),
      displayName: capitalizeFirst(stripped || rawName),
    },
  };
}

function normalizeUnitBucket(unit: string | null): string {
  const clean = (unit ?? '').trim().toLowerCase();
  if (!clean || clean === 'stuk' || clean === 'stuks') return 'stuks';
  if (clean === 'gr' || clean === 'g' || clean === 'gram') return 'gram';
  return clean;
}

const UNIT_SORT_ORDER: Record<string, number> = {
  gram: 1,
  ml: 2,
  stuks: 3,
  el: 4,
  tl: 5,
};

function formatBucketQuantity(
  unitSums: Map<string, number>,
  hasNonScalable: boolean,
  product: CanonicalProduct
): string | null {
  if (unitSums.size === 0) {
    return null;
  }

  const orderedUnits = Array.from(unitSums.entries()).sort((a, b) => {
    const rankA = UNIT_SORT_ORDER[a[0]] ?? 50;
    const rankB = UNIT_SORT_ORDER[b[0]] ?? 50;
    if (rankA !== rankB) return rankA - rankB;
    return a[0].localeCompare(b[0]);
  });

  const parts: string[] = [];
  for (const [unitKey, rawSum] of orderedUnits) {
    if (rawSum <= 0) continue;
    const rounded = roundCulinaryAmount(rawSum, unitKey === 'stuks' ? 'stuks' : unitKey);
    const numText = formatAmount(rounded);

    if (unitKey === 'stuks') {
      if (product.countUnitSingular && product.countUnitPlural) {
        const unitLabel =
          rounded <= 1 ? product.countUnitSingular : product.countUnitPlural;
        parts.push(`${numText} ${unitLabel}`);
      } else {
        const unitLabel = formatUnitForAmount('stuks', rounded);
        parts.push(unitLabel ? `${numText} ${unitLabel}` : numText);
      }
    } else {
      const unitLabel = formatUnitForAmount(unitKey, rounded);
      parts.push(unitLabel ? `${numText} ${unitLabel}` : numText);
    }
  }

  if (parts.length === 0) return null;
  const joined = parts.join(' + ');
  return hasNonScalable ? `${joined} (+ extra)` : joined;
}

export function buildRecipeUrlForEntry(entry: ShoppingListEntry): string {
  const params = new URLSearchParams();
  if (entry.variantId && entry.variantId !== BASIS_VARIANT_ID) {
    params.set('variant', entry.variantId);
  }
  if (entry.addonIds.length > 0) {
    params.set('erbij', entry.addonIds.join(','));
  }
  const qs = params.toString();
  return qs ? `/recept/${entry.recipeId}?${qs}` : `/recept/${entry.recipeId}`;
}

interface RawAggBucket {
  key: string;
  afdeling: SupermarketSection;
  product: CanonicalProduct;
  unitSums: Map<string, number>;
  hasNonScalable: boolean;
  sourceTitles: Set<string>;
  isInPantry: boolean;
  pantryIds: Set<string>;
  estimatedPackPrice: number;
}

/**
 * Bouwt de volledige samengevoegde boodschappenlijst over alle gekozen gerechten + eigen losse items,
 * met live koppeling aan de persoonlijke voorraadkast.
 */
export function buildShoppingList(
  state: ShoppingListStorageState,
  allRecipes: Recipe[],
  catalog: PantryCatalogIndex,
  activePantryIds: ReadonlySet<string>
): BuiltShoppingList {
  const recipeById = new Map<string, Recipe>(allRecipes.map((r) => [r.id, r]));
  const forceBuySet = new Set(state.forceBuyKeys);

  const resolvedEntries: ResolvedShoppingEntry[] = [];
  const rawBuckets = new Map<string, RawAggBucket>();
  const allPantryIdsForDrawer = new Set<string>();
  let estimatedCostSum = 0;

  for (const entry of state.entries) {
    const baseRecipe = recipeById.get(entry.recipeId);
    if (!baseRecipe) continue;

    const variantRes = resolveRecipeVariant(baseRecipe, entry.variantId);
    const activePrimaryRecipe = variantRes.active.recipe;
    const addons = entry.addonIds
      .map((addonId) => recipeById.get(addonId))
      .filter((r): r is Recipe => r !== undefined && r.id !== baseRecipe.id);

    const shortBase = getShortRecipeTitle(baseRecipe.titel);
    const displayTitle =
      addons.length > 0
        ? `${baseRecipe.titel} + ${addons
            .map((a) => getShortRecipeTitle(a.titel))
            .join(' + ')}`
        : baseRecipe.titel;

    resolvedEntries.push({
      entry,
      baseRecipe,
      variantId: variantRes.active.id,
      variantLabel: variantRes.hasVariants ? variantRes.active.label : null,
      hasVariants: variantRes.hasVariants,
      activePrimaryRecipe,
      addons,
      displayTitle,
      recipeUrl: buildRecipeUrlForEntry(entry),
    });

    const entryComponents = [activePrimaryRecipe, ...addons];
    const entryCost = calculateDynamicMealCost(
      entryComponents,
      catalog,
      activePantryIds
    ).estimatedCost;
    estimatedCostSum += entryCost;

    for (let compIdx = 0; compIdx < entryComponents.length; compIdx++) {
      const comp = entryComponents[compIdx];
      const sourceLabel =
        compIdx === 0 ? shortBase : getShortRecipeTitle(comp.titel);
      const scaleFactor =
        comp.basisPersonen > 0 ? entry.personen / comp.basisPersonen : 1;

      for (const group of comp.boodschappen) {
        for (const rawItem of group.items) {
          // Defensief vangnet: splits een eventueel legacy "Peper en zout"-item altijd in los Zout + Zwarte peper
          const expandedItems = isLegacySaltAndPepperName(rawItem.name)
            ? [
                { ...rawItem, name: 'Zout', scalable: false, amount: null, unit: null },
                { ...rawItem, name: 'Zwarte peper', scalable: false, amount: null, unit: null },
              ]
            : [rawItem];

          for (const item of expandedItems) {
            const pantryRes = resolveGroceryItemPantry(
              item,
              group.afdeling,
              catalog,
              activePantryIds
            );

            for (const pid of pantryRes.pantryIds) {
              allPantryIdsForDrawer.add(pid);
            }

            // Kraanwater hoort niet op een supermarkt-boodschappenlijst
            if (pantryRes.alwaysAvailable) {
              continue;
            }

            const { bucketKey, product } = canonicalizeShoppingProduct(
              item.name,
              group.afdeling
            );

            let bucket = rawBuckets.get(bucketKey);
            if (!bucket) {
              bucket = {
                key: bucketKey,
                afdeling: group.afdeling,
                product,
                unitSums: new Map<string, number>(),
                hasNonScalable: false,
                sourceTitles: new Set<string>(),
                isInPantry: pantryRes.isInPantry,
                pantryIds: new Set<string>(),
                estimatedPackPrice: pantryRes.estimatedPackPrice,
              };
              rawBuckets.set(bucketKey, bucket);
            } else {
              bucket.isInPantry = bucket.isInPantry && pantryRes.isInPantry;
            }

            for (const pid of pantryRes.pantryIds) {
              bucket.pantryIds.add(pid);
            }
            bucket.sourceTitles.add(sourceLabel);

            if (item.scalable && item.amount !== null) {
              const unitKey = normalizeUnitBucket(item.unit);
              const scaled = item.amount * scaleFactor;
              bucket.unitSums.set(unitKey, (bucket.unitSums.get(unitKey) ?? 0) + scaled);
            } else {
              bucket.hasNonScalable = true;
            }
          }
        }
      }
    }
  }

  const toBuyBySection = new Map<ShoppingListSection, AggregatedShoppingItem[]>();
  const pantryCheckItems: AggregatedShoppingItem[] = [];
  let forcedBuyExtraCost = 0;

  for (const bucket of rawBuckets.values()) {
    const quantityText = formatBucketQuantity(
      bucket.unitSums,
      bucket.hasNonScalable,
      bucket.product
    );
    const quantitySignature = quantityText ?? 'non-scalable';
    const isForcedToBuy = bucket.isInPantry && forceBuySet.has(bucket.key);

    if (isForcedToBuy) {
      forcedBuyExtraCost += bucket.estimatedPackPrice;
    }

    const checkedMeta = state.checkedItems[bucket.key];
    const isChecked =
      Boolean(checkedMeta) && checkedMeta.quantitySignature === quantitySignature;
    const wasQuantityChanged =
      Boolean(checkedMeta) && checkedMeta.quantitySignature !== quantitySignature;

    const aggregated: AggregatedShoppingItem = {
      key: bucket.key,
      afdeling: bucket.afdeling,
      displayName: bucket.product.displayName,
      quantityText,
      quantitySignature,
      sourceTitles: Array.from(bucket.sourceTitles),
      isCustom: false,
      isInPantry: bucket.isInPantry,
      isForcedToBuy,
      pantryIds: Array.from(bucket.pantryIds),
      isChecked,
      wasQuantityChanged,
    };

    if (bucket.isInPantry && !isForcedToBuy) {
      pantryCheckItems.push(aggregated);
    } else {
      if (!toBuyBySection.has(bucket.afdeling)) {
        toBuyBySection.set(bucket.afdeling, []);
      }
      toBuyBySection.get(bucket.afdeling)!.push(aggregated);
    }
  }

  // Eigen losse supermarkt-items toevoegen
  for (const custom of state.customItems) {
    const key = `custom:${custom.id}`;
    const quantitySignature = 'custom';
    const checkedMeta = state.checkedItems[key];
    const isChecked =
      Boolean(checkedMeta) && checkedMeta.quantitySignature === quantitySignature;

    const aggregated: AggregatedShoppingItem = {
      key,
      afdeling: custom.afdeling,
      displayName: custom.label,
      quantityText: null,
      quantitySignature,
      sourceTitles: ['Eigen item'],
      isCustom: true,
      customItemId: custom.id,
      isInPantry: false,
      isForcedToBuy: false,
      pantryIds: [],
      isChecked,
      wasQuantityChanged: false,
    };

    if (!toBuyBySection.has(custom.afdeling)) {
      toBuyBySection.set(custom.afdeling, []);
    }
    toBuyBySection.get(custom.afdeling)!.push(aggregated);
  }

  const toBuyGroups: ShoppingListGroup[] = [];
  let totalToBuyCount = 0;
  let checkedToBuyCount = 0;

  for (const section of SHOPPING_LIST_SECTIONS) {
    const items = toBuyBySection.get(section);
    if (!items || items.length === 0) continue;
    items.sort((a, b) => a.displayName.localeCompare(b.displayName, 'nl'));
    totalToBuyCount += items.length;
    checkedToBuyCount += items.filter((i) => i.isChecked).length;
    toBuyGroups.push({ afdeling: section, items });
  }

  pantryCheckItems.sort((a, b) => {
    const secA = SHOPPING_LIST_SECTIONS.indexOf(a.afdeling);
    const secB = SHOPPING_LIST_SECTIONS.indexOf(b.afdeling);
    if (secA !== secB) return secA - secB;
    return a.displayName.localeCompare(b.displayName, 'nl');
  });

  const remainingToBuyCount = totalToBuyCount - checkedToBuyCount;
  const estimatedCost =
    totalToBuyCount === 0 && resolvedEntries.length > 0
      ? 0
      : Math.round((estimatedCostSum + forcedBuyExtraCost) * 100) / 100;

  return {
    resolvedEntries,
    toBuyGroups,
    pantryCheckItems,
    pantryIdsForDrawer: Array.from(allPantryIdsForDrawer),
    totalToBuyCount,
    checkedToBuyCount,
    remainingToBuyCount,
    pantryCheckCount: pantryCheckItems.length,
    estimatedCost,
  };
}

export function buildShoppingListClipboardText(built: BuiltShoppingList): string {
  const dishLines = built.resolvedEntries.map((r) => {
    const variantPart = r.variantLabel ? ` (${r.variantLabel})` : '';
    return `• ${r.displayTitle}${variantPart} — ${r.entry.personen} ${
      r.entry.personen === 1 ? 'persoon' : 'personen'
    }`;
  });

  const headerLines = ['Boodschappenlijst'];
  if (dishLines.length > 0) {
    headerLines.push('', 'Gerechten:', ...dishLines);
  }

  const sections: string[] = [];
  for (const group of built.toBuyGroups) {
    const remaining = group.items.filter((i) => !i.isChecked);
    if (remaining.length === 0) continue;
    const lines = remaining.map((item) =>
      item.quantityText
        ? `- ${item.quantityText} ${item.displayName}`
        : `- ${item.displayName}`
    );
    sections.push(`${group.afdeling}\n${lines.join('\n')}`);
  }

  if (sections.length === 0) {
    return `${headerLines.join('\n')}\n\nAlles staat al in huis of is afgevinkt.`;
  }

  return `${headerLines.join('\n')}\n\n${sections.join('\n\n')}`;
}

// --- Winkelen afronden -> Voorraad aanvullen ---

export interface FinishShoppingDirectItem {
  pantryId: string;
  label: string;
  afdeling: SupermarketSection;
  /** Optionele bron-/hoeveelheidsweergave voor herkenbaarheid in de drawer */
  detailText: string | null;
  /** Gekoppelde afgevinkte keys (zodat gedeeltelijk overslaan op /recept/:id alleen overgezette vinkjes wist) */
  sourceCheckedKeys: string[];
}

export interface FinishShoppingChoiceItem {
  key: string;
  promptLabel: string;
  sourceCheckedKeys: string[];
  options: Array<{
    pantryId: string;
    label: string;
    afdeling: SupermarketSection;
  }>;
}

export interface FinishShoppingOptionalCustomItem {
  customItemId: string;
  label: string;
  afdeling: SupermarketSection;
}

export interface FinishShoppingPlan {
  /** Directe recept- & catalogus-items die nog niet op voorraad staan (standaard aangevinkt) */
  toAddToPantry: FinishShoppingDirectItem[];
  /** Afgevinkte OF-keuzes waarbij meerdere alternatieven uit stonden */
  choiceItems: FinishShoppingChoiceItem[];
  /** Afgevinkte items die al op voorraad stonden (bijv. via "Toch halen") */
  alreadyInPantryForced: Array<{ key: string; label: string }>;
  /** Afgevinkte losse voedingsitems zonder catalogusmatch (standaard uitgevinkt) */
  optionalCustomFood: FinishShoppingOptionalCustomItem[];
  /** Afgevinkte Overig (non-food) items -> worden afgerond en nooit in voorraad gezet */
  nonFoodSkipped: Array<{ customItemId: string; label: string }>;
  /** Keys/ID's die opgeruimd worden bij bevestigen */
  checkedItemKeys: string[];
  checkedForceBuyKeys: string[];
  checkedCustomItemIds: string[];
  totalCheckedCount: number;
  isAllCheckedInCart: boolean;
}

/**
 * Classificeert alle afgevinkte items op `/boodschappen` in een overzichtelijk plan
 * voor de "Klaar met winkelen"-drawer.
 */
export function buildFinishShoppingPlan(
  built: BuiltShoppingList,
  catalog: PantryCatalogIndex,
  activePantryIds: ReadonlySet<string>
): FinishShoppingPlan {
  const directByPantryId = new Map<string, FinishShoppingDirectItem>();
  const choiceItems: FinishShoppingChoiceItem[] = [];
  const seenChoiceKeys = new Set<string>();
  const alreadyInPantryForced: Array<{ key: string; label: string }> = [];
  const seenAlreadyKeys = new Set<string>();
  const optionalCustomFood: FinishShoppingOptionalCustomItem[] = [];
  const nonFoodSkipped: Array<{ customItemId: string; label: string }> = [];
  const checkedItemKeys: string[] = [];
  const checkedForceBuyKeys: string[] = [];
  const checkedCustomItemIds: string[] = [];
  let totalCheckedCount = 0;

  const registerDirect = (
    pantryId: string,
    detailText: string | null,
    checkedKey: string
  ) => {
    const existing = directByPantryId.get(pantryId);
    if (existing) {
      if (!existing.sourceCheckedKeys.includes(checkedKey)) {
        existing.sourceCheckedKeys.push(checkedKey);
      }
      return;
    }
    const entry = catalog.byId.get(pantryId);
    if (!entry) return;
    directByPantryId.set(pantryId, {
      pantryId: entry.id,
      label: entry.label,
      afdeling: entry.afdeling,
      detailText,
      sourceCheckedKeys: [checkedKey],
    });
  };

  for (const group of built.toBuyGroups) {
    for (const item of group.items) {
      if (!item.isChecked) continue;
      totalCheckedCount += 1;
      checkedItemKeys.push(item.key);

      if (item.isForcedToBuy) {
        checkedForceBuyKeys.push(item.key);
      }

      // 1. Los zelf-toegevoegd supermarktitem
      if (item.isCustom && item.customItemId) {
        checkedCustomItemIds.push(item.customItemId);
        if (item.afdeling === 'Overig') {
          nonFoodSkipped.push({
            customItemId: item.customItemId,
            label: item.displayName,
          });
          continue;
        }

        const matchedId = catalog.aliasToId.get(
          normalizeIngredientName(item.displayName)
        );
        if (matchedId) {
          if (activePantryIds.has(matchedId)) {
            if (!seenAlreadyKeys.has(matchedId)) {
              seenAlreadyKeys.add(matchedId);
              alreadyInPantryForced.push({
                key: item.key,
                label: catalog.byId.get(matchedId)?.label ?? item.displayName,
              });
            }
          } else {
            registerDirect(matchedId, 'Los item', item.key);
          }
        } else {
          optionalCustomFood.push({
            customItemId: item.customItemId,
            label: item.displayName,
            afdeling: item.afdeling,
          });
        }
        continue;
      }

      // 2. Recept-ingrediënt (1 of meerdere voorraad-ID's)
      if (item.pantryIds.length > 0) {
        const missingIds = item.pantryIds.filter((id) => !activePantryIds.has(id));
        if (missingIds.length === 0) {
          if (!seenAlreadyKeys.has(item.key)) {
            seenAlreadyKeys.add(item.key);
            alreadyInPantryForced.push({
              key: item.key,
              label: item.displayName,
            });
          }
        } else if (missingIds.length === 1) {
          registerDirect(missingIds[0], item.quantityText, item.key);
        } else if (!seenChoiceKeys.has(item.key)) {
          seenChoiceKeys.add(item.key);
          const options = missingIds
            .map((id) => catalog.byId.get(id))
            .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
            .map((entry) => ({
              pantryId: entry.id,
              label: entry.label,
              afdeling: entry.afdeling,
            }));
          if (options.length === 1) {
            registerDirect(options[0].pantryId, item.quantityText, item.key);
          } else if (options.length > 1) {
            choiceItems.push({
              key: item.key,
              promptLabel: item.displayName,
              sourceCheckedKeys: [item.key],
              options,
            });
          }
        }
        continue;
      }

      // 3. Defensieve fallback (item zonder voorraad-ID)
      const fallbackId = catalog.aliasToId.get(
        normalizeIngredientName(item.displayName)
      );
      if (fallbackId && !activePantryIds.has(fallbackId)) {
        registerDirect(fallbackId, item.quantityText, item.key);
      }
    }
  }

  const toAddToPantry = Array.from(directByPantryId.values()).sort((a, b) => {
    const secDiff =
      SUPERMARKET_SECTIONS.indexOf(a.afdeling) -
      SUPERMARKET_SECTIONS.indexOf(b.afdeling);
    if (secDiff !== 0) return secDiff;
    return a.label.localeCompare(b.label, 'nl');
  });

  return {
    toAddToPantry,
    choiceItems,
    alreadyInPantryForced,
    optionalCustomFood,
    nonFoodSkipped,
    checkedItemKeys,
    checkedForceBuyKeys,
    checkedCustomItemIds,
    totalCheckedCount,
    isAllCheckedInCart:
      built.totalToBuyCount > 0 && built.remainingToBuyCount === 0,
  };
}

/**
 * Bouwt exact hetzelfde `FinishShoppingPlan` voor eenmalig afgevinkte te-halen items
 * op een losse receptpagina (`/recept/:id`).
 */
export function buildRecipeFinishShoppingPlan(
  meal: ComposedMeal,
  checkedGroceryKeys: ReadonlySet<string>,
  catalog: PantryCatalogIndex,
  activePantryIds: ReadonlySet<string>
): FinishShoppingPlan {
  const directByPantryId = new Map<string, FinishShoppingDirectItem>();
  const choiceItems: FinishShoppingChoiceItem[] = [];
  const seenChoiceKeys = new Set<string>();
  const checkedItemKeys: string[] = [];
  let totalCheckedCount = 0;

  const registerRecipeDirect = (
    pantryId: string,
    detailText: string | null,
    checkedKey: string
  ) => {
    const existing = directByPantryId.get(pantryId);
    if (existing) {
      if (!existing.sourceCheckedKeys.includes(checkedKey)) {
        existing.sourceCheckedKeys.push(checkedKey);
      }
      return;
    }
    const entry = catalog.byId.get(pantryId);
    if (!entry) return;
    directByPantryId.set(pantryId, {
      pantryId: entry.id,
      label: entry.label,
      afdeling: entry.afdeling,
      detailText,
      sourceCheckedKeys: [checkedKey],
    });
  };

  for (const group of meal.allGroceryGroups) {
    for (const item of group.items) {
      if (item.inVoorraad || !checkedGroceryKeys.has(item.key)) continue;
      const res = resolveGroceryItemPantry(
        { name: item.nameText, inVoorraad: item.inVoorraad },
        group.afdeling,
        catalog,
        activePantryIds
      );
      if (res.alwaysAvailable || res.isInPantry) continue;

      totalCheckedCount += 1;
      checkedItemKeys.push(item.key);

      const missingIds = res.pantryIds.filter((id) => !activePantryIds.has(id));
      if (missingIds.length === 1) {
        registerRecipeDirect(missingIds[0], item.quantityText, item.key);
      } else if (missingIds.length > 1 && !seenChoiceKeys.has(item.key)) {
        seenChoiceKeys.add(item.key);
        const options = missingIds
          .map((id) => catalog.byId.get(id))
          .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry))
          .map((entry) => ({
            pantryId: entry.id,
            label: entry.label,
            afdeling: entry.afdeling,
          }));
        if (options.length === 1) {
          registerRecipeDirect(options[0].pantryId, item.quantityText, item.key);
        } else if (options.length > 1) {
          choiceItems.push({
            key: item.key,
            promptLabel: item.nameText,
            sourceCheckedKeys: [item.key],
            options,
          });
        }
      }
    }
  }

  const toAddToPantry = Array.from(directByPantryId.values()).sort((a, b) => {
    const secDiff =
      SUPERMARKET_SECTIONS.indexOf(a.afdeling) -
      SUPERMARKET_SECTIONS.indexOf(b.afdeling);
    if (secDiff !== 0) return secDiff;
    return a.label.localeCompare(b.label, 'nl');
  });

  return {
    toAddToPantry,
    choiceItems,
    alreadyInPantryForced: [],
    optionalCustomFood: [],
    nonFoodSkipped: [],
    checkedItemKeys,
    checkedForceBuyKeys: [],
    checkedCustomItemIds: [],
    totalCheckedCount,
    isAllCheckedInCart: false,
  };
}

export interface CompleteCheckedShoppingOptions {
  checkedItemKeys: readonly string[];
  checkedCustomItemIds: readonly string[];
  checkedForceBuyKeys: readonly string[];
  clearAllEntries?: boolean;
}

/**
 * Ruimt na "Klaar met winkelen" uitsluitend de afgevinkte winkelvinkjes, `Toch halen`-vlaggen
 * en gekochte losse items op (met tombstones voor Gist-sync). Niet-afgevinkte items en
 * gekozen gerechten blijven intact, tenzij `clearAllEntries: true` is gekozen.
 */
export function completeCheckedShoppingItemsState(
  prev: ShoppingListStorageState,
  options: CompleteCheckedShoppingOptions,
  nowIso: string = new Date().toISOString()
): ShoppingListStorageState {
  const nextChecked = { ...prev.checkedItems };
  const nextCheckedTs = { ...(prev.checkedUpdatedAt ?? {}) };
  for (const key of options.checkedItemKeys) {
    if (key in nextChecked) {
      delete nextChecked[key];
      nextCheckedTs[key] = nowIso;
    }
  }

  const forceBuyRemoveSet = new Set(options.checkedForceBuyKeys);
  const nextForceBuyTs = { ...(prev.forceBuyUpdatedAt ?? {}) };
  const nextForceBuyKeys = prev.forceBuyKeys.filter((k) => {
    if (forceBuyRemoveSet.has(k)) {
      nextForceBuyTs[k] = nowIso;
      return false;
    }
    return true;
  });

  const customRemoveSet = new Set(options.checkedCustomItemIds);
  const nextCustomTs = { ...(prev.customItemUpdatedAt ?? {}) };
  const nextDeletedCustom = { ...(prev.deletedCustomItemIds ?? {}) };
  const nextCustomItems = prev.customItems.filter((item) => {
    if (customRemoveSet.has(item.id)) {
      nextCustomTs[item.id] = nowIso;
      nextDeletedCustom[item.id] = nowIso;
      return false;
    }
    return true;
  });

  let nextEntries = prev.entries;
  const nextEntryTs = { ...(prev.entryUpdatedAt ?? {}) };
  const nextDeletedEntries = { ...(prev.deletedEntryIds ?? {}) };
  if (options.clearAllEntries && prev.entries.length > 0) {
    for (const entry of prev.entries) {
      nextEntryTs[entry.id] = nowIso;
      nextDeletedEntries[entry.id] = nowIso;
    }
    nextEntries = [];
  }

  return {
    ...prev,
    entries: nextEntries,
    customItems: nextCustomItems,
    checkedItems: nextChecked,
    forceBuyKeys: nextForceBuyKeys,
    updatedAt: nowIso,
    entryUpdatedAt: nextEntryTs,
    deletedEntryIds: nextDeletedEntries,
    customItemUpdatedAt: nextCustomTs,
    deletedCustomItemIds: nextDeletedCustom,
    checkedUpdatedAt: nextCheckedTs,
    forceBuyUpdatedAt: nextForceBuyTs,
  };
}
