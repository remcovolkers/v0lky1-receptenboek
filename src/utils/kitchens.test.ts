import { describe, expect, it, vi } from 'vitest';
import { getAllRecipes, getRecipeById } from '../data/recipes';
import { buildCookingSystemInstruction } from './aiAssistant';
import { composeMeal } from './compose';
import { buildCookingContext } from './cookingContext';
import { parseGistSyncData, updatePantryGist } from './gistSync';
import {
  DEFAULT_KITCHEN_ID,
  getKitchenById,
  getPantryStorageKeyForKitchen,
  getShoppingListStorageKeyForKitchen,
  isKitchenId,
  KITCHENS,
  SECOND_KITCHEN_ID,
} from './kitchens';
import {
  buildPantryCatalogIndex,
  computeActivePantryIds,
  getDefaultPantryStorageState,
} from './pantry';
import {
  applyRecipeOverride,
  computeRecipeSignature,
  markRecipeOverridePublishedState,
  parseRecipeOverridesState,
  previewRecipeProposal,
  setRecipeCategoryOverrideState,
} from './recipeOverrides';
import { getDefaultShoppingListState } from './shoppingList';

describe('kitchens (Remco & Melany) + category overrides', () => {
  it('behoudt bestaande opslagsleutels voor Remco en geeft Melany eigen sleutels', () => {
    expect(KITCHENS.map((k) => k.name)).toEqual(['Remco', 'Melany']);
    expect(isKitchenId('remco')).toBe(true);
    expect(isKitchenId('melany')).toBe(true);
    expect(isKitchenId('onbekend')).toBe(false);
    expect(getKitchenById(DEFAULT_KITCHEN_ID).name).toBe('Remco');
    expect(getKitchenById(SECOND_KITCHEN_ID).name).toBe('Melany');

    expect(getPantryStorageKeyForKitchen('remco')).toBe('receptenboek:v1:pantry');
    expect(getPantryStorageKeyForKitchen('melany')).toBe(
      'receptenboek:v1:pantry:melany'
    );
    expect(getShoppingListStorageKeyForKitchen('remco')).toBe(
      'receptenboek:v1:shopping-list'
    );
    expect(getShoppingListStorageKeyForKitchen('melany')).toBe(
      'receptenboek:v1:shopping-list:melany'
    );
  });

  it('parst en serialiseert tweede keuken (Melany) in Gist-payload zonder bestaande top-level velden te breken', async () => {
    let capturedContent = '';
    const mockFetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        files: Record<string, { content: string }>;
      };
      capturedContent = body.files['receptenboek-voorraad.json'].content;
      return new Response(JSON.stringify({ updated_at: '2026-12-22T18:10:00Z' }), {
        status: 200,
        headers: { ETag: '"etag-melany"' },
      });
    });

    await updatePantryGist(
      { gistId: 'abcdef1234567890', token: 'ghp_unit_test' },
      { ...getDefaultPantryStorageState(), addedIds: ['kipfilet'] },
      mockFetch as unknown as typeof fetch,
      undefined,
      getDefaultShoppingListState(),
      undefined,
      {
        melany: {
          pantry: { ...getDefaultPantryStorageState(), addedIds: ['slagroom'] },
          shoppingList: {
            ...getDefaultShoppingListState(),
            customItems: [
              {
                id: 'shop-custom:melk',
                label: 'Havermelk',
                afdeling: 'Zuivel & Koeling',
                addedAt: '2026-12-22T18:00:00.000Z',
              },
            ],
          },
        },
      }
    );

    const parsed = parseGistSyncData(capturedContent);
    expect(parsed.pantry.addedIds).toEqual(['kipfilet']);
    expect(parsed.kitchens?.melany?.pantry?.addedIds).toEqual(['slagroom']);
    expect(parsed.kitchens?.melany?.shoppingList?.customItems[0].label).toBe(
      'Havermelk'
    );
  });

  it('wijzigt, parst en herstelt receptcategorie & wereldkeuken, ondersteunt legacy-categorieën en behoudt wachtende publishedSignature', () => {
    const base = getRecipeById('hutspot')!;
    expect(base.categorie).toBe('Stamppot');
    expect(base.keukens).toEqual(['Hollands']);

    const changed = setRecipeCategoryOverrideState(
      { version: 1, byRecipeId: {} },
      base,
      'Eenpansgerechten',
      '2026-12-22T18:00:00.000Z',
      ['Hollands', 'Frans']
    );
    const reparsed = parseRecipeOverridesState(JSON.parse(JSON.stringify(changed)));
    expect(reparsed.byRecipeId.hutspot.categorie).toBe('Eenpansgerechten');
    expect(reparsed.byRecipeId.hutspot.keukens).toEqual(['Hollands', 'Frans']);
    const applied = applyRecipeOverride(base, reparsed.byRecipeId.hutspot);
    expect(applied.categorie).toBe('Eenpansgerechten');
    expect(applied.keukens).toEqual(['Hollands', 'Frans']);

    // Legacy 7-categorie overrides uit oude localStorage/Gist worden veilig gemapt
    const legacyParsed = parseRecipeOverridesState({
      version: 1,
      byRecipeId: {
        hutspot: {
          recipeId: 'hutspot',
          categorie: 'Soepen & Maaltijdsalades',
          updatedAt: '2026-12-20T12:00:00.000Z',
        },
        'sloppy-joes': {
          recipeId: 'sloppy-joes',
          categorie: 'Doordeweeks & Snel',
          updatedAt: '2026-12-20T12:00:00.000Z',
        },
      },
    });
    expect(legacyParsed.byRecipeId.hutspot?.categorie).toBe('Soepen');
    expect(legacyParsed.byRecipeId['sloppy-joes']).toBeUndefined();

    const preview = previewRecipeProposal(
      base,
      base,
      {
        targetRecipeId: 'hutspot',
        targetVariantId: null,
        summary: 'Verplaats naar Eenpansgerechten en maak fusion',
        operations: [
          {
            type: 'update_meta',
            categorie: 'Eenpansgerechten',
            keukens: ['Hollands', 'Frans'],
          },
        ],
      },
      4
    );
    expect(preview.ok).toBe(true);
    expect(preview.hasBodyChanges).toBe(true);
    expect(preview.categorieOverride).toBe('Eenpansgerechten');
    expect(preview.keukensOverride).toEqual(['Hollands', 'Frans']);

    const restored = setRecipeCategoryOverrideState(
      changed,
      base,
      'Stamppot',
      '2026-12-22T18:05:00.000Z',
      ['Hollands']
    );
    expect(restored.byRecipeId.hutspot).toBeUndefined();
    expect(restored.deletedRecipeIds?.hutspot).toBe('2026-12-22T18:05:00.000Z');

    // Wachtende publishedSignature blijft behouden als categorie heen en terug gaat bij een al gepubliceerde body-override
    const bodyOverrideState = {
      version: 1 as const,
      byRecipeId: {
        hutspot: {
          recipeId: 'hutspot',
          base: { bereidingstijd: 'ca. 35 minuten' },
          updatedAt: '2026-12-22T18:00:00.000Z',
        },
      },
    };
    const publishedSig = computeRecipeSignature(
      applyRecipeOverride(base, bodyOverrideState.byRecipeId.hutspot)
    );
    const publishedState = markRecipeOverridePublishedState(
      bodyOverrideState,
      'hutspot',
      publishedSig,
      '2026-12-22T18:01:00.000Z'
    );
    const tempCatChanged = setRecipeCategoryOverrideState(
      publishedState,
      base,
      'Eenpansgerechten',
      '2026-12-22T18:02:00.000Z'
    );
    expect(tempCatChanged.byRecipeId.hutspot.publishedSignature).toBeUndefined();

    // Als publishedSignature aanwezig was en terugzetten naar origineel weer overeenkomt met die signature:
    const withPubAgain = markRecipeOverridePublishedState(
      tempCatChanged,
      'hutspot',
      publishedSig,
      '2026-12-22T18:03:00.000Z'
    );
    const revertedCat = setRecipeCategoryOverrideState(
      withPubAgain,
      base,
      'Stamppot',
      '2026-12-22T18:04:00.000Z'
    );
    expect(revertedCat.byRecipeId.hutspot.publishedSignature).toBe(publishedSig);
  });

  it('geeft actieve keukennaam mee in Kookhulp-context en systeeminstructie', () => {
    const recipes = getAllRecipes();
    const hutspot = getRecipeById('hutspot')!;
    const storage = getDefaultPantryStorageState();
    const catalog = buildPantryCatalogIndex(recipes, storage.customItems);
    const activeIds = computeActivePantryIds(catalog, storage);
    const meal = composeMeal(hutspot, [], 4, false, {
      catalog,
      activePantryIds: activeIds,
    });

    const ctx = buildCookingContext({
      meal,
      activeVariantId: null,
      activeVariantLabel: null,
      personen: 4,
      kitchenName: 'Melany',
      checkedGroceries: new Set(),
      checkedMiseEnPlace: new Set(),
      checkedSteps: new Set(),
      catalog,
      activePantryIds: activeIds,
      notesByRecipeId: {},
    });

    expect(ctx.kitchenName).toBe('Melany');
    expect(ctx.subtitle).toContain('Melany');
    expect(buildCookingSystemInstruction(ctx)).toContain('keuken "Melany"');
  });
});
