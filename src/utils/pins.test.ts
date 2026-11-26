import { describe, expect, it } from 'vitest';
import {
  getDefaultPinnedState,
  mergePinnedStates,
  parsePinnedRecipesState,
  PinnedRecipesState,
  togglePinnedRecipeState,
} from './pins';

describe('vastgezette recepten (pins.ts)', () => {
  it('zet nieuwe pins bovenaan en maakt bestaande pins los met timestamp', () => {
    const empty = getDefaultPinnedState();
    const afterFirst = togglePinnedRecipeState(
      empty,
      'hutspot',
      '2026-11-26T20:00:00.000Z'
    );
    expect(afterFirst.pinnedIds).toEqual(['hutspot']);
    expect(afterFirst.itemUpdatedAt?.hutspot).toBe('2026-11-26T20:00:00.000Z');

    const afterSecond = togglePinnedRecipeState(
      afterFirst,
      'stoofvlees-met-bokbier',
      '2026-11-26T20:05:00.000Z'
    );
    expect(afterSecond.pinnedIds).toEqual(['stoofvlees-met-bokbier', 'hutspot']);

    const afterUnpin = togglePinnedRecipeState(
      afterSecond,
      'hutspot',
      '2026-11-26T20:10:00.000Z'
    );
    expect(afterUnpin.pinnedIds).toEqual(['stoofvlees-met-bokbier']);
    expect(afterUnpin.itemUpdatedAt?.hutspot).toBe('2026-11-26T20:10:00.000Z');
  });

  it('voegt gelijktijdige offline pins op twee apparaten zonder dataverlies samen', () => {
    const local: PinnedRecipesState = {
      version: 1,
      pinnedIds: ['gebraden-varkenshaas'],
      updatedAt: '2026-11-26T20:10:00.000Z',
      itemUpdatedAt: {
        'gebraden-varkenshaas': '2026-11-26T20:10:00.000Z',
      },
    };

    const remote: PinnedRecipesState = {
      version: 1,
      pinnedIds: ['stoofvlees-met-bokbier'],
      updatedAt: '2026-11-26T20:08:00.000Z',
      itemUpdatedAt: {
        'stoofvlees-met-bokbier': '2026-11-26T20:08:00.000Z',
      },
    };

    const res = mergePinnedStates(local, remote);
    expect(res.merged.pinnedIds).toEqual([
      'gebraden-varkenshaas',
      'stoofvlees-met-bokbier',
    ]);
    expect(res.changedLocally).toBe(true);
    expect(res.needsRemotePush).toBe(true);
  });

  it('respecteert nieuwere unpin bij Last-Write-Wins merge', () => {
    const local: PinnedRecipesState = {
      version: 1,
      pinnedIds: [],
      updatedAt: '2026-11-26T20:20:00.000Z',
      itemUpdatedAt: {
        hutspot: '2026-11-26T20:20:00.000Z',
      },
    };

    const remote: PinnedRecipesState = {
      version: 1,
      pinnedIds: ['hutspot', 'chili-con-carne'],
      updatedAt: '2026-11-26T20:15:00.000Z',
      itemUpdatedAt: {
        hutspot: '2026-11-26T20:10:00.000Z',
        'chili-con-carne': '2026-11-26T20:15:00.000Z',
      },
    };

    const res = mergePinnedStates(local, remote);
    expect(res.merged.pinnedIds).toEqual(['chili-con-carne']);
    expect(res.changedLocally).toBe(true);
    expect(res.needsRemotePush).toBe(true);
  });

  it('parset en ontdubbelt ongeldige/ruwe opslagdata veilig', () => {
    const parsed = parsePinnedRecipesState({
      pinnedIds: ['hutspot', '', 123, 'hutspot', 'chili-con-carne'],
      updatedAt: '2026-11-26T20:00:00.000Z',
    });
    expect(parsed.pinnedIds).toEqual(['hutspot', 'chili-con-carne']);
    expect(parsePinnedRecipesState(null).pinnedIds).toEqual([]);
  });
});
