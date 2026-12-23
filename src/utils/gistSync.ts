import {
  CustomRecipesState,
  parseCustomRecipesState,
} from './customRecipes';
import {
  CustomPantryItem,
  DEFAULT_PANTRY_IDS,
  PantryStorageState,
  parsePantryStorageState,
} from './pantry';
import {
  parsePinnedRecipesState,
  PinnedRecipesState,
} from './pins';
import {
  parseRecipeOverridesState,
  RecipeOverridesState,
} from './recipeOverrides';
import {
  parseShoppingListState,
  ShoppingListStorageState,
} from './shoppingList';

export const SYNC_CONFIG_STORAGE_KEY = 'receptenboek:v1:sync-config';
export const GIST_FILENAME = 'receptenboek-voorraad.json';
export const GITHUB_GIST_API_BASE = 'https://api.github.com/gists';
export const GITHUB_NEW_TOKEN_URL =
  'https://github.com/settings/tokens/new?scopes=gist&description=Receptenboek+Voorraad+Sync';

const PAIRING_HASH_PREFIX = '#sync-setup=';
const LEGACY_FALLBACK_TS = '1970-01-01T00:00:00.000Z';

export type GistSyncStatus =
  | 'unconfigured'
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'error';

export type GistSyncErrorCode =
  | 'unauthorized'
  | 'forbidden'
  | 'rate_limit'
  | 'not_found'
  | 'invalid_data'
  | 'network'
  | 'unknown';

export class GistSyncError extends Error {
  readonly code: GistSyncErrorCode;
  readonly httpStatus?: number;
  readonly needsTokenRefresh: boolean;

  constructor(
    code: GistSyncErrorCode,
    message: string,
    options?: { httpStatus?: number; needsTokenRefresh?: boolean }
  ) {
    super(message);
    this.name = 'GistSyncError';
    this.code = code;
    this.httpStatus = options?.httpStatus;
    this.needsTokenRefresh = options?.needsTokenRefresh ?? false;
  }
}

export interface GistSyncConfig {
  version: 1;
  gistId: string;
  token: string;
  etag: string | null;
  lastSyncedAt: string | null;
  pendingPush: boolean;
}

export interface ExtraKitchenSyncData {
  pantry?: PantryStorageState;
  shoppingList?: ShoppingListStorageState;
}

export type ExtraKitchensSyncPayload = Record<string, ExtraKitchenSyncData>;

export interface GistFilePayload {
  app: 'v0lky1-receptenboek';
  schemaVersion: 1;
  pantry: PantryStorageState;
  pins?: PinnedRecipesState;
  shoppingList?: ShoppingListStorageState;
  recipeOverrides?: RecipeOverridesState;
  customRecipes?: CustomRecipesState;
  /** Aanvullende keukens (bijv. 'melany') — 'remco' blijft in de top-level pantry/shoppingList voor achterwaartse compatibiliteit. */
  kitchens?: ExtraKitchensSyncPayload;
}

export interface ParsedGistSyncData {
  pantry: PantryStorageState;
  pins: PinnedRecipesState | null;
  shoppingList: ShoppingListStorageState | null;
  recipeOverrides: RecipeOverridesState | null;
  customRecipes: CustomRecipesState | null;
  kitchens: ExtraKitchensSyncPayload | null;
}

export interface SyncPairingPayload {
  gistId?: string;
  token?: string;
  aiApiKey?: string;
  aiModel?: string;
  repoWriteToken?: string;
}

export interface MergePantryResult {
  merged: PantryStorageState;
  changedLocally: boolean;
  needsRemotePush: boolean;
}

export type FetchGistResult =
  | { notModified: true; etag: string | null }
  | {
      notModified: false;
      pantry: PantryStorageState;
      pins: PinnedRecipesState | null;
      shoppingList: ShoppingListStorageState | null;
      recipeOverrides: RecipeOverridesState | null;
      customRecipes: CustomRecipesState | null;
      kitchens: ExtraKitchensSyncPayload | null;
      etag: string | null;
      remoteUpdatedAt: string | null;
    };

export function loadSyncConfig(): GistSyncConfig | null {
  try {
    const raw = window.localStorage.getItem(SYNC_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (
      typeof parsed.gistId !== 'string' ||
      parsed.gistId.trim().length === 0 ||
      typeof parsed.token !== 'string' ||
      parsed.token.trim().length === 0
    ) {
      return null;
    }
    return {
      version: 1,
      gistId: parsed.gistId.trim(),
      token: parsed.token.trim(),
      etag: typeof parsed.etag === 'string' && parsed.etag.length > 0 ? parsed.etag : null,
      lastSyncedAt:
        typeof parsed.lastSyncedAt === 'string' && parsed.lastSyncedAt.length > 0
          ? parsed.lastSyncedAt
          : null,
      pendingPush: Boolean(parsed.pendingPush),
    };
  } catch {
    return null;
  }
}

export function saveSyncConfig(config: GistSyncConfig): void {
  try {
    window.localStorage.setItem(SYNC_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Negeer opslagfouten (bijv. privémodus of quota)
  }
}

export function clearSyncConfig(): void {
  try {
    window.localStorage.removeItem(SYNC_CONFIG_STORAGE_KEY);
  } catch {
    // Negeer opslagfouten
  }
}

/**
 * Haalt een schoon Gist-ID op uit zowel een kaal ID als een volledige gist.github.com URL.
 */
export function extractGistId(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';

  // Ondersteun bijv. https://gist.github.com/gebruiker/abcdef1234567890
  const urlMatch = trimmed.match(/gist\.github\.com\/(?:[^/\s#?]+\/)?([a-f0-9]{8,64})/i);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }

  // Kaal Gist-ID (alphanumeriek, minimaal 8 tekens)
  const cleanId = trimmed.replace(/^\/+|\/+$/g, '');
  if (/^[a-z0-9]{8,64}$/i.test(cleanId)) {
    return cleanId;
  }

  return '';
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

function hasFunctionalStateDiff(a: PantryStorageState, b: PantryStorageState): boolean {
  const addedA = [...a.addedIds].sort();
  const addedB = [...b.addedIds].sort();
  if (addedA.length !== addedB.length || addedA.some((v, i) => v !== addedB[i])) {
    return true;
  }

  const removedA = [...a.removedDefaultIds].sort();
  const removedB = [...b.removedDefaultIds].sort();
  if (
    removedA.length !== removedB.length ||
    removedA.some((v, i) => v !== removedB[i])
  ) {
    return true;
  }

  const customA = [...a.customItems].sort((x, y) => x.id.localeCompare(y.id));
  const customB = [...b.customItems].sort((x, y) => x.id.localeCompare(y.id));
  if (
    customA.length !== customB.length ||
    customA.some(
      (item, i) =>
        item.id !== customB[i].id ||
        item.label !== customB[i].label ||
        item.afdeling !== customB[i].afdeling
    )
  ) {
    return true;
  }

  const delA = Object.keys(a.deletedCustomIds ?? {}).sort();
  const delB = Object.keys(b.deletedCustomIds ?? {}).sort();
  if (delA.length !== delB.length || delA.some((k, i) => k !== delB[i])) {
    return true;
  }

  return false;
}

/**
 * Conflictloze item-level merge (Last-Write-Wins per ingrediënt-ID + tombstones voor custom items).
 * Gelijktijdige offline wijzigingen op verschillende ingrediënten blijven beide behouden.
 */
export function mergePantryStates(
  local: PantryStorageState,
  remote: PantryStorageState
): MergePantryResult {
  const localAdded = new Set(local.addedIds);
  const remoteAdded = new Set(remote.addedIds);
  const localRemoved = new Set(local.removedDefaultIds);
  const remoteRemoved = new Set(remote.removedDefaultIds);

  const localItemTs = local.itemUpdatedAt ?? {};
  const remoteItemTs = remote.itemUpdatedAt ?? {};
  const localDeleted = local.deletedCustomIds ?? {};
  const remoteDeleted = remote.deletedCustomIds ?? {};

  // 1. Merge customItems + tombstones
  const localCustomMap = new Map<string, CustomPantryItem>(
    local.customItems.map((c) => [c.id, c])
  );
  const remoteCustomMap = new Map<string, CustomPantryItem>(
    remote.customItems.map((c) => [c.id, c])
  );
  const allCustomIds = new Set<string>([
    ...localCustomMap.keys(),
    ...remoteCustomMap.keys(),
    ...Object.keys(localDeleted),
    ...Object.keys(remoteDeleted),
  ]);

  const mergedCustomItems: CustomPantryItem[] = [];
  const mergedDeletedCustomIds: Record<string, string> = {};
  const deletedCustomSet = new Set<string>();

  for (const customId of allCustomIds) {
    const deletedAt = maxIsoTs(localDeleted[customId], remoteDeleted[customId]);
    const localPresentTs = localCustomMap.has(customId)
      ? localItemTs[customId] ?? local.updatedAt ?? LEGACY_FALLBACK_TS
      : undefined;
    const remotePresentTs = remoteCustomMap.has(customId)
      ? remoteItemTs[customId] ?? remote.updatedAt ?? LEGACY_FALLBACK_TS
      : undefined;
    const latestPresentTs = maxIsoTs(localPresentTs, remotePresentTs);

    if (deletedAt && (!latestPresentTs || compareIsoTs(deletedAt, latestPresentTs) >= 0)) {
      mergedDeletedCustomIds[customId] = deletedAt;
      deletedCustomSet.add(customId);
      continue;
    }

    const fromRemote =
      remoteCustomMap.has(customId) &&
      (!localCustomMap.has(customId) ||
        compareIsoTs(remotePresentTs, localPresentTs) > 0);
    const chosen = fromRemote
      ? remoteCustomMap.get(customId)!
      : localCustomMap.get(customId) ?? remoteCustomMap.get(customId)!;
    mergedCustomItems.push(chosen);
  }

  mergedCustomItems.sort((a, b) => a.label.localeCompare(b.label, 'nl'));

  // 2. Merge actieve/uitgezette status per item-ID
  const allTrackedIds = new Set<string>([
    ...localAdded,
    ...remoteAdded,
    ...localRemoved,
    ...remoteRemoved,
    ...Object.keys(localItemTs),
    ...Object.keys(remoteItemTs),
  ]);

  const mergedAddedIds: string[] = [];
  const mergedRemovedDefaultIds: string[] = [];
  const mergedItemUpdatedAt: Record<string, string> = {};

  for (const id of allTrackedIds) {
    if (deletedCustomSet.has(id)) {
      const delTs = mergedDeletedCustomIds[id];
      if (delTs) mergedItemUpdatedAt[id] = delTs;
      continue;
    }

    const isDefault = DEFAULT_PANTRY_IDS.has(id);
    const localChanged = isDefault ? localRemoved.has(id) : localAdded.has(id);
    const remoteChanged = isDefault ? remoteRemoved.has(id) : remoteAdded.has(id);

    const localTs =
      localItemTs[id] ?? (localChanged ? local.updatedAt ?? LEGACY_FALLBACK_TS : undefined);
    const remoteTs =
      remoteItemTs[id] ??
      (remoteChanged ? remote.updatedAt ?? LEGACY_FALLBACK_TS : undefined);

    let useRemote: boolean;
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

    const finalChanged = useRemote ? remoteChanged : localChanged;
    if (isDefault) {
      if (finalChanged) mergedRemovedDefaultIds.push(id);
    } else {
      if (finalChanged) mergedAddedIds.push(id);
    }
  }

  const latestOverallTs = maxIsoTs(local.updatedAt, remote.updatedAt);

  const merged: PantryStorageState = {
    version: 1,
    addedIds: mergedAddedIds.sort(),
    removedDefaultIds: mergedRemovedDefaultIds.sort(),
    customItems: mergedCustomItems,
  };

  if (latestOverallTs) {
    merged.updatedAt = latestOverallTs;
  }
  if (Object.keys(mergedItemUpdatedAt).length > 0) {
    merged.itemUpdatedAt = mergedItemUpdatedAt;
  }
  if (Object.keys(mergedDeletedCustomIds).length > 0) {
    merged.deletedCustomIds = mergedDeletedCustomIds;
  }

  return {
    merged,
    changedLocally: hasFunctionalStateDiff(local, merged),
    needsRemotePush: hasFunctionalStateDiff(remote, merged),
  };
}

function buildHeaders(token: string, extra?: Record<string, string>): HeadersInit {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'X-GitHub-Api-Version': '2022-11-28',
    ...extra,
  };
}

function mapHttpError(response: Response): GistSyncError {
  if (response.status === 401) {
    return new GistSyncError(
      'unauthorized',
      'Je GitHub-token is ongeldig of verlopen. Vernieuw je token om weer te synchroniseren.',
      { httpStatus: 401, needsTokenRefresh: true }
    );
  }
  if (response.status === 403) {
    const remaining = response.headers.get('X-RateLimit-Remaining');
    if (remaining === '0') {
      return new GistSyncError(
        'rate_limit',
        'GitHub-limiet tijdelijk bereikt. Probeer over een paar minuten opnieuw.',
        { httpStatus: 403 }
      );
    }
    return new GistSyncError(
      'forbidden',
      'Je GitHub-token mist de juiste "gist"-rechten. Maak een token aan met het vinkje bij gist.',
      { httpStatus: 403, needsTokenRefresh: true }
    );
  }
  if (response.status === 404) {
    return new GistSyncError(
      'not_found',
      'De gekoppelde privé-Gist is niet gevonden (verwijderd of geen toegang). Controleer het Gist-ID of start een nieuwe sync.',
      { httpStatus: 404 }
    );
  }
  return new GistSyncError(
    'unknown',
    `Synchroniseren met GitHub mislukte (HTTP ${response.status}). Probeer het zo opnieuw.`,
    { httpStatus: response.status }
  );
}

function serializeGistContent(
  state: PantryStorageState,
  pins?: PinnedRecipesState,
  shoppingList?: ShoppingListStorageState,
  recipeOverrides?: RecipeOverridesState,
  kitchens?: ExtraKitchensSyncPayload,
  customRecipes?: CustomRecipesState
): string {
  const payload: GistFilePayload = {
    app: 'v0lky1-receptenboek',
    schemaVersion: 1,
    pantry: state,
  };
  if (pins) {
    payload.pins = pins;
  }
  if (shoppingList) {
    payload.shoppingList = shoppingList;
  }
  if (recipeOverrides) {
    payload.recipeOverrides = recipeOverrides;
  }
  if (
    customRecipes &&
    (Object.keys(customRecipes.byId).length > 0 ||
      Object.keys(customRecipes.deletedIds ?? {}).length > 0)
  ) {
    payload.customRecipes = customRecipes;
  }
  if (kitchens && Object.keys(kitchens).length > 0) {
    payload.kitchens = kitchens;
  }
  return JSON.stringify(payload, null, 2);
}

export function parseGistSyncData(rawContent: string): ParsedGistSyncData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawContent);
  } catch {
    throw new GistSyncError(
      'invalid_data',
      'Het voorraadbestand in de GitHub Gist bevat ongeldige JSON.'
    );
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new GistSyncError(
      'invalid_data',
      'Onverwachte structuur in het GitHub Gist voorraadbestand.'
    );
  }

  const record = parsed as Record<string, unknown>;
  // Ondersteun zowel het ingepakte formaat ({ pantry, pins, shoppingList }) als een kaal PantryStorageState object
  const candidate =
    record.pantry && typeof record.pantry === 'object' ? record.pantry : record;
  const pins =
    record.pins && typeof record.pins === 'object'
      ? parsePinnedRecipesState(record.pins)
      : null;
  const shoppingList =
    record.shoppingList && typeof record.shoppingList === 'object'
      ? parseShoppingListState(record.shoppingList)
      : null;
  const recipeOverrides =
    record.recipeOverrides && typeof record.recipeOverrides === 'object'
      ? parseRecipeOverridesState(record.recipeOverrides)
      : null;
  const customRecipes =
    record.customRecipes && typeof record.customRecipes === 'object'
      ? parseCustomRecipesState(record.customRecipes)
      : null;

  let kitchens: ExtraKitchensSyncPayload | null = null;
  if (
    record.kitchens &&
    typeof record.kitchens === 'object' &&
    !Array.isArray(record.kitchens)
  ) {
    const parsedKitchens: ExtraKitchensSyncPayload = {};
    for (const [kId, kVal] of Object.entries(
      record.kitchens as Record<string, unknown>
    )) {
      if (!kId || !kVal || typeof kVal !== 'object' || Array.isArray(kVal)) {
        continue;
      }
      const kRec = kVal as Record<string, unknown>;
      const entry: ExtraKitchenSyncData = {};
      if (kRec.pantry && typeof kRec.pantry === 'object') {
        entry.pantry = parsePantryStorageState(kRec.pantry);
      }
      if (kRec.shoppingList && typeof kRec.shoppingList === 'object') {
        entry.shoppingList = parseShoppingListState(kRec.shoppingList);
      }
      if (entry.pantry || entry.shoppingList) {
        parsedKitchens[kId] = entry;
      }
    }
    if (Object.keys(parsedKitchens).length > 0) {
      kitchens = parsedKitchens;
    }
  }

  return {
    pantry: parsePantryStorageState(candidate),
    pins,
    shoppingList,
    recipeOverrides,
    customRecipes,
    kitchens,
  };
}

export function parseGistContent(rawContent: string): PantryStorageState {
  return parseGistSyncData(rawContent).pantry;
}

export async function createPantryGist(
  token: string,
  state: PantryStorageState,
  fetchImpl: typeof fetch = fetch,
  pins?: PinnedRecipesState,
  shoppingList?: ShoppingListStorageState,
  recipeOverrides?: RecipeOverridesState,
  kitchens?: ExtraKitchensSyncPayload,
  customRecipes?: CustomRecipesState
): Promise<{ gistId: string; etag: string | null; remoteUpdatedAt: string | null }> {
  const cleanToken = token.trim();
  if (!cleanToken) {
    throw new GistSyncError('unauthorized', 'Vul eerst een GitHub-token in.', {
      needsTokenRefresh: true,
    });
  }

  let response: Response;
  try {
    response = await fetchImpl(GITHUB_GIST_API_BASE, {
      method: 'POST',
      headers: buildHeaders(cleanToken, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        description:
          'Digitaal Receptenboek — Voorraad, Vastgezette Recepten, Boodschappen & Eigen Recepten',
        public: false,
        files: {
          [GIST_FILENAME]: {
            content: serializeGistContent(
              state,
              pins,
              shoppingList,
              recipeOverrides,
              kitchens,
              customRecipes
            ),
          },
        },
      }),
    });
  } catch {
    throw new GistSyncError(
      'network',
      'Geen verbinding met GitHub — controleer je internetverbinding.'
    );
  }

  if (!response.ok) {
    throw mapHttpError(response);
  }

  const data = (await response.json()) as { id?: string; updated_at?: string };
  if (!data?.id) {
    throw new GistSyncError(
      'invalid_data',
      'GitHub gaf geen Gist-ID terug bij het aanmaken.'
    );
  }

  return {
    gistId: data.id,
    etag: response.headers.get('ETag'),
    remoteUpdatedAt: data.updated_at ?? null,
  };
}

export async function fetchPantryGist(
  config: Pick<GistSyncConfig, 'gistId' | 'token' | 'etag'>,
  fetchImpl: typeof fetch = fetch,
  options?: { ignoreEtag?: boolean }
): Promise<FetchGistResult> {
  const extraHeaders: Record<string, string> = {};
  if (config.etag && !options?.ignoreEtag) {
    extraHeaders['If-None-Match'] = config.etag;
  }

  let response: Response;
  try {
    response = await fetchImpl(
      `${GITHUB_GIST_API_BASE}/${encodeURIComponent(config.gistId)}`,
      {
        method: 'GET',
        cache: 'no-store',
        headers: buildHeaders(config.token, extraHeaders),
      }
    );
  } catch {
    throw new GistSyncError(
      'network',
      'Offline — lokale gegevens blijven werken en worden gesynct zodra je weer bereik hebt.'
    );
  }

  if (response.status === 304) {
    return {
      notModified: true,
      etag: response.headers.get('ETag') ?? config.etag,
    };
  }

  if (!response.ok) {
    throw mapHttpError(response);
  }

  const data = (await response.json()) as {
    updated_at?: string;
    files?: Record<string, { filename?: string; content?: string }>;
  };

  const files = data.files ?? {};
  const preferredFile =
    files[GIST_FILENAME] ??
    Object.values(files).find((f) => f?.filename?.endsWith('.json')) ??
    Object.values(files)[0];

  if (!preferredFile || typeof preferredFile.content !== 'string') {
    throw new GistSyncError(
      'invalid_data',
      `Geen voorraadbestand (${GIST_FILENAME}) gevonden in deze Gist.`
    );
  }

  const parsed = parseGistSyncData(preferredFile.content);
  return {
    notModified: false,
    pantry: parsed.pantry,
    pins: parsed.pins,
    shoppingList: parsed.shoppingList,
    recipeOverrides: parsed.recipeOverrides,
    customRecipes: parsed.customRecipes,
    kitchens: parsed.kitchens,
    etag: response.headers.get('ETag'),
    remoteUpdatedAt: data.updated_at ?? null,
  };
}

export async function updatePantryGist(
  config: Pick<GistSyncConfig, 'gistId' | 'token'>,
  state: PantryStorageState,
  fetchImpl: typeof fetch = fetch,
  pins?: PinnedRecipesState,
  shoppingList?: ShoppingListStorageState,
  recipeOverrides?: RecipeOverridesState,
  kitchens?: ExtraKitchensSyncPayload,
  customRecipes?: CustomRecipesState
): Promise<{ etag: string | null; remoteUpdatedAt: string | null }> {
  let response: Response;
  try {
    response = await fetchImpl(
      `${GITHUB_GIST_API_BASE}/${encodeURIComponent(config.gistId)}`,
      {
        method: 'PATCH',
        headers: buildHeaders(config.token, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          files: {
            [GIST_FILENAME]: {
              content: serializeGistContent(
                state,
                pins,
                shoppingList,
                recipeOverrides,
                kitchens,
                customRecipes
              ),
            },
          },
        }),
      }
    );
  } catch {
    throw new GistSyncError(
      'network',
      'Offline — wijziging staat in de wachtrij en wordt gesynct zodra je weer bereik hebt.'
    );
  }

  if (!response.ok) {
    throw mapHttpError(response);
  }

  const data = (await response.json()) as { updated_at?: string };
  return {
    etag: response.headers.get('ETag'),
    remoteUpdatedAt: data.updated_at ?? null,
  };
}

function encodeBase64Url(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64Url(encoded: string): string {
  const padded = encoded
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(encoded.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

/**
 * Bouwt een privacy-veilige koppel-URL met het Gist-ID/token en optioneel de AI-koppeling
 * uitsluitend in het hash-fragment (URL-hashes worden nooit naar servers of GitHub Pages logs verzonden).
 */
export function buildSyncPairingUrl(
  gistId: string,
  token: string,
  baseUrl?: string,
  extras?: {
    aiApiKey?: string;
    aiModel?: string;
    repoWriteToken?: string;
  }
): string {
  const resolvedBase =
    baseUrl ??
    `${window.location.origin}${import.meta.env.BASE_URL.replace(/\/?$/, '/')}`;
  const body: Record<string, unknown> = { v: 1 };
  if (gistId.trim() && token.trim()) {
    body.g = gistId.trim();
    body.t = token.trim();
  }
  if (extras?.aiApiKey?.trim()) {
    body.a = extras.aiApiKey.trim();
    if (extras.aiModel?.trim()) {
      body.m = extras.aiModel.trim();
    }
  }
  if (extras?.repoWriteToken?.trim()) {
    body.r = extras.repoWriteToken.trim();
  }
  const encoded = encodeBase64Url(JSON.stringify(body));
  return `${resolvedBase}${PAIRING_HASH_PREFIX}${encoded}`;
}

export function parseSyncPairingHash(hash: string): SyncPairingPayload | null {
  if (!hash || !hash.startsWith(PAIRING_HASH_PREFIX)) return null;
  const rawEncoded = hash.slice(PAIRING_HASH_PREFIX.length).trim();
  if (!rawEncoded) return null;

  try {
    const json = decodeBase64Url(rawEncoded);
    const parsed = JSON.parse(json) as Record<string, unknown>;
    const hasGist =
      typeof parsed.g === 'string' &&
      extractGistId(parsed.g).length > 0 &&
      typeof parsed.t === 'string' &&
      parsed.t.trim().length > 0;
    const aiApiKey =
      typeof parsed.a === 'string' && parsed.a.trim().length > 0
        ? parsed.a.trim()
        : undefined;
    const aiModel =
      typeof parsed.m === 'string' && parsed.m.trim().length > 0
        ? parsed.m.trim()
        : undefined;
    const repoWriteToken =
      typeof parsed.r === 'string' && parsed.r.trim().length > 0
        ? parsed.r.trim()
        : undefined;

    if (!hasGist && !aiApiKey && !repoWriteToken) {
      return null;
    }

    return {
      ...(hasGist
        ? {
            gistId: extractGistId(parsed.g as string),
            token: (parsed.t as string).trim(),
          }
        : {}),
      ...(aiApiKey ? { aiApiKey } : {}),
      ...(aiModel ? { aiModel } : {}),
      ...(repoWriteToken ? { repoWriteToken } : {}),
    };
  } catch {
    return null;
  }
}

export function clearSyncPairingHashFromUrl(): void {
  try {
    if (
      typeof window !== 'undefined' &&
      window.location.hash.startsWith(PAIRING_HASH_PREFIX)
    ) {
      window.history.replaceState(
        null,
        '',
        `${window.location.pathname}${window.location.search}`
      );
    }
  } catch {
    // Negeer history-fouten in beperkte omgevingen
  }
}

export function formatSyncRelativeTime(
  isoTimestamp: string | null,
  now: Date = new Date()
): string {
  if (!isoTimestamp) return 'Nog niet gesynct';
  const parsed = new Date(isoTimestamp);
  if (Number.isNaN(parsed.getTime())) return 'Onbekend';

  const diffSeconds = Math.max(
    0,
    Math.round((now.getTime() - parsed.getTime()) / 1000)
  );
  if (diffSeconds < 45) return 'Zojuist';
  const diffMinutes = Math.round(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes} min geleden`;

  const sameDay =
    parsed.getFullYear() === now.getFullYear() &&
    parsed.getMonth() === now.getMonth() &&
    parsed.getDate() === now.getDate();

  const timePart = parsed.toLocaleTimeString('nl-NL', {
    hour: '2-digit',
    minute: '2-digit',
  });

  if (sameDay) {
    return `Vandaag ${timePart}`;
  }

  const datePart = parsed.toLocaleDateString('nl-NL', {
    day: 'numeric',
    month: 'short',
  });
  return `${datePart} ${timePart}`;
}
