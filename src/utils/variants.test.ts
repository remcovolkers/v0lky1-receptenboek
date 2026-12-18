import { describe, expect, it } from 'vitest';
import { getAllRecipes, getRecipeById } from '../data/recipes';
import { composeMeal, makeScopedKey } from './compose';
import {
  buildPantryCatalogIndex,
  calculateDynamicMealCost,
  computeActivePantryIds,
  getDefaultPantryStorageState,
} from './pantry';
import {
  BASIS_VARIANT_ID,
  formatOverviewCostDisplay,
  getRecipeOverviewMetrics,
  getRecipeVariants,
  matchRecipeSearchWithVariant,
  resolveRecipeVariant,
} from './variants';

describe('recept-varianten (variants.ts) & Sloppy Joes', () => {
  const allRecipes = getAllRecipes();
  const catalog = buildPantryCatalogIndex(allRecipes);
  const defaultActiveIds = computeActivePantryIds(
    catalog,
    getDefaultPantryStorageState()
  );

  it('levert 1 standaard-entry voor gewone recepten en 4 uitvoeringen voor Sloppy Joes', () => {
    const hutspot = getRecipeById('hutspot')!;
    expect(getRecipeVariants(hutspot)).toHaveLength(1);

    const sloppy = getRecipeById('sloppy-joes')!;
    const variants = getRecipeVariants(sloppy);
    expect(variants.map((v) => v.id)).toEqual([
      BASIS_VARIANT_ID,
      'classic',
      'smoky-bbq',
      'deluxe-coleslaw',
    ]);
    expect(variants.map((v) => v.label)).toEqual([
      'Budget',
      'Classic American',
      'Smoky BBQ & Cheddar',
      'Deluxe + Coleslaw',
    ]);
  });

  it('kiest de juiste variant op basis van ?variant en valt veilig terug bij onbekende slug', () => {
    const sloppy = getRecipeById('sloppy-joes')!;

    const defaultRes = resolveRecipeVariant(sloppy, null);
    expect(defaultRes.active.id).toBe(BASIS_VARIANT_ID);
    expect(defaultRes.active.recipe.titel).toBe('Sloppy Joes — Budget');
    expect(defaultRes.active.recipe.extraKostenSchatting).toBe(8.85);
    expect(defaultRes.isInvalidRequested).toBe(false);

    const smokyRes = resolveRecipeVariant(sloppy, 'smoky-bbq');
    expect(smokyRes.active.id).toBe('smoky-bbq');
    expect(smokyRes.active.recipe.titel).toBe('Sloppy Joes — Smoky BBQ & Cheddar');
    expect(smokyRes.active.recipe.effort).toBe('Gemiddeld');
    expect(smokyRes.active.recipe.extraKostenSchatting).toBe(17.25);
    expect(smokyRes.isInvalidRequested).toBe(false);

    const invalidRes = resolveRecipeVariant(sloppy, 'onbekende-versie');
    expect(invalidRes.active.id).toBe(BASIS_VARIANT_ID);
    expect(invalidRes.isInvalidRequested).toBe(true);
  });

  it('berekent automatische tijd-, effort- en live voorraad-kostenranges op Sloppy Joes', () => {
    const sloppy = getRecipeById('sloppy-joes')!;
    const defaultMetrics = getRecipeOverviewMetrics(
      sloppy,
      catalog,
      defaultActiveIds
    );

    expect(defaultMetrics.hasVariants).toBe(true);
    expect(defaultMetrics.variantCount).toBe(4);
    expect(defaultMetrics.minEffort).toBe('Laag');
    expect(defaultMetrics.maxEffort).toBe('Gemiddeld');
    expect(defaultMetrics.allEfforts.has('Laag')).toBe(true);
    expect(defaultMetrics.allEfforts.has('Gemiddeld')).toBe(true);
    expect(defaultMetrics.timeDisplay).toBe('ca. 20–35 min');
    expect(defaultMetrics.minCost).toBe(8.85);
    expect(defaultMetrics.maxCost).toBe(17.25);
    expect(formatOverviewCostDisplay(defaultMetrics)).toBe(
      '~€ 8,85 – € 17,25 extra'
    );

    // Live meebewegen met persoonlijke voorraadkast (bijv. gehakt + spekreepjes in vriezer)
    const withMeatInPantry = new Set(defaultActiveIds);
    withMeatInPantry.add('half-om-half-gehakt');
    withMeatInPantry.add('rundergehakt');
    withMeatInPantry.add('spekreepjes');

    const adjustedMetrics = getRecipeOverviewMetrics(
      sloppy,
      catalog,
      withMeatInPantry
    );
    expect(adjustedMetrics.minCost).toBeLessThan(8.85);
    expect(adjustedMetrics.maxCost).toBeLessThan(17.25);

    // Alle 4 Budget-ingrediënten op voorraad -> vanaf € 0,00
    const withBudgetAllInStock = new Set(defaultActiveIds);
    withBudgetAllInStock.add('half-om-half-gehakt');
    withBudgetAllInStock.add('witte-bollen');
    withBudgetAllInStock.add('rode-paprika');
    withBudgetAllInStock.add('augurken');

    const freeMinMetrics = getRecipeOverviewMetrics(
      sloppy,
      catalog,
      withBudgetAllInStock
    );
    expect(freeMinMetrics.anyAllInStock).toBe(true);
    expect(freeMinMetrics.minCost).toBe(0);
    expect(formatOverviewCostDisplay(freeMinMetrics)).toContain('€ 0,00 – ');
  });

  it('vindt Sloppy Joes via variant-specifieke zoektermen en geeft de juiste deep-link variant terug', () => {
    const sloppy = getRecipeById('sloppy-joes')!;

    const cheddarMatch = matchRecipeSearchWithVariant(sloppy, 'cheddar', []);
    expect(cheddarMatch.matched).toBe(true);
    expect(cheddarMatch.matchedVariant?.id).toBe('smoky-bbq');

    const coleslawMatch = matchRecipeSearchWithVariant(sloppy, 'coleslaw', []);
    expect(coleslawMatch.matched).toBe(true);
    expect(coleslawMatch.matchedVariant?.id).toBe('deluxe-coleslaw');

    const worcMatch = matchRecipeSearchWithVariant(sloppy, 'worcestershire', []);
    expect(worcMatch.matched).toBe(true);
    expect(worcMatch.matchedVariant?.id).toBe('classic');

    // Gewone zoekterm op hoofdtitel -> opent standaardversie (matchedVariant = null)
    const baseMatch = matchRecipeSearchWithVariant(sloppy, 'sloppy joes', []);
    expect(baseMatch.matched).toBe(true);
    expect(baseMatch.matchedVariant).toBeNull();
  });

  it('scopet stap- en mise-en-place sleutels per variant zodat vinkjes tussen versies niet botsen', () => {
    const sloppy = getRecipeById('sloppy-joes')!;
    const budget = resolveRecipeVariant(sloppy, null).active;
    const smoky = resolveRecipeVariant(sloppy, 'smoky-bbq').active;

    const mealBudget = composeMeal(
      budget.recipe,
      [],
      4,
      false,
      { catalog, activePantryIds: defaultActiveIds },
      budget.scopeId
    );
    const mealSmoky = composeMeal(
      smoky.recipe,
      [],
      4,
      false,
      { catalog, activePantryIds: defaultActiveIds },
      smoky.scopeId
    );

    expect(mealBudget.stepSections[0].steps[0].key).toBe(
      makeScopedKey('sloppy-joes', 1)
    );
    expect(mealSmoky.stepSections[0].steps[0].key).toBe(
      makeScopedKey('sloppy-joes@smoky-bbq', 1)
    );
  });

  it('ondersteunt Helder en 4 Gebonden kippensoep-varianten met live kippenpoten-voorraad en kerrie deep-link', () => {
    const soup = getRecipeById('klassieke-hollandse-kippensoep')!;
    const variants = getRecipeVariants(soup);

    expect(variants.map((v) => v.id)).toEqual([
      BASIS_VARIANT_ID,
      'gebonden-klassiek',
      'gebonden-champignons',
      'gebonden-kerrie',
      'gebonden-liaison',
    ]);
    expect(variants.map((v) => v.label)).toEqual([
      'Helder',
      'Klassiek Gebonden',
      'Champignons & Tijm',
      'Prei & Kerrie',
      'Liaison & Doperwten',
    ]);

    const defaultMetrics = getRecipeOverviewMetrics(soup, catalog, defaultActiveIds);
    expect(defaultMetrics.variantCount).toBe(5);
    expect(defaultMetrics.minEffort).toBe('Gemiddeld');
    expect(defaultMetrics.maxEffort).toBe('Hoog');
    expect(defaultMetrics.timeDisplay).toBe('ca. 2,5 uur (2 uur trekken)');
    expect(defaultMetrics.minCost).toBe(12.5);
    expect(defaultMetrics.maxCost).toBe(20.5);
    expect(formatOverviewCostDisplay(defaultMetrics)).toBe('~€ 12,50 – € 20,50 extra');

    // Kippenpoten in voorraad -> alle varianten zakken realistisch in kosten
    const withChickenLegs = new Set(defaultActiveIds);
    withChickenLegs.add('kippenpoten');
    const adjustedMetrics = getRecipeOverviewMetrics(soup, catalog, withChickenLegs);
    expect(adjustedMetrics.minCost).toBeLessThan(12.5);
    expect(adjustedMetrics.maxCost).toBeLessThan(20.5);

    // Zoeken op kerrie / champignons / liaison deep-linkt naar de juiste gebonden uitvoering
    expect(matchRecipeSearchWithVariant(soup, 'kerrie', []).matchedVariant?.id).toBe(
      'gebonden-kerrie'
    );
    expect(matchRecipeSearchWithVariant(soup, 'champignons', []).matchedVariant?.id).toBe(
      'gebonden-champignons'
    );
    expect(matchRecipeSearchWithVariant(soup, 'liaison', []).matchedVariant?.id).toBe(
      'gebonden-liaison'
    );
    expect(matchRecipeSearchWithVariant(soup, 'romig', []).matchedVariant?.id).toBe(
      'gebonden-klassiek'
    );
  });

  it('behoudt bij standaard 22 voorraadproducten exact de extraKostenSchatting op alle recept-varianten', () => {
    for (const recipe of allRecipes) {
      for (const variant of getRecipeVariants(recipe)) {
        const summary = calculateDynamicMealCost(
          [variant.recipe],
          catalog,
          defaultActiveIds
        );
        expect(
          summary.estimatedCost,
          `Kosten-drift op ${recipe.id}@${variant.id}`
        ).toBe(variant.recipe.extraKostenSchatting);
        expect(
          summary.isAdjusted,
          `Onverwachte kosten-aanpassing op ${recipe.id}@${variant.id}`
        ).toBe(false);
      }
    }
  });
});
