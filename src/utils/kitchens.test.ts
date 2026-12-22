import { describe, expect, it } from 'vitest';
import { getRecipeById } from '../data/recipes';
import { parseGistSyncData } from './gistSync';
import {
  DEFAULT_KITCHEN_ID,
  getKitchenById,
  getPantryStorageKeyForKitchen,
  getShoppingListStorageKeyForKitchen,
  isKitchenId,
  KITCHENS,
  SECOND_KITCHEN_ID,
} from './kitchens';
import { getDefaultPantryStorageState } from './pantry';
import {
  applyRecipeOverride,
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

  it('parst tweede keuken (Melany) uit Gist-payload zonder bestaande top-level velden te breken', () => {
    const raw = JSON.stringify({
      app: 'v0lky1-receptenboek',
      schemaVersion: 1,
      pantry: { ...getDefaultPantryStorageState(), addedIds: ['kipfilet'] },
      shoppingList: getDefaultShoppingListState(),
      kitchens: {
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
      },
    });

    const parsed = parseGistSyncData(raw);
    expect(parsed.pantry.addedIds).toEqual(['kipfilet']);
    expect(parsed.kitchens?.melany?.pantry?.addedIds).toEqual(['slagroom']);
    expect(parsed.kitchens?.melany?.shoppingList?.customItems[0].label).toBe(
      'Havermelk'
    );
  });

  it('wijzigt, parst en herstelt receptcategorie via override en Kookhulp update_meta', () => {
    const base = getRecipeById('hutspot')!;
    expect(base.categorie).toBe('Stoof, Oven & Comfort');

    const changed = setRecipeCategoryOverrideState(
      { version: 1, byRecipeId: {} },
      base,
      'Doordeweeks & Snel',
      '2026-12-22T18:00:00.000Z'
    );
    const reparsed = parseRecipeOverridesState(JSON.parse(JSON.stringify(changed)));
    expect(reparsed.byRecipeId.hutspot.categorie).toBe('Doordeweeks & Snel');
    expect(applyRecipeOverride(base, reparsed.byRecipeId.hutspot).categorie).toBe(
      'Doordeweeks & Snel'
    );

    const preview = previewRecipeProposal(
      base,
      base,
      {
        targetRecipeId: 'hutspot',
        targetVariantId: null,
        summary: 'Verplaats naar Doordeweeks & Snel',
        operations: [{ type: 'update_meta', categorie: 'Doordeweeks & Snel' }],
      },
      4
    );
    expect(preview.ok).toBe(true);
    expect(preview.hasBodyChanges).toBe(true);
    expect(preview.categorieOverride).toBe('Doordeweeks & Snel');

    const restored = setRecipeCategoryOverrideState(
      changed,
      base,
      'Stoof, Oven & Comfort',
      '2026-12-22T18:05:00.000Z'
    );
    expect(restored.byRecipeId.hutspot).toBeUndefined();
    expect(restored.deletedRecipeIds?.hutspot).toBe('2026-12-22T18:05:00.000Z');
  });
});
