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

    const ctxSeparate = buildCookingContext({
      meal,
      activeVariantId: null,
      activeVariantLabel: null,
      personen: 6,
      prepMode: 'separate',
      checkedGroceries: new Set(),
      checkedMiseEnPlace: new Set(),
      checkedSteps: new Set([makeScopedKey('hutspot', 1)]),
      catalog,
      activePantryIds,
      notesByRecipeId: {
        hutspot: [{ id: 'n1', text: 'Met extra melk', createdAt: '2026-12-21T10:00:00Z' }],
      },
    });

    expect(ctxSeparate.phase).toBe('koken');
    expect(ctxSeparate.currentStep?.recipeId).toBe('hutspot');
    expect(ctxSeparate.currentStep?.stap).toBe(2);
    expect(ctxSeparate.currentStep?.minutenVoorServeren).toBe(20);
    expect(ctxSeparate.subtitle).toContain('6 pers.');
    expect(ctxSeparate.subtitle).toContain('Stap 2');
    expect(ctxSeparate.recipes.length).toBe(2);
    expect(ctxSeparate.recipes[0].notes).toEqual(['Met extra melk']);
    expect(ctxSeparate.inPantryLabels.length).toBeGreaterThan(10);
    expect(ctxSeparate.starterChips[0].label).toBe('Hulp bij stap 2');

    // In gecombineerde tijdlijn-modus is Gehaktballen stap 1 (-35 min) de eerste open stap
    const ctxCombined = buildCookingContext({
      meal,
      activeVariantId: null,
      activeVariantLabel: null,
      personen: 6,
      prepMode: 'combined',
      targetServeTime: '18:30',
      checkedGroceries: new Set(),
      checkedMiseEnPlace: new Set(),
      checkedSteps: new Set([makeScopedKey('hutspot', 1)]),
      catalog,
      activePantryIds,
      notesByRecipeId: {},
    });
    expect(ctxCombined.prepMode).toBe('combined');
    expect(ctxCombined.targetServeTime).toBe('18:30');
    expect(ctxCombined.currentStep?.recipeId).toBe('omas-gehaktballen');
    expect(ctxCombined.currentStep?.stap).toBe(1);
    expect(ctxCombined.currentStep?.minutenVoorServeren).toBe(35);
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
