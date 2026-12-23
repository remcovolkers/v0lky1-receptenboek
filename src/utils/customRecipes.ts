import {
  LEGACY_CATEGORY_MAP,
  RECIPE_CATEGORIES,
  Recipe,
  RecipeCategory,
} from '../types/recipe';
import {
  computeRecipeSignature,
  normalizeKeukens,
} from './recipeOverrides';
import { validateFullRecipe } from './recipeValidation';

export const CUSTOM_RECIPES_STORAGE_KEY = 'receptenboek:v1:custom-recipes';

export interface CustomRecipeEntry {
  recipe: Recipe;
  createdAt: string;
  updatedAt: string;
  source?: 'kookcoach' | 'manual';
  /** Signature zoals definitief gecommit naar GitHub main (ruimt automatisch op zodra Pages-build live is). */
  publishedSignature?: string;
  publishedAt?: string;
}

export interface CustomRecipesState {
  version: 1;
  byId: Record<string, CustomRecipeEntry>;
  /** Tombstones voor verwijderde eigen recepten zodat Gist-sync ze niet terughaalt. */
  deletedIds?: Record<string, string>;
  updatedAt?: string;
}

const LEGACY_FALLBACK_TS = '1970-01-01T00:00:00.000Z';
const VALID_CATEGORY_SET = new Set<string>(RECIPE_CATEGORIES);

export function getDefaultCustomRecipesState(): CustomRecipesState {
  return {
    version: 1,
    byId: {},
  };
}

export function slugifyRecipeTitle(raw: string): string {
  const slug = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
    .replace(/-+$/, '');
  return slug || 'eigen-recept';
}

/**
 * Garandeert een geldige, unieke slug die nooit botst met standaard- of andere eigen recepten.
 */
export function ensureUniqueRecipeSlug(
  desiredIdOrTitle: string,
  existingIds: ReadonlySet<string>
): string {
  const base = slugifyRecipeTitle(desiredIdOrTitle);
  if (!existingIds.has(base)) return base;

  let suffix = 2;
  while (existingIds.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

export function upsertCustomRecipeState(
  prev: CustomRecipesState,
  recipe: Recipe,
  nowIso: string,
  options?: { source?: 'kookcoach' | 'manual' }
): CustomRecipesState {
  const existing = prev.byId[recipe.id];
  const nextDeleted = prev.deletedIds ? { ...prev.deletedIds } : undefined;
  if (nextDeleted && recipe.id in nextDeleted) {
    delete nextDeleted[recipe.id];
  }

  const nextEntry: CustomRecipeEntry = {
    recipe,
    createdAt: existing?.createdAt ?? nowIso,
    updatedAt: nowIso,
    source: options?.source ?? existing?.source ?? 'kookcoach',
  };

  if (
    existing?.publishedSignature &&
    computeRecipeSignature(recipe) === existing.publishedSignature
  ) {
    nextEntry.publishedSignature = existing.publishedSignature;
    if (existing.publishedAt) {
      nextEntry.publishedAt = existing.publishedAt;
    }
  }

  return {
    version: 1,
    byId: {
      ...prev.byId,
      [recipe.id]: nextEntry,
    },
    ...(nextDeleted && Object.keys(nextDeleted).length > 0
      ? { deletedIds: nextDeleted }
      : {}),
    updatedAt: nowIso,
  };
}

export function deleteCustomRecipeState(
  prev: CustomRecipesState,
  recipeId: string,
  nowIso: string
): CustomRecipesState {
  if (!prev.byId[recipeId]) return prev;
  const nextById = { ...prev.byId };
  delete nextById[recipeId];

  return {
    version: 1,
    byId: nextById,
    deletedIds: {
      ...(prev.deletedIds ?? {}),
      [recipeId]: nowIso,
    },
    updatedAt: nowIso,
  };
}

export function restoreCustomRecipeSnapshotState(
  current: CustomRecipesState,
  snapshot: CustomRecipesState,
  recipeId: string,
  nowIso: string
): CustomRecipesState {
  const prevEntry = snapshot.byId[recipeId];
  const nextById = { ...current.byId };
  const nextDeleted = current.deletedIds ? { ...current.deletedIds } : {};

  if (prevEntry) {
    nextById[recipeId] = {
      ...prevEntry,
      updatedAt: nowIso,
    };
    delete nextDeleted[recipeId];
  } else {
    delete nextById[recipeId];
    nextDeleted[recipeId] = nowIso;
  }

  return {
    version: 1,
    byId: nextById,
    ...(Object.keys(nextDeleted).length > 0 ? { deletedIds: nextDeleted } : {}),
    updatedAt: nowIso,
  };
}

export function markCustomRecipePublishedState(
  prev: CustomRecipesState,
  recipeId: string,
  publishedSignature: string,
  nowIso: string
): CustomRecipesState {
  const existing = prev.byId[recipeId];
  if (!existing) return prev;

  return {
    version: 1,
    byId: {
      ...prev.byId,
      [recipeId]: {
        ...existing,
        publishedSignature,
        publishedAt: nowIso,
        updatedAt: nowIso,
      },
    },
    ...(prev.deletedIds ? { deletedIds: prev.deletedIds } : {}),
    updatedAt: nowIso,
  };
}

export function isCustomRecipePublishedPendingBuild(
  entry: CustomRecipeEntry | undefined,
  bundledBaseRecipe: Recipe | undefined
): boolean {
  if (!entry?.publishedSignature) return false;
  if (bundledBaseRecipe) return false;
  return computeRecipeSignature(entry.recipe) === entry.publishedSignature;
}

/**
 * Ruimt gepubliceerde eigen recepten automatisch op uit Gist/localStorage zodra
 * de nieuwe GitHub Pages build dat recept als vast bestand in `data/recepten/` bevat.
 */
export function prunePublishedCustomRecipesState(
  prev: CustomRecipesState,
  bundledBaseRecipes: Recipe[],
  nowIso: string
): { state: CustomRecipesState; prunedIds: string[] } {
  const bundledIds = new Set(bundledBaseRecipes.map((r) => r.id));
  const prunedIds: string[] = [];
  let nextById: Record<string, CustomRecipeEntry> | null = null;
  let nextDeleted = prev.deletedIds ? { ...prev.deletedIds } : undefined;

  for (const [id, entry] of Object.entries(prev.byId)) {
    if (!bundledIds.has(id)) continue;
    // Zodra het recept in de vaste build staat (zeker na publicatie), ruim het dubbele Gist-recept op
    if (entry.publishedSignature || bundledIds.has(id)) {
      prunedIds.push(id);
      if (!nextById) nextById = { ...prev.byId };
      delete nextById[id];
      nextDeleted = { ...(nextDeleted ?? {}), [id]: nowIso };
    }
  }

  if (!nextById) return { state: prev, prunedIds: [] };

  return {
    state: {
      version: 1,
      byId: nextById,
      ...(nextDeleted && Object.keys(nextDeleted).length > 0
        ? { deletedIds: nextDeleted }
        : {}),
      updatedAt: nowIso,
    },
    prunedIds,
  };
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function sanitizeStoredRecipe(raw: unknown): Recipe | null {
  if (!isPlainObject(raw)) return null;
  const candidate = { ...raw } as Record<string, unknown>;

  // Map eventuele legacy categorie-string veilig
  if (typeof candidate.categorie === 'string' && !VALID_CATEGORY_SET.has(candidate.categorie)) {
    const mapped = LEGACY_CATEGORY_MAP[candidate.categorie];
    candidate.categorie = mapped ?? ('Eenpansgerechten' satisfies RecipeCategory);
  }

  if (Array.isArray(candidate.keukens)) {
    const cleaned = normalizeKeukens(
      candidate.keukens.filter((k): k is string => typeof k === 'string')
    );
    if (cleaned.length > 0) {
      candidate.keukens = cleaned;
    } else {
      delete candidate.keukens;
    }
  } else {
    delete candidate.keukens;
  }

  if (
    candidate.bereidingsMoment !== 'direct' &&
    candidate.bereidingsMoment !== 'vooraf'
  ) {
    delete candidate.bereidingsMoment;
  }

  const typed = candidate as unknown as Recipe;
  const check = validateFullRecipe(typed, { allowLegacyMissingTiming: true });
  return check.valid ? typed : null;
}

export function parseCustomRecipesState(raw: unknown): CustomRecipesState {
  if (!isPlainObject(raw)) return getDefaultCustomRecipesState();

  const byId: Record<string, CustomRecipeEntry> = {};
  if (isPlainObject(raw.byId)) {
    for (const [key, entryRaw] of Object.entries(raw.byId)) {
      if (!isPlainObject(entryRaw) || !key.trim()) continue;
      const recipe = sanitizeStoredRecipe(entryRaw.recipe);
      if (!recipe) continue;

      const createdAt =
        typeof entryRaw.createdAt === 'string' && entryRaw.createdAt.length > 0
          ? entryRaw.createdAt
          : LEGACY_FALLBACK_TS;
      const updatedAt =
        typeof entryRaw.updatedAt === 'string' && entryRaw.updatedAt.length > 0
          ? entryRaw.updatedAt
          : createdAt;
      const source =
        entryRaw.source === 'kookcoach' || entryRaw.source === 'manual'
          ? entryRaw.source
          : 'kookcoach';
      const publishedSignature =
        typeof entryRaw.publishedSignature === 'string' &&
        entryRaw.publishedSignature.length > 0
          ? entryRaw.publishedSignature
          : undefined;
      const publishedAt =
        typeof entryRaw.publishedAt === 'string' && entryRaw.publishedAt.length > 0
          ? entryRaw.publishedAt
          : undefined;

      byId[recipe.id] = {
        recipe,
        createdAt,
        updatedAt,
        source,
        ...(publishedSignature ? { publishedSignature } : {}),
        ...(publishedAt ? { publishedAt } : {}),
      };
    }
  }

  const deletedIds: Record<string, string> = {};
  if (isPlainObject(raw.deletedIds)) {
    for (const [k, v] of Object.entries(raw.deletedIds)) {
      if (typeof v === 'string' && v.length > 0) {
        deletedIds[k] = v;
      }
    }
  }

  return {
    version: 1,
    byId,
    ...(Object.keys(deletedIds).length > 0 ? { deletedIds } : {}),
    ...(typeof raw.updatedAt === 'string' && raw.updatedAt.length > 0
      ? { updatedAt: raw.updatedAt }
      : {}),
  };
}

export function loadCustomRecipesState(): CustomRecipesState {
  try {
    const raw = window.localStorage.getItem(CUSTOM_RECIPES_STORAGE_KEY);
    if (!raw) return getDefaultCustomRecipesState();
    return parseCustomRecipesState(JSON.parse(raw));
  } catch {
    return getDefaultCustomRecipesState();
  }
}

export function saveCustomRecipesState(state: CustomRecipesState): void {
  try {
    window.localStorage.setItem(CUSTOM_RECIPES_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Negeer opslagfouten in privémodus/quota
  }
}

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

function normalizedCustomStateForDiff(state: CustomRecipesState): string {
  const keys = Object.keys(state.byId).sort();
  const orderedById: Record<string, CustomRecipeEntry> = {};
  for (const k of keys) orderedById[k] = state.byId[k];
  const delKeys = Object.keys(state.deletedIds ?? {}).sort();
  const orderedDel: Record<string, string> = {};
  for (const k of delKeys) orderedDel[k] = state.deletedIds![k];
  return JSON.stringify({ byId: orderedById, deletedIds: orderedDel });
}

export function mergeCustomRecipesStates(
  local: CustomRecipesState,
  remote: CustomRecipesState
): {
  merged: CustomRecipesState;
  changedLocally: boolean;
  needsRemotePush: boolean;
} {
  const localDel = local.deletedIds ?? {};
  const remoteDel = remote.deletedIds ?? {};
  const allIds = new Set<string>([
    ...Object.keys(local.byId),
    ...Object.keys(remote.byId),
    ...Object.keys(localDel),
    ...Object.keys(remoteDel),
  ]);

  const mergedById: Record<string, CustomRecipeEntry> = {};
  const mergedDel: Record<string, string> = {};

  for (const id of allIds) {
    const localEntry = local.byId[id];
    const remoteEntry = remote.byId[id];
    const deletedAt = maxIsoTs(localDel[id], remoteDel[id]);
    const localTs = localEntry?.updatedAt;
    const remoteTs = remoteEntry?.updatedAt;
    const latestPresentTs = maxIsoTs(localTs, remoteTs);

    if (deletedAt && (!latestPresentTs || compareIsoTs(deletedAt, latestPresentTs) >= 0)) {
      mergedDel[id] = deletedAt;
      continue;
    }

    if (remoteEntry && (!localEntry || compareIsoTs(remoteTs, localTs) > 0)) {
      mergedById[id] = remoteEntry;
    } else if (localEntry) {
      mergedById[id] = localEntry;
    }
  }

  const latestOverall = maxIsoTs(local.updatedAt, remote.updatedAt);
  const merged: CustomRecipesState = {
    version: 1,
    byId: mergedById,
    ...(Object.keys(mergedDel).length > 0 ? { deletedIds: mergedDel } : {}),
    ...(latestOverall ? { updatedAt: latestOverall } : {}),
  };

  const mergedSig = normalizedCustomStateForDiff(merged);
  return {
    merged,
    changedLocally: normalizedCustomStateForDiff(local) !== mergedSig,
    needsRemotePush: normalizedCustomStateForDiff(remote) !== mergedSig,
  };
}
