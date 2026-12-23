import { describe, expect, it } from 'vitest';
import {
  buildPinnedRecipeHref,
  getDefaultPinnedState,
  mergePinnedStates,
  parsePinnedRecipesState,
  PinnedRecipesState,
  removeRecipeFromPinsState,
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

  it('slaat gepinde combinaties (variant + erbij + apart) op, ondersteunt Pin bijwerken en Gist LWW-merge', () => {
    const empty = getDefaultPinnedState();
    const pinnedCombo = togglePinnedRecipeState(
      empty,
      'hutspot',
      '2026-12-23T10:00:00.000Z',
      { addonIds: ['omas-gehaktballen'] }
    );
    expect(pinnedCombo.pinnedIds).toEqual(['hutspot']);
    expect(pinnedCombo.configs?.hutspot).toEqual({
      addonIds: ['omas-gehaktballen'],
    });
    expect(buildPinnedRecipeHref('hutspot', pinnedCombo.configs?.hutspot)).toBe(
      '/recept/hutspot?erbij=omas-gehaktballen'
    );

    // Zelfde hoofdrecept maar andere combinatie -> werkt pin bij (blijft gepind!)
    const updatedCombo = togglePinnedRecipeState(
      pinnedCombo,
      'hutspot',
      '2026-12-23T10:05:00.000Z',
      { addonIds: ['rookworst-met-stamppotjus'], prepMode: 'separate' }
    );
    expect(updatedCombo.pinnedIds).toEqual(['hutspot']);
    expect(updatedCombo.configs?.hutspot).toEqual({
      addonIds: ['rookworst-met-stamppotjus'],
      prepMode: 'separate',
    });
    expect(buildPinnedRecipeHref('hutspot', updatedCombo.configs?.hutspot)).toBe(
      '/recept/hutspot?erbij=rookworst-met-stamppotjus&bereiding=apart'
    );

    // Gist LWW-merge detecteert config-wijziging als diff (needsRemotePush / changedLocally)
    const mergeRes = mergePinnedStates(updatedCombo, pinnedCombo);
    expect(mergeRes.merged.configs?.hutspot?.addonIds).toEqual([
      'rookworst-met-stamppotjus',
    ]);
    expect(mergeRes.changedLocally).toBe(false);
    expect(mergeRes.needsRemotePush).toBe(true);

    // Zelfde exacte config opnieuw togglen -> unpint en verwijdert config
    const unpinned = togglePinnedRecipeState(
      updatedCombo,
      'hutspot',
      '2026-12-23T10:10:00.000Z',
      { addonIds: ['rookworst-met-stamppotjus'], prepMode: 'separate' }
    );
    expect(unpinned.pinnedIds).toEqual([]);
    expect(unpinned.configs).toBeUndefined();

    // Verwijderen van een bijgerecht schoont ook addon-referenties in andere pins op
    const cleaned = removeRecipeFromPinsState(
      pinnedCombo,
      'omas-gehaktballen',
      '2026-12-23T10:12:00.000Z'
    );
    expect(cleaned.pinnedIds).toEqual(['hutspot']);
    expect(cleaned.configs).toBeUndefined();

    // Expliciet lege separateRecipeIds (?apart=geen) blijft behouden voor vooraf-gerechten in de tijdlijn
    const pinnedAllInTimeline = togglePinnedRecipeState(
      empty,
      'gebraden-varkenshaas',
      '2026-12-23T10:15:00.000Z',
      {
        addonIds: ['snelle-aardappel-roast', 'zoetzure-komkommersla'],
        separateRecipeIds: [],
      }
    );
    expect(pinnedAllInTimeline.configs?.['gebraden-varkenshaas']?.separateRecipeIds).toEqual(
      []
    );
    expect(
      buildPinnedRecipeHref(
        'gebraden-varkenshaas',
        pinnedAllInTimeline.configs?.['gebraden-varkenshaas']
      )
    ).toBe(
      '/recept/gebraden-varkenshaas?erbij=snelle-aardappel-roast%2Czoetzure-komkommersla&apart=geen'
    );
  });
});
