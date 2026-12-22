import indexData from '../../data/recepten/index.json';
import {
  GroceryGroup,
  Recipe,
  RecipeIndex,
  RecipeRole,
  SUPERMARKET_SECTIONS,
} from '../types/recipe';

const rawModules = import.meta.glob<Recipe>('/data/recepten/*.json', {
  eager: true,
  import: 'default',
});

const recipeMap = new Map<string, Recipe>();

for (const [filePath, data] of Object.entries(rawModules)) {
  if (filePath.endsWith('/index.json')) continue;
  if (data && typeof data === 'object' && 'id' in data && typeof data.id === 'string') {
    recipeMap.set(data.id, data);
  }
}

const typedIndex = indexData as RecipeIndex;

const orderedRecipes: Recipe[] = [];
const seenIds = new Set<string>();

for (const entry of typedIndex.recepten ?? []) {
  const recipe = recipeMap.get(entry.id);
  if (recipe) {
    orderedRecipes.push(recipe);
    seenIds.add(entry.id);
  }
}

for (const [id, recipe] of recipeMap.entries()) {
  if (!seenIds.has(id)) {
    orderedRecipes.push(recipe);
  }
}

export function getAllRecipes(): Recipe[] {
  return orderedRecipes;
}

export function getRecipeById(id: string): Recipe | undefined {
  return recipeMap.get(id);
}

export function getRecipeRole(recipe: Recipe): RecipeRole {
  return recipe.rol ?? 'hoofdgerecht';
}

export function getRecommendedAddons(
  recipe: Recipe,
  recipePool?: readonly Recipe[]
): Recipe[] {
  const ids = recipe.aanbevolenErbij?.receptIds ?? [];
  const results: Recipe[] = [];
  const poolMap = recipePool
    ? new Map(recipePool.map((r) => [r.id, r]))
    : recipeMap;
  for (const id of ids) {
    if (id === recipe.id) continue;
    const found = poolMap.get(id);
    if (found) results.push(found);
  }
  return results;
}

/**
 * Leidt automatisch omgekeerde koppelingen af ("Lekker bij...") zonder dubbele JSON-administratie.
 */
export function getReversePairingsFor(
  recipeId: string,
  recipePool?: readonly Recipe[]
): Recipe[] {
  const source = recipePool ?? orderedRecipes;
  return source.filter(
    (candidate) =>
      candidate.id !== recipeId &&
      (candidate.aanbevolenErbij?.receptIds.includes(recipeId) ?? false)
  );
}

/**
 * Sorteert supermarktafdelingen in logische winkelloopvolgorde en slaat lege afdelingen over.
 */
export function getOrderedGroceryGroups(
  recipe: Recipe,
  hidePantry = false
): GroceryGroup[] {
  const orderIndex = new Map<string, number>(
    SUPERMARKET_SECTIONS.map((section, idx) => [section, idx])
  );

  return recipe.boodschappen
    .map((group) => ({
      ...group,
      items: hidePantry
        ? group.items.filter((item) => !item.inVoorraad)
        : group.items,
    }))
    .filter((group) => group.items.length > 0)
    .sort((a, b) => {
      const aIdx = orderIndex.get(a.afdeling) ?? 999;
      const bIdx = orderIndex.get(b.afdeling) ?? 999;
      return aIdx - bIdx;
    });
}

export function makeGroceryKey(
  afdeling: string,
  name: string,
  note: string | null = null
): string {
  return `${afdeling}::${name.toLowerCase()}::${(note ?? '').toLowerCase()}`;
}
