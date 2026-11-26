export const PINS_STORAGE_KEY = 'receptenboek:v1:pins';

const LEGACY_FALLBACK_TS = '1970-01-01T00:00:00.000Z';

export interface PinnedRecipesState {
  version: 1;
  pinnedIds: string[];
  updatedAt?: string;
  /** Per recept-id de ISO-timestamp van de laatste pin/unpin-actie (voor conflictloze cloud-sync) */
  itemUpdatedAt?: Record<string, string>;
}

export interface MergePinnedResult {
  merged: PinnedRecipesState;
  changedLocally: boolean;
  needsRemotePush: boolean;
}

export function getDefaultPinnedState(): PinnedRecipesState {
  return {
    version: 1,
    pinnedIds: [],
  };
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
 * Togglet een recept als vastgezet; nieuw gepinde recepten komen bovenaan de gepinde lijst.
 */
export function togglePinnedRecipeState(
  prev: PinnedRecipesState,
  recipeId: string,
  nowIso: string = new Date().toISOString()
): PinnedRecipesState {
  const isPinned = prev.pinnedIds.includes(recipeId);
  const nextPinnedIds = isPinned
    ? prev.pinnedIds.filter((id) => id !== recipeId)
    : [recipeId, ...prev.pinnedIds];

  return {
    version: 1,
    pinnedIds: nextPinnedIds,
    updatedAt: nowIso,
    itemUpdatedAt: {
      ...(prev.itemUpdatedAt ?? {}),
      [recipeId]: nowIso,
    },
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

function hasPinnedDiff(a: PinnedRecipesState, b: PinnedRecipesState): boolean {
  const setA = new Set(a.pinnedIds);
  const setB = new Set(b.pinnedIds);
  if (setA.size !== setB.size) return true;
  for (const id of setA) {
    if (!setB.has(id)) return true;
  }
  return false;
}

/**
 * Conflictloze item-level merge (Last-Write-Wins per recept-ID) voor vastgezette recepten.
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

  const mergedEntries: Array<{ id: string; pinned: boolean; ts: string }> = [];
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
      mergedEntries.push({ id, pinned: true, ts: winningTs ?? LEGACY_FALLBACK_TS });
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

  const latestOverallTs = maxIsoTs(local.updatedAt, remote.updatedAt);

  const merged: PinnedRecipesState = {
    version: 1,
    pinnedIds: mergedEntries.map((entry) => entry.id),
  };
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
