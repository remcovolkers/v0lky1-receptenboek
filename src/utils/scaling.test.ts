import { describe, expect, it } from 'vitest';
import {
  getAllRecipes,
  getOrderedGroceryGroups,
  getRecipeById,
  makeGroceryKey,
} from '../data/recipes';
import {
  buildClipboardShoppingList,
  formatAmount,
  formatEuro,
  formatGroceryDisplay,
  formatGroceryPlainLine,
  scaleAmount,
} from './scaling';

describe('scaleAmount & formatAmount', () => {
  it('schaalt gram en ml kook-logisch en rondt boven 100 af op 5', () => {
    expect(scaleAmount(500, 4, 2, true, 'gram')).toBe(250);
    expect(scaleAmount(500, 4, 6, true, 'gram')).toBe(750);
    expect(scaleAmount(500, 4, 3, true, 'gram')).toBe(375);
    expect(scaleAmount(500, 3, 2, true, 'ml')).toBe(335);
    expect(scaleAmount(50, 4, 3, true, 'ml')).toBe(38);
  });

  it('schaalt stuks en lepels naar natuurlijke kwarten en halven', () => {
    expect(scaleAmount(1, 4, 2, true, null)).toBe(0.5);
    expect(scaleAmount(1, 4, 1, true, 'el')).toBe(0.25);
    expect(scaleAmount(1, 4, 3, true, 'el')).toBe(0.75);
    expect(scaleAmount(1, 4, 6, true, 'el')).toBe(1.5);
  });

  it('laat niet-schaalbare items ongemoeid', () => {
    expect(scaleAmount(null, 4, 8, false, null)).toBeNull();
    expect(scaleAmount(100, 4, 8, false, 'gram')).toBeNull();
  });

  it('formatteert breuken en Nederlandse getallen schoon', () => {
    expect(formatAmount(0.25)).toBe('¼');
    expect(formatAmount(0.5)).toBe('½');
    expect(formatAmount(0.75)).toBe('¾');
    expect(formatAmount(1.5)).toBe('1½');
    expect(formatAmount(2)).toBe('2');
    expect(formatAmount(250)).toBe('250');
  });

  it('formatteert Nederlandse eurobedragen met komma', () => {
    expect(formatEuro(8.5)).toBe('€ 8,50');
    expect(formatEuro(0)).toBe('€ 0,00');
    expect(formatEuro(12.75)).toBe('€ 12,75');
  });
});

describe('formatGroceryDisplay & buildClipboardShoppingList', () => {
  it('formatteert schaalbare en niet-schaalbare regels correct', () => {
    const scaled = formatGroceryDisplay(
      {
        amount: 1,
        unit: null,
        name: 'ui',
        note: 'gesnipperd',
        scalable: true,
        inVoorraad: true,
      },
      4,
      2
    );
    expect(scaled).toEqual({
      quantityText: '½',
      nameText: 'ui',
      noteText: 'gesnipperd',
    });

    const plain = formatGroceryPlainLine(
      {
        amount: null,
        unit: null,
        name: 'Olie of boter om te bakken',
        note: null,
        scalable: false,
        inVoorraad: true,
      },
      4,
      6
    );
    expect(plain).toBe('Olie of boter om te bakken');
  });

  it('bouwt een schone WhatsApp-boodschappenlijst zonder afgevinkte items', () => {
    const recipe = getRecipeById('sticky-korean-beef-noodles');
    expect(recipe).toBeDefined();

    const groupsWithoutPantry = getOrderedGroceryGroups(recipe!, true);
    const beefKey = makeGroceryKey('Vleeswaren & Gevogelte', 'rundergehakt', null);

    const text = buildClipboardShoppingList(
      recipe!,
      groupsWithoutPantry,
      2,
      new Set([beefKey]),
      makeGroceryKey
    );

    expect(text).toContain('Sticky Korean Beef Noodles (2 personen)');
    expect(text).not.toContain('rundergehakt');
    expect(text).toContain('150 gram noedels');
    expect(text).toContain('½ el verse gember (geraspt)');
    expect(text).not.toContain('sojasaus');
  });

  it('laadt recepten via index.json in logische supermarktvolgorde', () => {
    const recipes = getAllRecipes();
    expect(recipes.length).toBeGreaterThanOrEqual(4);
    const noodles = getRecipeById('sticky-korean-beef-noodles');
    expect(noodles).toBeDefined();

    const sections = getOrderedGroceryGroups(noodles!, false).map((g) => g.afdeling);
    expect(sections).toEqual([
      'Vers (Groente & Fruit)',
      'Vleeswaren & Gevogelte',
      'Kruidenierswaren',
    ]);
  });
});
