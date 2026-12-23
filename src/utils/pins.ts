import { MAX_ADDONS, PrepViewMode } from './compose';
import { BASIS_VARIANT_ID } from './variants';

export const PINS_STORAGE_KEY = 'receptenboek:v1:pins';

const LEGACY_FALLBACK_TS = '1970-01-01T00:00:00.000Z';

export interface PinnedRecipeConfig {
  /** Gekozen niet-standaard variant (bijv. 'smoky-bbq'); weggelaten bij de standaardversie. */
  variantId?: string;
  /** Gekoppelde bijgerechten/sauzen (max. 2). */
  addonIds: string[];
  /** Alleen opgeslagen wanneer 'separate' actief is op een gecombineerd gerecht. */
  prepMode?: PrepViewMode;
  /** Optionele handmatig apart gezette component-ID's binnen een gecombineerd gerecht. */
  separateRecipeIds?: string[];
}

export interface PinnedRecipesState {
  version: 1;
  pinnedIds: string[];
  /** Optionele rijke configuratie (variant, erbij-combinatie, bereidingsmodus) per gepind recept-id. */
  configs?: Record<string, PinnedRecipeConfig>;
  updatedAt?: string;
  /** Per recept-id de ISO-timestamp van de laatste pin/update/unpin-actie (voor conflictloze cloud-sync). */
  itemUpdatedAt?: Record<string, string>;
}

export interface MergePinnedResult {
  merged: PinnedRecipesState;
  changedLocally: boolean;
  needsRemotePush: boolean;
}

export type TogglePinOutcome = 'pinned' | 'updated' | 'unpinned';

export function getDefaultPinnedState(): PinnedRecipesState {
  return {
    version: 1,
    pinnedIds: [],
  };
}

export function normalizePinnedConfig(
  raw: Partial<PinnedRecipeConfig> | null | undefined,
  primaryId: string,
  validIds?: ReadonlySet<string>
): PinnedRecipeConfig | undefined {
  if (!raw || typeof raw !== 'object') return undefined;

  const variantId =
    typeof raw.variantId === 'string' &&
    raw.variantId.trim().length > 0 &&
    raw.variantId.trim() !== BASIS_VARIANT_ID
      ? raw.variantId.trim()
      : undefined;

  const addonIds: string[] = [];
  if (Array.isArray(raw.addonIds)) {
    const seen = new Set<string>([primaryId]);
    for (const id of raw.addonIds) {
      if (addonIds.length >= MAX_ADDONS) break;
      if (typeof id !== 'string') continue;
      const clean = id.trim();
      if (!clean || seen.has(clean)) continue;
      if (validIds && !validIds.has(clean)) continue;
      seen.add(clean);
      addonIds.push(clean);
    }
  }

  const prepMode: PrepViewMode | undefined =
    addonIds.length > 0 && raw.prepMode === 'separate' ? 'separate' : undefined;

  let separateRecipeIds: string[] | undefined;
  if (addonIds.length > 0 && prepMode !== 'separate' && Array.isArray(raw.separateRecipeIds)) {
    const componentSet = new Set<string>([primaryId, ...addonIds]);
    separateRecipeIds = Array.from(
      new Set(
        raw.separateRecipeIds
          .filter(
            (id): id is string =>
              typeof id === 'string' && componentSet.has(id.trim())
          )
          .map((id) => id.trim())
      )
    );
  }

  if (!variantId && addonIds.length === 0) {
    return undefined;
  }

  return {
    ...(variantId ? { variantId } : {}),
    addonIds,
    ...(prepMode ? { prepMode } : {}),
    ...(separateRecipeIds !== undefined ? { separateRecipeIds } : {}),
  };
}

export function pinnedConfigsEqual(
  a: PinnedRecipeConfig | undefined,
  b: PinnedRecipeConfig | undefined
): boolean {
  const normA = a ?? { addonIds: [] };
  const normB = b ?? { addonIds: [] };

  if ((normA.variantId ?? null) !== (normB.variantId ?? null)) return false;
  if ((normA.prepMode ?? 'combined') !== (normB.prepMode ?? 'combined')) return false;

  const addonsA = [...normA.addonIds].sort();
  const addonsB = [...normB.addonIds].sort();
  if (
    addonsA.length !== addonsB.length ||
    addonsA.some((id, idx) => id !== addonsB[idx])
  ) {
    return false;
  }

  const sepA = normA.separateRecipeIds;
  const sepB = normB.separateRecipeIds;
  if ((sepA === undefined) !== (sepB === undefined)) return false;
  if (sepA && sepB) {
    const sortedSepA = [...sepA].sort();
    const sortedSepB = [...sepB].sort();
    if (
      sortedSepA.length !== sortedSepB.length ||
      sortedSepA.some((id, idx) => id !== sortedSepB[idx])
    ) {
      return false;
    }
  }

  return true;
}

/**
 * Bouwt een stabiele deep-link naar `/recept/:id` inclusief opgeslagen variant, bijgerechten en bereidingsmodus.
 */
export function buildPinnedRecipeHref(
  recipeId: string,
  config?: PinnedRecipeConfig
): string {
  const params = new URLSearchParams();
  if (config?.variantId) {
    params.set('variant', config.variantId);
  }
  if (config && config.addonIds.length > 0) {
    params.set('erbij', config.addonIds.join(','));
    if (config.prepMode === 'separate') {
      params.set('bereiding', 'apart');
    } else if (config.separateRecipeIds !== undefined) {
      params.set(
        'apart',
        config.separateRecipeIds.length === 0
          ? 'geen'
          : config.separateRecipeIds.join(',')
      );
    }
  }
  const query = params.toString();
  return query ? `/recept/${recipeId}?${query}` : `/recept/${recipeId}`;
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

function parseConfigsMap(
  raw: unknown,
  pinnedIdSet: ReadonlySet<string>
): Record<string, PinnedRecipeConfig> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, PinnedRecipeConfig> = {};
  let count = 0;
  for (const [recipeId, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!pinnedIdSet.has(recipeId)) continue;
    const normalized = normalizePinnedConfig(
      value as Partial<PinnedRecipeConfig>,
      recipeId
    );
    if (normalized) {
      out[recipeId] = normalized;
      count++;
    }
  }
  return count > 0 ? out : undefined;
}

export function parsePinnedRecipesState(raw: unknown): PinnedRecipesState {
  const fallback = getDefaultPinnedState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return fallback;
  }

  const parsed = raw as Record<string, unknown>;
  const pinnedIds = Array.isArray(parsed.pinnedIds)
    ? Array.from(
        new Set(
          parsed.pinnedIds.filter(
            (x): x is string => typeof x === 'string' && x.trim().length > 0
          )
        )
      )
    : [];

  const state: PinnedRecipesState = {
    version: 1,
    pinnedIds,
  };

  const configs = parseConfigsMap(parsed.configs, new Set(pinnedIds));
  if (configs) {
    state.configs = configs;
  }

  if (typeof parsed.updatedAt === 'string' && parsed.updatedAt.length > 0) {
    state.updatedAt = parsed.updatedAt;
  }

  const itemUpdatedAt = parseTimestampMap(parsed.itemUpdatedAt);
  if (itemUpdatedAt) {
    state.itemUpdatedAt = itemUpdatedAt;
  }

  return state;
}

export function loadPinnedRecipesState(): PinnedRecipesState {
  const fallback = getDefaultPinnedState();
  try {
    const raw = window.localStorage.getItem(PINS_STORAGE_KEY);
    if (!raw) return fallback;
    return parsePinnedRecipesState(JSON.parse(raw));
  } catch {
    return fallback;
  }
}

export function savePinnedRecipesState(state: PinnedRecipesState): void {
  try {
    window.localStorage.setItem(PINS_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Negeer opslagfouten (bijv. privémodus of quota)
  }
}

/**
 * Togglet of werkt een vastgezet recept (inclusief variant/erbij-combinatie) bij.
 * - Nog niet vastgezet -> vastzetten (bovenaan de lijst) met eventuele `config`.
 * - Al vastgezet + `config` meegegeven die afwijkt van opgeslagen config -> bijwerken (`Pin bijwerken`).
 * - Al vastgezet + geen `config` of exact dezelfde `config` -> losmaken (unpin).
 */
export function togglePinnedRecipeState(
  prev: PinnedRecipesState,
  recipeId: string,
  nowIso: string = new Date().toISOString(),
  config?: Partial<PinnedRecipeConfig>
): PinnedRecipesState {
  const isPinned = prev.pinnedIds.includes(recipeId);
  const normalizedIncoming =
    config !== undefined ? normalizePinnedConfig(config, recipeId) : undefined;
  const currentConfig = prev.configs?.[recipeId];

  const nextConfigs = { ...(prev.configs ?? {}) };

  if (!isPinned) {
    if (normalizedIncoming) {
      nextConfigs[recipeId] = normalizedIncoming;
    } else {
      delete nextConfigs[recipeId];
    }
    return {
      version: 1,
      pinnedIds: [recipeId, ...prev.pinnedIds],
      ...(Object.keys(nextConfigs).length > 0 ? { configs: nextConfigs } : {}),
      updatedAt: nowIso,
      itemUpdatedAt: {
        ...(prev.itemUpdatedAt ?? {}),
        [recipeId]: nowIso,
      },
    };
  }

  // Al vastgezet: update alleen wanneer een expliciete config is meegegeven die verschilt
  if (config !== undefined && !pinnedConfigsEqual(currentConfig, normalizedIncoming)) {
    if (normalizedIncoming) {
      nextConfigs[recipeId] = normalizedIncoming;
    } else {
      delete nextConfigs[recipeId];
    }
    return {
      version: 1,
      pinnedIds: [...prev.pinnedIds],
      ...(Object.keys(nextConfigs).length > 0 ? { configs: nextConfigs } : {}),
      updatedAt: nowIso,
      itemUpdatedAt: {
        ...(prev.itemUpdatedAt ?? {}),
        [recipeId]: nowIso,
      },
    };
  }

  // Unpin
  delete nextConfigs[recipeId];
  return {
    version: 1,
    pinnedIds: prev.pinnedIds.filter((id) => id !== recipeId),
    ...(Object.keys(nextConfigs).length > 0 ? { configs: nextConfigs } : {}),
    updatedAt: nowIso,
    itemUpdatedAt: {
      ...(prev.itemUpdatedAt ?? {}),
      [recipeId]: nowIso,
    },
  };
}

/**
 * Verwijdert een verwijderd (eigen) recept uit zowel `pinnedIds` als eventuele `addonIds`/`separateRecipeIds` van andere pins.
 */
export function removeRecipeFromPinsState(
  prev: PinnedRecipesState,
  deletedRecipeId: string,
  nowIso: string = new Date().toISOString()
): PinnedRecipesState {
  let changed = false;
  const nextItemUpdatedAt = { ...(prev.itemUpdatedAt ?? {}) };

  const wasPinned = prev.pinnedIds.includes(deletedRecipeId);
  const nextPinnedIds = wasPinned
    ? prev.pinnedIds.filter((id) => id !== deletedRecipeId)
    : [...prev.pinnedIds];
  if (wasPinned) {
    changed = true;
    nextItemUpdatedAt[deletedRecipeId] = nowIso;
  }

  const nextConfigs: Record<string, PinnedRecipeConfig> = {};
  if (prev.configs) {
    for (const [id, cfg] of Object.entries(prev.configs)) {
      if (id === deletedRecipeId) {
        changed = true;
        continue;
      }
      const hadRef =
        cfg.addonIds.includes(deletedRecipeId) ||
        Boolean(cfg.separateRecipeIds?.includes(deletedRecipeId));
      if (!hadRef) {
        nextConfigs[id] = cfg;
        continue;
      }
      changed = true;
      nextItemUpdatedAt[id] = nowIso;
      const cleaned = normalizePinnedConfig(
        {
          ...cfg,
          addonIds: cfg.addonIds.filter((a) => a !== deletedRecipeId),
          separateRecipeIds: cfg.separateRecipeIds?.filter(
            (s) => s !== deletedRecipeId
          ),
        },
        id
      );
      if (cleaned) {
        nextConfigs[id] = cleaned;
      }
    }
  }

  if (!changed) return prev;

  return {
    version: 1,
    pinnedIds: nextPinnedIds,
    ...(Object.keys(nextConfigs).length > 0 ? { configs: nextConfigs } : {}),
    updatedAt: nowIso,
    ...(Object.keys(nextItemUpdatedAt).length > 0
      ? { itemUpdatedAt: nextItemUpdatedAt }
      : {}),
  };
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

export function hasPinnedDiff(a: PinnedRecipesState, b: PinnedRecipesState): boolean {
  const setA = new Set(a.pinnedIds);
  const setB = new Set(b.pinnedIds);
  if (setA.size !== setB.size) return true;
  for (const id of setA) {
    if (!setB.has(id)) return true;
    if (!pinnedConfigsEqual(a.configs?.[id], b.configs?.[id])) return true;
  }
  return false;
}

/**
 * Conflictloze item-level merge (Last-Write-Wins per recept-ID, incl. opgeslagen combinatie-configs) voor vastgezette recepten.
 */
export function mergePinnedStates(
  local: PinnedRecipesState,
  remote: PinnedRecipesState
): MergePinnedResult {
  const localSet = new Set(local.pinnedIds);
  const remoteSet = new Set(remote.pinnedIds);
  const localTsMap = local.itemUpdatedAt ?? {};
  const remoteTsMap = remote.itemUpdatedAt ?? {};

  const allIds = new Set<string>([
    ...local.pinnedIds,
    ...remote.pinnedIds,
    ...Object.keys(localTsMap),
    ...Object.keys(remoteTsMap),
  ]);

  const mergedEntries: Array<{
    id: string;
    pinned: boolean;
    ts: string;
    config?: PinnedRecipeConfig;
  }> = [];
  const mergedItemUpdatedAt: Record<string, string> = {};

  for (const id of allIds) {
    const localPinned = localSet.has(id);
    const remotePinned = remoteSet.has(id);

    const localTs =
      localTsMap[id] ?? (localPinned ? local.updatedAt ?? LEGACY_FALLBACK_TS : undefined);
    const remoteTs =
      remoteTsMap[id] ??
      (remotePinned ? remote.updatedAt ?? LEGACY_FALLBACK_TS : undefined);

    let useRemote = false;
    let winningTs: string | undefined;

    if (!localTs && !remoteTs) {
      useRemote = false;
      winningTs = undefined;
    } else if (compareIsoTs(remoteTs, localTs) > 0) {
      useRemote = true;
      winningTs = remoteTs;
    } else {
      useRemote = false;
      winningTs = localTs;
    }

    if (winningTs) {
      mergedItemUpdatedAt[id] = winningTs;
    }

    const finalPinned = useRemote ? remotePinned : localPinned;
    if (finalPinned) {
      const winningConfig = normalizePinnedConfig(
        useRemote ? remote.configs?.[id] : local.configs?.[id],
        id
      );
      mergedEntries.push({
        id,
        pinned: true,
        ts: winningTs ?? LEGACY_FALLBACK_TS,
        ...(winningConfig ? { config: winningConfig } : {}),
      });
    }
  }

  // Sorteer nieuwst vastgezette recepten eerst (stabiele tie-break op lokale volgorde)
  const localOrder = new Map<string, number>(
    local.pinnedIds.map((id, idx) => [id, idx])
  );
  mergedEntries.sort((a, b) => {
    const tsCmp = compareIsoTs(b.ts, a.ts);
    if (tsCmp !== 0) return tsCmp;
    const locA = localOrder.get(a.id) ?? 9999;
    const locB = localOrder.get(b.id) ?? 9999;
    if (locA !== locB) return locA - locB;
    return a.id.localeCompare(b.id);
  });

  const mergedConfigs: Record<string, PinnedRecipeConfig> = {};
  for (const entry of mergedEntries) {
    if (entry.config) {
      mergedConfigs[entry.id] = entry.config;
    }
  }

  const latestOverallTs = maxIsoTs(local.updatedAt, remote.updatedAt);

  const merged: PinnedRecipesState = {
    version: 1,
    pinnedIds: mergedEntries.map((entry) => entry.id),
  };
  if (Object.keys(mergedConfigs).length > 0) {
    merged.configs = mergedConfigs;
  }
  if (latestOverallTs) {
    merged.updatedAt = latestOverallTs;
  }
  if (Object.keys(mergedItemUpdatedAt).length > 0) {
    merged.itemUpdatedAt = mergedItemUpdatedAt;
  }

  return {
    merged,
    changedLocally: hasPinnedDiff(local, merged),
    needsRemotePush: hasPinnedDiff(remote, merged),
  };
}
