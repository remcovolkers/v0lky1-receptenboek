import { describe, expect, it, vi } from 'vitest';
import { Recipe } from '../types/recipe';
import {
  deleteCustomRecipeState,
  ensureUniqueRecipeSlug,
  getDefaultCustomRecipesState,
  isCustomRecipePublishedPendingBuild,
  markCustomRecipePublishedState,
  mergeCustomRecipesStates,
  parseCustomRecipesState,
  prunePublishedCustomRecipesState,
  slugifyRecipeTitle,
  upsertCustomRecipeState,
} from './customRecipes';
import { parseGistSyncData, updatePantryGist } from './gistSync';
import { getDefaultPantryStorageState } from './pantry';
import { computeRecipeSignature } from './recipeOverrides';

function makeValidFishRecipe(overrides?: Partial<Recipe>): Recipe {
  return {
    id: 'gebakken-zalm-citroen-dille',
    titel: 'Gebakken Zalm met Citroen-Dillesaus',
    categorie: 'Vis & Zeevruchten',
    keukens: ['Hollands'],
    effort: 'Laag',
    rol: 'hoofdgerecht',
    basisPersonen: 4,
    bereidingstijd: 'ca. 25 minuten',
    extraKostenSchatting: 11.5,
    boodschappen: [
      {
        afdeling: 'Vis & Vega',
        items: [
          {
            amount: 4,
            unit: 'stuks',
            name: 'zalmfilet met huid',
            note: null,
            scalable: true,
            inVoorraad: false,
          },
        ],
      },
      {
        afdeling: 'Vers (Groente & Fruit)',
        items: [
          {
            amount: 1,
            unit: null,
            name: 'citroen',
            note: 'rasp en sap',
            scalable: true,
            inVoorraad: false,
          },
        ],
      },
      {
        afdeling: 'Kruidenierswaren',
        items: [
          {
            amount: null,
            unit: null,
            name: 'Zwarte peper',
            note: 'naar smaak',
            scalable: false,
            inVoorraad: true,
          },
          {
            amount: null,
            unit: null,
            name: 'Zout',
            note: 'naar smaak',
            scalable: false,
            inVoorraad: true,
          },
        ],
      },
    ],
    keukengerei: ['Koekenpan met dikke bodem', 'Spatel'],
    miseEnPlace: [
      'Dep de zalmfilets goed droog en bestrooi met zout en zwarte peper.',
      'Rasp de citroenschil en pers de citroen uit.',
    ],
    bereidingswijze: [
      {
        stap: 1,
        titel: 'Zalm krokant bakken',
        tekst: 'Bak de zalm op de huidkant tot deze krokant is en keer kort om.',
        minutenVoorServeren: 15,
      },
      {
        stap: 2,
        titel: 'Afmaken met citroen',
        tekst: 'Blus de pan af met het citroensap en serveer direct.',
        minutenVoorServeren: 0,
      },
    ],
    ...overrides,
  };
}

describe('customRecipes — opslag, slug-uniekheid, Gist LWW-merge & auto-prune', () => {
  it('maakt schone slugs met diakritische tekens en voorkomt botsingen', () => {
    expect(slugifyRecipeTitle('Crème Brûlée à la Vanille!')).toBe(
      'creme-brulee-a-la-vanille'
    );
    const existing = new Set(['zalm-citroen', 'zalm-citroen-2']);
    expect(ensureUniqueRecipeSlug('zalm-citroen', existing)).toBe(
      'zalm-citroen-3'
    );
  });

  it('voegt recepten toe, werkt ze bij en verwijdert met tombstone', () => {
    const t1 = '2026-12-22T10:00:00.000Z';
    const t2 = '2026-12-22T10:05:00.000Z';
    const recipe = makeValidFishRecipe();

    const added = upsertCustomRecipeState(
      getDefaultCustomRecipesState(),
      recipe,
      t1,
      { source: 'kookcoach' }
    );
    expect(Object.keys(added.byId)).toEqual([recipe.id]);
    expect(added.byId[recipe.id].createdAt).toBe(t1);
    expect(added.byId[recipe.id].source).toBe('kookcoach');

    const deleted = deleteCustomRecipeState(added, recipe.id, t2);
    expect(deleted.byId[recipe.id]).toBeUndefined();
    expect(deleted.deletedIds?.[recipe.id]).toBe(t2);
  });

  it('voegt lokale en remote eigen recepten conflictloos samen (LWW + tombstones)', () => {
    const r1 = makeValidFishRecipe();
    const r2 = makeValidFishRecipe({
      id: 'griekse-souvlaki-bowl',
      titel: 'Griekse Souvlaki Bowl',
      categorie: 'Salades & Bowls',
      keukens: ['Grieks'],
    });

    const local = upsertCustomRecipeState(
      getDefaultCustomRecipesState(),
      r1,
      '2026-12-22T10:00:00.000Z'
    );
    const remoteWithR2 = upsertCustomRecipeState(
      deleteCustomRecipeState(
        upsertCustomRecipeState(
          getDefaultCustomRecipesState(),
          r1,
          '2026-12-22T09:00:00.000Z'
        ),
        r1.id,
        '2026-12-22T11:00:00.000Z'
      ),
      r2,
      '2026-12-22T10:30:00.000Z'
    );

    const { merged, changedLocally } = mergeCustomRecipesStates(local, remoteWithR2);
    expect(changedLocally).toBe(true);
    // Remote verwijdering (11:00) wint van lokale upsert (10:00)
    expect(merged.byId[r1.id]).toBeUndefined();
    expect(merged.deletedIds?.[r1.id]).toBe('2026-12-22T11:00:00.000Z');
    // Remote r2 blijft netjes behouden
    expect(merged.byId[r2.id]?.recipe.titel).toBe('Griekse Souvlaki Bowl');
  });

  it('trackt publicatiestatus en prunet automatisch zodra het recept in de gebundelde app staat', () => {
    const recipe = makeValidFishRecipe();
    const added = upsertCustomRecipeState(
      getDefaultCustomRecipesState(),
      recipe,
      '2026-12-22T10:00:00.000Z'
    );
    const published = markCustomRecipePublishedState(
      added,
      recipe.id,
      computeRecipeSignature(recipe),
      '2026-12-22T10:10:00.000Z'
    );

    expect(
      isCustomRecipePublishedPendingBuild(published.byId[recipe.id], undefined)
    ).toBe(true);

    // Zodra hetzelfde recept in bundledBaseRecipes zit, verdwijnt de custom kopie
    const pruned = prunePublishedCustomRecipesState(
      published,
      [recipe],
      '2026-12-22T10:15:00.000Z'
    );
    expect(pruned.prunedIds).toEqual([recipe.id]);
    expect(pruned.state.byId[recipe.id]).toBeUndefined();
  });

  it('migeert legacy categorieën bij parse en rondt Gist-serialisatie foutloos af', async () => {
    const legacyRaw = {
      version: 1,
      byId: {
        'oude-pasta': {
          recipe: makeValidFishRecipe({
            id: 'oude-pasta',
            titel: 'Snelle Pasta',
            categorie: 'Doordeweeks & Snel' as Recipe['categorie'],
          }),
          createdAt: '2026-12-20T12:00:00.000Z',
          updatedAt: '2026-12-20T12:00:00.000Z',
        },
      },
      updatedAt: '2026-12-20T12:00:00.000Z',
    };

    const parsedState = parseCustomRecipesState(legacyRaw);
    expect(parsedState.byId['oude-pasta'].recipe.categorie).toBe(
      'Eenpansgerechten'
    );

    let capturedContent = '';
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (_url, init) => {
      const payload = JSON.parse(String(init?.body ?? '{}')) as {
        files: Record<string, { content: string }>;
      };
      capturedContent = payload.files['receptenboek-voorraad.json'].content;
      return new Response(
        JSON.stringify({ updated_at: '2026-12-22T12:00:00Z' }),
        { status: 200, headers: { 'Content-Type': 'application/json', ETag: '"e1"' } }
      );
    });

    await updatePantryGist(
      { gistId: 'gist12345678', token: 'ghp_test' },
      getDefaultPantryStorageState(),
      fetchMock,
      undefined,
      undefined,
      undefined,
      undefined,
      parsedState
    );

    const parsed = parseGistSyncData(capturedContent);
    expect(parsed.customRecipes?.byId['oude-pasta'].recipe.titel).toBe(
      'Snelle Pasta'
    );
  });

  it('behoudt oudere opgeslagen Gist-recepten zonder minutenVoorServeren veilig bij het laden', () => {
    const legacyNoTiming = makeValidFishRecipe({
      id: 'legacy-zalm',
      bereidingswijze: [
        {
          stap: 1,
          titel: 'Zalm bakken',
          tekst: 'Bak de zalm op de huidkant krokant.',
        } as Recipe['bereidingswijze'][number],
      ],
    });
    const parsed = parseCustomRecipesState({
      version: 1,
      byId: {
        'legacy-zalm': {
          recipe: legacyNoTiming,
          createdAt: '2026-12-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:00.000Z',
        },
      },
    });
    expect(parsed.byId['legacy-zalm']?.recipe.titel).toBe(
      'Gebakken Zalm met Citroen-Dillesaus'
    );
  });
});
