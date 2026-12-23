import { describe, expect, it } from 'vitest';
import { getAllRecipes, getRecipeById } from '../data/recipes';
import { validateFullRecipe, validateRecipeBody } from './recipeValidation';

describe('recipeValidation (AGENTS.md & validate-recipes.mjs pariteit)', () => {
  it('keurt alle bestaande recepten in data/recepten/*.json foutloos goed', () => {
    const recipes = getAllRecipes();
    expect(recipes.length).toBeGreaterThanOrEqual(35);
    for (const recipe of recipes) {
      const result = validateFullRecipe(recipe);
      expect(result.errors, `Fouten in ${recipe.id}`).toEqual([]);
      expect(result.valid, `Recept ${recipe.id} moet geldig zijn`).toBe(true);
    }
  });

  it('blokkeert vaste hoeveelheden in miseEnPlace en bereidingswijze maar laat temperaturen/tijden door', () => {
    const base = getRecipeById('hutspot')!;
    const bad = {
      ...base,
      bereidingswijze: base.bereidingswijze.map((s, idx) =>
        idx === 0
          ? { ...s, tekst: 'Voeg 500 gram wortels toe en bak 15 minuten op 180 °C.' }
          : s
      ),
    };
    const res = validateRecipeBody(bad);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('500 gram'))).toBe(true);

    const okTempAndTime = {
      ...base,
      bereidingswijze: base.bereidingswijze.map((s, idx) =>
        idx === 0
          ? { ...s, tekst: 'Bak op 180 °C gedurende 15 minuten tot mooi goudbruin.' }
          : s
      ),
    };
    expect(validateRecipeBody(okTempAndTime).valid).toBe(true);
  });

  it('blokkeert gecombineerde peper & zout en vage losse peper', () => {
    const base = getRecipeById('hutspot')!;
    const combined = {
      ...base,
      boodschappen: [
        ...base.boodschappen,
        {
          afdeling: 'Bakkerij' as const,
          items: [
            {
              amount: null,
              unit: null,
              name: 'Peper en zout',
              note: 'naar smaak',
              scalable: false,
              inVoorraad: true,
            },
          ],
        },
      ],
    };
    expect(validateRecipeBody(combined).valid).toBe(false);

    const vague = {
      ...base,
      boodschappen: [
        ...base.boodschappen,
        {
          afdeling: 'Bakkerij' as const,
          items: [
            {
              amount: null,
              unit: null,
              name: 'Peper',
              note: 'naar smaak',
              scalable: false,
              inVoorraad: true,
            },
          ],
        },
      ],
    };
    expect(validateRecipeBody(vague).valid).toBe(false);
  });

  it('blokkeert ongeldig schaalcontract (scalable false met amount of scalable true met 0)', () => {
    const base = getRecipeById('hutspot')!;
    const badNonScalable = {
      ...base,
      boodschappen: [
        {
          afdeling: 'Kruidenierswaren' as const,
          items: [
            {
              amount: 2,
              unit: 'el',
              name: 'Olie om te bakken',
              note: null,
              scalable: false,
              inVoorraad: true,
            },
          ],
        },
      ],
    };
    expect(validateRecipeBody(badNonScalable).valid).toBe(false);
  });

  it('valideert minutenVoorServeren (verplicht, geheel 0-1440, aflopend) en bereidingsMoment', () => {
    const base = getRecipeById('hutspot')!;

    // Stijgende tijd (niet-monotoon) wordt geblokkeerd
    const nonMonotonic = {
      ...base,
      bereidingswijze: base.bereidingswijze.map((s, idx) =>
        idx === 1 ? { ...s, minutenVoorServeren: 45 } : s
      ),
    };
    const resMono = validateFullRecipe(nonMonotonic);
    expect(resMono.valid).toBe(false);
    expect(resMono.errors.some((e) => e.includes('aflopen'))).toBe(true);

    // Ontbrekende tijd wordt standaard geblokkeerd, maar toegestaan met allowLegacyMissingTiming
    const missingTiming = {
      ...base,
      bereidingswijze: base.bereidingswijze.map(({ stap, titel, tekst }) => ({
        stap,
        titel,
        tekst,
      })) as typeof base.bereidingswijze,
    };
    expect(validateFullRecipe(missingTiming).valid).toBe(false);
    expect(
      validateFullRecipe(missingTiming, { allowLegacyMissingTiming: true }).valid
    ).toBe(true);

    // Ongeldig bereidingsMoment wordt geweigerd
    const badMoment = {
      ...base,
      bereidingsMoment: 'morgen' as 'vooraf',
    };
    expect(validateFullRecipe(badMoment).valid).toBe(false);
  });
});
