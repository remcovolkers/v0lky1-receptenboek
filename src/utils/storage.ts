import { RecipeLocalState } from '../types/recipe';
import { MAX_PERSONEN, MIN_PERSONEN } from './scaling';

const STORAGE_PREFIX = 'receptenboek:v1:recipe:';

export function getDefaultRecipeState(basisPersonen: number): RecipeLocalState {
  return {
    personen: Math.min(MAX_PERSONEN, Math.max(MIN_PERSONEN, basisPersonen)),
    hidePantry: false,
    checkedGroceries: [],
    checkedMiseEnPlace: [],
    checkedSteps: [],
  };
}

export function loadRecipeState(
  recipeId: string,
  basisPersonen: number
): RecipeLocalState {
  const fallback = getDefaultRecipeState(basisPersonen);

  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${recipeId}`);
    if (!raw) return fallback;

    const parsed = JSON.parse(raw) as Partial<RecipeLocalState>;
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
      checkedGroceries: Array.isArray(parsed.checkedGroceries)
        ? parsed.checkedGroceries.filter((x): x is string => typeof x === 'string')
        : [],
      checkedMiseEnPlace: Array.isArray(parsed.checkedMiseEnPlace)
        ? parsed.checkedMiseEnPlace.filter((x): x is number => typeof x === 'number')
        : [],
      checkedSteps: Array.isArray(parsed.checkedSteps)
        ? parsed.checkedSteps.filter((x): x is number => typeof x === 'number')
        : [],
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
