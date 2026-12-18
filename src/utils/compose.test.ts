import { describe, expect, it } from 'vitest';
import {
  getRecipeById,
  getRecommendedAddons,
  getReversePairingsFor,
} from '../data/recipes';
import { Recipe } from '../types/recipe';
import {
  buildComposedClipboardList,
  composeMeal,
  makeScopedKey,
} from './compose';
import { normalizeScopedKeys } from './storage';

describe('composeMeal & receptkoppelingen', () => {
  it('leidt aanbevolen en automatische omgekeerde koppelingen correct af', () => {
    const hutspot = getRecipeById('hutspot')!;
    const recommended = getRecommendedAddons(hutspot);
    expect(recommended.map((r) => r.id)).toEqual([
      'omas-gehaktballen',
      'rookworst-met-stamppotjus',
    ]);

    const reverseForBalls = getReversePairingsFor('omas-gehaktballen');
    expect(reverseForBalls.map((r) => r.id)).toEqual(['hutspot']);

    const reverseForWorst = getReversePairingsFor('rookworst-met-stamppotjus');
    expect(reverseForWorst.map((r) => r.id)).toEqual(['hutspot']);
  });

  it('voegt identieke ingrediënten samen (roomboter 30g + 50g = 80g) en houdt verschillende snijwijzen van ui apart met herkomstlabel', () => {
    const hutspot = getRecipeById('hutspot')!;
    const gehaktballen = getRecipeById('omas-gehaktballen')!;

    const meal = composeMeal(hutspot, [gehaktballen], 4, false);

    expect(meal.isComposed).toBe(true);
    expect(meal.titel).toBe("Klassieke smeuïge Hutspot + Oma's sappige Gehaktballen");
    expect(meal.effort).toBe('Gemiddeld');
    expect(meal.extraKostenSchatting).toBe(10);

    // Roomboter (30g + 50g = 80g) in Zuivel & Koeling
    const zuivel = meal.allGroceryGroups.find((g) => g.afdeling === 'Zuivel & Koeling')!;
    const butter = zuivel.items.find((i) => i.nameText === 'roomboter')!;
    expect(butter.quantityText).toBe('80 gram');
    expect(butter.sourceLabel).toBeNull();

    // Uien: halve ringen (Hutspot) vs fijn gesnipperd (Gehaktballen) -> 2 heldere regels met sourceLabel
    const vers = meal.allGroceryGroups.find(
      (g) => g.afdeling === 'Vers (Groente & Fruit)'
    )!;
    const onionRows = vers.items.filter(
      (i) => i.nameText === 'uien' || i.nameText === 'ui'
    );
    expect(onionRows).toHaveLength(2);
    expect(onionRows[0].sourceLabel).toBe('Klassieke smeuïge Hutspot');
    expect(onionRows[1].sourceLabel).toBe("Oma's sappige Gehaktballen");

    // Niet-schaalbare duplicaten ("Zout" en "Zwarte peper") elk slechts 1x aanwezig
    const kruideniers = meal.allGroceryGroups.find(
      (g) => g.afdeling === 'Kruidenierswaren'
    )!;
    const saltRows = kruideniers.items.filter(
      (i) => i.nameText.toLowerCase() === 'zout'
    );
    const pepperRows = kruideniers.items.filter(
      (i) => i.nameText.toLowerCase() === 'zwarte peper'
    );
    expect(saltRows).toHaveLength(1);
    expect(pepperRows).toHaveLength(1);
  });

  it('telt gelijke fracties vóór afronding op (½ ui + ½ ui = 1 ui) en ondersteunt verschillende basisPersonen', () => {
    const recipeA: Recipe = {
      id: 'a',
      titel: 'Basis A',
      categorie: 'Stoof, Oven & Comfort',
      effort: 'Laag',
      basisPersonen: 4,
      bereidingstijd: 'ca. 20 minuten',
      extraKostenSchatting: 3,
      boodschappen: [
        {
          afdeling: 'Vers (Groente & Fruit)',
          items: [
            {
              amount: 1,
              unit: null,
              name: 'ui',
              note: 'gesnipperd',
              scalable: true,
              inVoorraad: true,
            },
          ],
        },
      ],
      keukengerei: ['Kookpan'],
      miseEnPlace: ['Snipper de ui.'],
      bereidingswijze: [{ stap: 1, titel: 'Stap A', tekst: 'Bak de ui.' }],
    };

    const recipeB: Recipe = {
      ...recipeA,
      id: 'b',
      titel: 'Erbij B',
      basisPersonen: 2,
      boodschappen: [
        {
          afdeling: 'Vers (Groente & Fruit)',
          items: [
            {
              amount: 0.5,
              unit: null,
              name: 'uien',
              note: 'gesnipperd',
              scalable: true,
              inVoorraad: false,
            },
          ],
        },
      ],
    };

    // Bij 2 personen: A = 0.5 ui, B = 0.5 ui -> samen 1 ui (en conservatief inVoorraad = false)
    const meal = composeMeal(recipeA, [recipeB], 2, false);
    const uiItem = meal.allGroceryGroups[0].items[0];
    expect(uiItem.quantityText).toBe('1');
    expect(uiItem.inVoorraad).toBe(false);
  });

  it('schaalt samengestelde maaltijd naar 2 personen en maakt een schone WhatsApp-boodschappenlijst', () => {
    const hutspot = getRecipeById('hutspot')!;
    const rookworst = getRecipeById('rookworst-met-stamppotjus')!;

    const meal = composeMeal(hutspot, [rookworst], 2, false);
    const listText = buildComposedClipboardList(meal, 2, new Set());

    expect(listText).toContain(
      'Boodschappen — Klassieke smeuïge Hutspot + Gelderse Rookworst (2 personen)'
    );
    expect(listText).toContain('500 gram kruimige aardappelen');
    expect(listText).toContain('250 gram winterpeen');
    expect(listText).toContain('1 stuk Gelderse rookworst');
    // Voorraadkast-items zoals roomboter/melk worden bij Kopieer lijst netjes weggelaten
    expect(listText).not.toContain('roomboter');
  });

  it('scheldt mise-en-place en bereidingsstappen per recept-ID zonder botsende sleutels en migreert oude localStorage keys', () => {
    const hutspot = getRecipeById('hutspot')!;
    const gehaktballen = getRecipeById('omas-gehaktballen')!;

    const meal = composeMeal(hutspot, [gehaktballen], 4, false);
    expect(meal.stepSections).toHaveLength(2);
    expect(meal.stepSections[0].steps[0].key).toBe(makeScopedKey('hutspot', 1));
    expect(meal.stepSections[1].steps[0].key).toBe(
      makeScopedKey('omas-gehaktballen', 1)
    );

    expect(normalizeScopedKeys([1, 2, 'omas-gehaktballen::1'], 'hutspot')).toEqual([
      'hutspot::1',
      'hutspot::2',
      'omas-gehaktballen::1',
    ]);
  });

  it('combineert 3 losse componenten (Varkenshaas + Aardappel Roast + Komkommersla) en toont herbruikbare omgekeerde koppelingen', () => {
    const varkenshaas = getRecipeById('gebraden-varkenshaas')!;
    const aardappelRoast = getRecipeById('snelle-aardappel-roast')!;
    const komkommersla = getRecipeById('zoetzure-komkommersla')!;

    expect(varkenshaas.aanbevolenErbij?.selectie).toBe('meerdere');

    const meal = composeMeal(varkenshaas, [aardappelRoast, komkommersla], 2, false);
    expect(meal.isComposed).toBe(true);
    expect(meal.addons).toHaveLength(2);
    expect(meal.stepSections).toHaveLength(3);
    expect(meal.extraKostenSchatting).toBeCloseTo(11.75, 2);

    // Komkommersla is automatisch als "Lekker bij" gekoppeld aan meerdere hoofdgerechten
    const reverseForKomkommer = getReversePairingsFor('zoetzure-komkommersla').map(
      (r) => r.id
    );
    expect(reverseForKomkommer).toContain('gebraden-varkenshaas');
    expect(reverseForKomkommer).toContain('stoofvlees-met-bokbier');
    expect(reverseForKomkommer).toContain('gfc-crispy-fried-chicken');
    expect(reverseForKomkommer).toContain('boeren-aardappelschotel-met-spek');
  });
});
