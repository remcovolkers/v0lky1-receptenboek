import { describe, expect, it } from 'vitest';
import { getAllRecipes, getRecipeById } from '../data/recipes';
import { composeMeal, makeScopedKey } from './compose';
import { buildCookingContext } from './cookingContext';
import {
  buildPantryCatalogIndex,
  computeActivePantryIds,
  getDefaultPantryStorageState,
} from './pantry';

describe('cookingContext — live fase, voortgang en voorraad-herkenning', () => {
  const allRecipes = getAllRecipes();
  const catalog = buildPantryCatalogIndex(allRecipes, []);
  const activePantryIds = computeActivePantryIds(
    catalog,
    getDefaultPantryStorageState()
  );

  it('herkent de actieve stap, geschaalde porties en gekoppelde erbij-recepten', () => {
    const hutspot = getRecipeById('hutspot')!;
    const ballen = getRecipeById('omas-gehaktballen')!;
    const meal = composeMeal(hutspot, [ballen], 6, false, {
      catalog,
      activePantryIds,
    });

    const ctx = buildCookingContext({
      meal,
      activeVariantId: null,
      activeVariantLabel: null,
      personen: 6,
      checkedGroceries: new Set(),
      checkedMiseEnPlace: new Set(),
      checkedSteps: new Set([makeScopedKey('hutspot', 1)]),
      catalog,
      activePantryIds,
      notesByRecipeId: {
        hutspot: [{ id: 'n1', text: 'Met extra melk', createdAt: '2026-12-21T10:00:00Z' }],
      },
    });

    expect(ctx.phase).toBe('koken');
    expect(ctx.currentStep?.recipeId).toBe('hutspot');
    expect(ctx.currentStep?.stap).toBe(2);
    expect(ctx.subtitle).toContain('6 pers.');
    expect(ctx.subtitle).toContain('Stap 2');
    expect(ctx.recipes.length).toBe(2);
    expect(ctx.recipes[0].notes).toEqual(['Met extra melk']);
    expect(ctx.inPantryLabels.length).toBeGreaterThan(10);
    expect(ctx.starterChips[0].label).toBe('Hulp bij stap 2');
  });

  it('schakelt naar na-kook chips wanneer alle stappen zijn afgevinkt', () => {
    const hutspot = getRecipeById('hutspot')!;
    const meal = composeMeal(hutspot, [], 4, false, { catalog, activePantryIds });
    const allStepKeys = new Set(
      meal.stepSections.flatMap((s) => s.steps.map((st) => st.key))
    );

    const ctx = buildCookingContext({
      meal,
      activeVariantId: null,
      activeVariantLabel: null,
      personen: 4,
      checkedGroceries: new Set(),
      checkedMiseEnPlace: new Set(),
      checkedSteps: allStepKeys,
      catalog,
      activePantryIds,
      notesByRecipeId: {},
    });

    expect(ctx.phase).toBe('klaar');
    expect(ctx.currentStep).toBeNull();
    expect(ctx.starterChips.some((c) => c.id === 'refine-next-time')).toBe(true);
  });
});
