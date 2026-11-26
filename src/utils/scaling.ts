import { GroceryGroup, GroceryItem, Recipe } from '../types/recipe';

export const MIN_PERSONEN = 1;
export const MAX_PERSONEN = 12;

/**
 * Rondt geschaalde hoeveelheden kook-logisch af op basis van de eenheid.
 */
export function scaleAmount(
  amount: number | null,
  basisPersonen: number,
  gekozenPersonen: number,
  scalable: boolean,
  unit: string | null = null
): number | null {
  if (!scalable || amount === null || basisPersonen <= 0) {
    return null;
  }

  const raw = (amount * gekozenPersonen) / basisPersonen;
  const normalizedUnit = unit?.trim().toLowerCase() ?? null;

  if (normalizedUnit === 'gram' || normalizedUnit === 'ml') {
    if (raw >= 100) {
      return Math.round(raw / 5) * 5;
    }
    if (raw >= 10) {
      return Math.round(raw);
    }
    return Math.round(raw * 2) / 2;
  }

  // Lepels, stuks, hele groenten enz.
  if (raw < 3) {
    return Math.round(raw * 4) / 4;
  }
  if (raw < 10) {
    return Math.round(raw * 2) / 2;
  }
  return Math.round(raw);
}

/**
 * Formatteert een numerieke hoeveelheid in helder Nederlands met breuken waar natuurlijk.
 */
export function formatAmount(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  const whole = Math.floor(rounded);
  const fraction = Math.round((rounded - whole) * 100) / 100;

  if (fraction === 0) {
    return String(whole);
  }

  if (fraction === 0.25) {
    return whole === 0 ? '¼' : `${whole}¼`;
  }
  if (fraction === 0.5) {
    return whole === 0 ? '½' : `${whole}½`;
  }
  if (fraction === 0.75) {
    return whole === 0 ? '¾' : `${whole}¾`;
  }

  return rounded.toLocaleString('nl-NL', {
    maximumFractionDigits: 2,
  });
}

export interface FormattedGrocery {
  quantityText: string | null;
  nameText: string;
  noteText: string | null;
}

export function formatGroceryDisplay(
  item: GroceryItem,
  basisPersonen: number,
  gekozenPersonen: number
): FormattedGrocery {
  const scaled = scaleAmount(
    item.amount,
    basisPersonen,
    gekozenPersonen,
    item.scalable,
    item.unit
  );

  let quantityText: string | null = null;
  if (scaled !== null) {
    const formattedNum = formatAmount(scaled);
    quantityText = item.unit ? `${formattedNum} ${item.unit}` : formattedNum;
  }

  return {
    quantityText,
    nameText: item.name,
    noteText: item.note,
  };
}

export function formatGroceryPlainLine(
  item: GroceryItem,
  basisPersonen: number,
  gekozenPersonen: number
): string {
  const { quantityText, nameText, noteText } = formatGroceryDisplay(
    item,
    basisPersonen,
    gekozenPersonen
  );

  const base = quantityText ? `${quantityText} ${nameText}` : nameText;
  return noteText ? `${base} (${noteText})` : base;
}

export function formatEuro(amount: number): string {
  return `€ ${amount.toLocaleString('nl-NL', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function buildClipboardShoppingList(
  recipe: Recipe,
  orderedGroups: GroceryGroup[],
  gekozenPersonen: number,
  checkedKeys: Set<string>,
  makeKey: (afdeling: string, name: string, note: string | null) => string
): string {
  const sections: string[] = [];

  for (const group of orderedGroups) {
    const remainingLines: string[] = [];

    for (const item of group.items) {
      const key = makeKey(group.afdeling, item.name, item.note);
      if (checkedKeys.has(key)) continue;
      const line = formatGroceryPlainLine(item, recipe.basisPersonen, gekozenPersonen);
      remainingLines.push(`- ${line}`);
    }

    if (remainingLines.length > 0) {
      sections.push(`${group.afdeling}\n${remainingLines.join('\n')}`);
    }
  }

  const header = `Boodschappen — ${recipe.titel} (${gekozenPersonen} ${
    gekozenPersonen === 1 ? 'persoon' : 'personen'
  })`;

  if (sections.length === 0) {
    return `${header}\n\nAlles staat al in huis of is afgevinkt.`;
  }

  return `${header}\n\n${sections.join('\n\n')}`;
}
