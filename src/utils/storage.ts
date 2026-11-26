import { RecipeLocalState } from '../types/recipe';
import { makeScopedKey } from './compose';
import { MAX_PERSONEN, MIN_PERSONEN } from './scaling';

const STORAGE_PREFIX = 'receptenboek:v1:recipe:';

export function getDefaultRecipeState(basisPersonen: number): RecipeLocalState {
  return {
    personen: Math.min(MAX_PERSONEN, Math.max(MIN_PERSONEN, basisPersonen)),
    hidePantry: false,
    hidePantryOnPrint: false,
    checkedGroceries: [],
    checkedMiseEnPlace: [],
    checkedSteps: [],
  };
}

/**
 * Converteert eventuele oudere numerieke check-arrays automatisch naar scoped keys ("<recipeId>::<num>").
 */
export function normalizeScopedKeys(
  raw: unknown,
  fallbackRecipeId: string
): string[] {
  if (!Array.isArray(raw)) return [];
  const result: string[] = [];
  for (const entry of raw) {
    if (typeof entry === 'string' && entry.length > 0) {
      result.push(entry);
    } else if (typeof entry === 'number' && Number.isFinite(entry)) {
      result.push(makeScopedKey(fallbackRecipeId, entry));
    }
  }
  return result;
}

export function loadRecipeState(
  recipeId: string,
  basisPersonen: number
): RecipeLocalState {
  const fallback = getDefaultRecipeState(basisPersonen);

  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${recipeId}`);
    if (!raw) return fallback;

    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const personen =
      typeof parsed.personen === 'number' &&
      Number.isInteger(parsed.personen) &&
      parsed.personen >= MIN_PERSONEN &&
      parsed.personen <= MAX_PERSONEN
        ? parsed.personen
        : fallback.personen;

    return {
      personen,
      hidePantry: typeof parsed.hidePantry === 'boolean' ? parsed.hidePantry : false,
      hidePantryOnPrint:
        typeof parsed.hidePantryOnPrint === 'boolean'
          ? parsed.hidePantryOnPrint
          : false,
      checkedGroceries: Array.isArray(parsed.checkedGroceries)
        ? parsed.checkedGroceries.filter((x): x is string => typeof x === 'string')
        : [],
      checkedMiseEnPlace: normalizeScopedKeys(parsed.checkedMiseEnPlace, recipeId),
      checkedSteps: normalizeScopedKeys(parsed.checkedSteps, recipeId),
    };
  } catch {
    return fallback;
  }
}

export function saveRecipeState(recipeId: string, state: RecipeLocalState): void {
  try {
    window.localStorage.setItem(
      `${STORAGE_PREFIX}${recipeId}`,
      JSON.stringify(state)
    );
  } catch {
    // Negeer opslagfouten (bijv. privémodus of quota)
  }
}
