import { describe, expect, it, vi } from 'vitest';
import {
  buildSyncPairingUrl,
  createPantryGist,
  extractGistId,
  fetchPantryGist,
  formatSyncRelativeTime,
  GIST_FILENAME,
  GistSyncError,
  mergePantryStates,
  parseGistContent,
  parseGistSyncData,
  parseSyncPairingHash,
  updatePantryGist,
} from './gistSync';
import { getDefaultPantryStorageState, PantryStorageState } from './pantry';

describe('GitHub Gist voorraad-sync (gistSync.ts)', () => {
  it('herkent zowel kale Gist-IDs als volledige gist.github.com URLs', () => {
    expect(extractGistId('a1b2c3d4e5f60718293a')).toBe('a1b2c3d4e5f60718293a');
    expect(
      extractGistId('https://gist.github.com/remcovolkers/a1b2c3d4e5f60718293a')
    ).toBe('a1b2c3d4e5f60718293a');
    expect(
      extractGistId('https://gist.github.com/a1b2c3d4e5f60718293a#file-pantry')
    ).toBe('a1b2c3d4e5f60718293a');
    expect(extractGistId('niet-geldig!')).toBe('');
    expect(extractGistId('kort')).toBe('');
  });

  it('voegt gelijktijdige offline wijzigingen op verschillende ingrediënten zonder dataverlies samen', () => {
    const local: PantryStorageState = {
      version: 1,
      addedIds: ['kipdijfilet'],
      removedDefaultIds: [],
      customItems: [],
      updatedAt: '2026-11-26T20:10:00.000Z',
      itemUpdatedAt: {
        kipdijfilet: '2026-11-26T20:10:00.000Z',
      },
    };

    const remote: PantryStorageState = {
      version: 1,
      addedIds: ['rookworst'],
      removedDefaultIds: ['uien'],
      customItems: [],
      updatedAt: '2026-11-26T20:09:00.000Z',
      itemUpdatedAt: {
        rookworst: '2026-11-26T20:08:00.000Z',
        uien: '2026-11-26T20:09:00.000Z',
      },
    };

    const res = mergePantryStates(local, remote);
    expect(res.merged.addedIds).toEqual(['kipdijfilet', 'rookworst']);
    expect(res.merged.removedDefaultIds).toEqual(['uien']);
    expect(res.changedLocally).toBe(true);
    expect(res.needsRemotePush).toBe(true);
  });

  it('laat per item de meest recente wijziging winnen (Last-Write-Wins)', () => {
    const local: PantryStorageState = {
      version: 1,
      addedIds: [], // gebruiker zette rookworst later weer UIT
      removedDefaultIds: [],
      customItems: [],
      updatedAt: '2026-11-26T20:15:00.000Z',
      itemUpdatedAt: {
        rookworst: '2026-11-26T20:15:00.000Z',
      },
    };

    const remote: PantryStorageState = {
      version: 1,
      addedIds: ['rookworst'],
      removedDefaultIds: [],
      customItems: [],
      updatedAt: '2026-11-26T20:05:00.000Z',
      itemUpdatedAt: {
        rookworst: '2026-11-26T20:05:00.000Z',
      },
    };

    const res = mergePantryStates(local, remote);
    expect(res.merged.addedIds).toEqual([]);
    expect(res.changedLocally).toBe(false);
    expect(res.needsRemotePush).toBe(true);
  });

  it('voorkomt via tombstones dat een verwijderd eigen item terugspringt vanaf een ander apparaat', () => {
    const local: PantryStorageState = {
      version: 1,
      addedIds: [],
      removedDefaultIds: [],
      customItems: [],
      updatedAt: '2026-11-26T20:20:00.000Z',
      itemUpdatedAt: {
        'custom:truffelmayo': '2026-11-26T20:20:00.000Z',
      },
      deletedCustomIds: {
        'custom:truffelmayo': '2026-11-26T20:20:00.000Z',
      },
    };

    const remote: PantryStorageState = {
      version: 1,
      addedIds: ['custom:truffelmayo'],
      removedDefaultIds: [],
      customItems: [
        {
          id: 'custom:truffelmayo',
          label: 'Truffelmayo',
          afdeling: 'Kruidenierswaren',
        },
      ],
      updatedAt: '2026-11-26T20:00:00.000Z',
      itemUpdatedAt: {
        'custom:truffelmayo': '2026-11-26T20:00:00.000Z',
      },
    };

    const res = mergePantryStates(local, remote);
    expect(res.merged.customItems).toEqual([]);
    expect(res.merged.addedIds).toEqual([]);
    expect(res.merged.deletedCustomIds).toEqual({
      'custom:truffelmayo': '2026-11-26T20:20:00.000Z',
    });
    expect(res.needsRemotePush).toBe(true);
  });

  it('neemt bij koppelen van een vers apparaat direct de remote voorraad over', () => {
    const freshDevice = getDefaultPantryStorageState();
    const remote: PantryStorageState = {
      version: 1,
      addedIds: ['kipdijfilet', 'rundergehakt'],
      removedDefaultIds: ['eieren'],
      customItems: [
        {
          id: 'custom:sriracha',
          label: 'Sriracha',
          afdeling: 'Kruidenierswaren',
        },
      ],
      updatedAt: '2026-11-26T20:00:00.000Z',
      itemUpdatedAt: {
        kipdijfilet: '2026-11-26T20:00:00.000Z',
        rundergehakt: '2026-11-26T20:00:00.000Z',
        eieren: '2026-11-26T20:00:00.000Z',
        'custom:sriracha': '2026-11-26T20:00:00.000Z',
      },
    };

    const res = mergePantryStates(freshDevice, remote);
    expect(res.merged.addedIds).toEqual(['kipdijfilet', 'rundergehakt']);
    expect(res.merged.removedDefaultIds).toEqual(['eieren']);
    expect(res.merged.customItems).toHaveLength(1);
    expect(res.changedLocally).toBe(true);
    expect(res.needsRemotePush).toBe(false);
  });

  it('bouwt en parset privacy-veilige #sync-setup koppel-URLs via URL-hash', () => {
    const url = buildSyncPairingUrl(
      'a1b2c3d4e5f60718293a',
      'ghp_testSecretToken123456',
      'https://remcovolkers.github.io/v0lky1-receptenboek/'
    );
    expect(url).toContain('#sync-setup=');
    expect(url).not.toContain('?token=');
    expect(url).not.toContain('ghp_testSecretToken123456');

    const hash = url.slice(url.indexOf('#'));
    const parsed = parseSyncPairingHash(hash);
    expect(parsed).toEqual({
      gistId: 'a1b2c3d4e5f60718293a',
      token: 'ghp_testSecretToken123456',
    });

    expect(parseSyncPairingHash('#andere-hash')).toBeNull();
    expect(parseSyncPairingHash('#sync-setup=ongeldige-base64!!!')).toBeNull();
  });

  it('maakt een privé-Gist aan, ondersteunt ETag 304 en vertaalt 401/403/404 fouten naar Nederlands', async () => {
    const state = getDefaultPantryStorageState();

    // 1. POST createPantryGist (public: false)
    const mockCreateFetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as {
        public: boolean;
        files: Record<string, { content: string }>;
      };
      expect(body.public).toBe(false);
      expect(body.files[GIST_FILENAME]?.content).toContain('"v0lky1-receptenboek"');
      return new Response(
        JSON.stringify({ id: 'deadbeef12345678', updated_at: '2026-11-26T21:00:00Z' }),
        { status: 201, headers: { ETag: '"etag-1"' } }
      );
    });

    const created = await createPantryGist(
      'ghp_validtoken',
      state,
      mockCreateFetch as unknown as typeof fetch
    );
    expect(created).toEqual({
      gistId: 'deadbeef12345678',
      etag: '"etag-1"',
      remoteUpdatedAt: '2026-11-26T21:00:00Z',
    });

    // 2. GET met ETag -> 304 Not Modified
    const mock304Fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string>;
      expect(headers['If-None-Match']).toBe('"etag-1"');
      return new Response(null, { status: 304, headers: { ETag: '"etag-1"' } });
    });

    const res304 = await fetchPantryGist(
      { gistId: 'deadbeef12345678', token: 'ghp_validtoken', etag: '"etag-1"' },
      mock304Fetch as unknown as typeof fetch
    );
    expect(res304).toEqual({ notModified: true, etag: '"etag-1"' });

    // 3. PATCH updatePantryGist
    const mockPatchFetch = vi.fn(async () =>
      new Response(JSON.stringify({ updated_at: '2026-11-26T21:05:00Z' }), {
        status: 200,
        headers: { ETag: '"etag-2"' },
      })
    );
    const updated = await updatePantryGist(
      { gistId: 'deadbeef12345678', token: 'ghp_validtoken' },
      state,
      mockPatchFetch as unknown as typeof fetch
    );
    expect(updated.etag).toBe('"etag-2"');

    // 4. 401 Unauthorized -> needsTokenRefresh: true
    const mock401 = vi.fn(async () => new Response('Unauthorized', { status: 401 }));
    await expect(
      fetchPantryGist(
        { gistId: 'deadbeef12345678', token: 'ghp_expired', etag: null },
        mock401 as unknown as typeof fetch
      )
    ).rejects.toMatchObject({
      name: 'GistSyncError',
      code: 'unauthorized',
      needsTokenRefresh: true,
    } satisfies Partial<GistSyncError>);

    // 5. 404 Not Found
    const mock404 = vi.fn(async () => new Response('Not Found', { status: 404 }));
    await expect(
      fetchPantryGist(
        { gistId: 'deadbeef12345678', token: 'ghp_validtoken', etag: null },
        mock404 as unknown as typeof fetch
      )
    ).rejects.toMatchObject({
      code: 'not_found',
      needsTokenRefresh: false,
    });
  });

  it('parset zowel verpakte als kale voorraad-JSON en formatteert relatieve tijden', () => {
    const parsed = parseGistContent(
      JSON.stringify({
        app: 'v0lky1-receptenboek',
        schemaVersion: 1,
        pantry: {
          version: 1,
          addedIds: ['rookworst'],
          removedDefaultIds: [],
          customItems: [],
        },
      })
    );
    expect(parsed.addedIds).toEqual(['rookworst']);

    const now = new Date('2026-11-26T22:00:00.000Z');
    expect(formatSyncRelativeTime(null, now)).toBe('Nog niet gesynct');
    expect(formatSyncRelativeTime('2026-11-26T21:59:45.000Z', now)).toBe('Zojuist');
    expect(formatSyncRelativeTime('2026-11-26T21:55:00.000Z', now)).toBe('5 min geleden');
  });

  it('schrijft en leest vastgezette recepten (pins) mee in dezelfde privé-Gist payload', async () => {
    const state = getDefaultPantryStorageState();
    const pins = {
      version: 1 as const,
      pinnedIds: ['stoofvlees-met-bokbier', 'zoetzure-komkommersla'],
      updatedAt: '2026-11-26T22:00:00.000Z',
      itemUpdatedAt: {
        'stoofvlees-met-bokbier': '2026-11-26T22:00:00.000Z',
        'zoetzure-komkommersla': '2026-11-26T21:55:00.000Z',
      },
    };

    let savedContent = '';
    const mockPatch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as {
        files: Record<string, { content: string }>;
      };
      savedContent = body.files[GIST_FILENAME].content;
      return new Response(JSON.stringify({ updated_at: '2026-11-26T22:01:00Z' }), {
        status: 200,
        headers: { ETag: '"etag-pins"' },
      });
    });

    await updatePantryGist(
      { gistId: 'deadbeef12345678', token: 'ghp_validtoken' },
      state,
      mockPatch as unknown as typeof fetch,
      pins
    );

    const parsed = parseGistSyncData(savedContent);
    expect(parsed.pins?.pinnedIds).toEqual([
      'stoofvlees-met-bokbier',
      'zoetzure-komkommersla',
    ]);
  });

  it('ondersteunt recipeOverrides in Gist en optionele AI-sleutel in de koppel-QR URL', () => {
    const url = buildSyncPairingUrl(
      'deadbeef12345678',
      'ghp_validtoken',
      'https://remcovolkers.github.io/v0lky1-receptenboek/',
      { aiApiKey: 'AIzaTestKey123', aiModel: 'gemini-4-hydrogen' }
    );
    const hash = url.slice(url.indexOf('#'));
    const parsedPairing = parseSyncPairingHash(hash);
    expect(parsedPairing).toEqual({
      gistId: 'deadbeef12345678',
      token: 'ghp_validtoken',
      aiApiKey: 'AIzaTestKey123',
      aiModel: 'gemini-4-hydrogen',
    });

    const aiOnlyUrl = buildSyncPairingUrl(
      '',
      '',
      'https://remcovolkers.github.io/v0lky1-receptenboek/',
      { aiApiKey: 'AIzaOnlyKey' }
    );
    expect(parseSyncPairingHash(aiOnlyUrl.slice(aiOnlyUrl.indexOf('#')))).toEqual({
      aiApiKey: 'AIzaOnlyKey',
    });

    const parsedData = parseGistSyncData(
      JSON.stringify({
        app: 'v0lky1-receptenboek',
        schemaVersion: 1,
        pantry: getDefaultPantryStorageState(),
        recipeOverrides: {
          version: 1,
          byRecipeId: {
            hutspot: {
              recipeId: 'hutspot',
              notes: [{ id: 'n1', text: 'Extra melk', createdAt: '2026-12-21T10:00:00Z' }],
              updatedAt: '2026-12-21T10:00:00Z',
            },
          },
        },
      })
    );
    expect(parsedData.recipeOverrides?.byRecipeId['hutspot']?.notes?.[0].text).toBe(
      'Extra melk'
    );
  });
});
