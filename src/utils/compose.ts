import {
  EffortLevel,
  GroceryItem,
  PreparationStep,
  Recipe,
  SUPERMARKET_SECTIONS,
  SupermarketSection,
} from '../types/recipe';
import {
  calculateDynamicMealCost,
  PantryCatalogIndex,
  RecipePantrySummary,
  resolveGroceryItemPantry,
} from './pantry';
import {
  formatAmount,
  formatUnitForAmount,
  roundCulinaryAmount,
} from './scaling';

export interface PantryRuntimeLookup {
  catalog: PantryCatalogIndex;
  activePantryIds: ReadonlySet<string>;
}

export const MAX_ADDONS = 2;

const EFFORT_RANK: Record<EffortLevel, number> = {
  Laag: 1,
  Gemiddeld: 2,
  Hoog: 3,
};

export interface MergedGroceryItem {
  key: string;
  afdeling: SupermarketSection;
  quantityText: string | null;
  nameText: string;
  noteText: string | null;
  inVoorraad: boolean;
  scalable: boolean;
  /** Alleen gevuld wanneer eenzelfde basisingrediënt met andere snijwijze/eenheid uit meerdere recepten komt. */
  sourceLabel: string | null;
}

export interface MergedGroceryGroup {
  afdeling: SupermarketSection;
  items: MergedGroceryItem[];
}

export interface ComponentMiseSection {
  recipeId: string;
  recipeTitle: string;
  shortTitle: string;
  isPrimary: boolean;
  items: Array<{
    key: string;
    text: string;
  }>;
}

export interface ComponentStepsSection {
  recipeId: string;
  recipeTitle: string;
  shortTitle: string;
  isPrimary: boolean;
  steps: Array<
    PreparationStep & {
      key: string;
    }
  >;
}

export interface CostBreakdownItem {
  recipeId: string;
  titel: string;
  shortTitle: string;
  amount: number;
  basisPersonen: number;
}

export interface ComposedMeal {
  primary: Recipe;
  addons: Recipe[];
  isComposed: boolean;
  titel: string;
  effort: EffortLevel;
  timeDisplay: string;
  extraKostenSchatting: number;
  baseKostenSchatting: number;
  pantrySummary: RecipePantrySummary;
  costBreakdown: CostBreakdownItem[];
  groceryGroups: MergedGroceryGroup[];
  allGroceryGroups: MergedGroceryGroup[];
  totalPantryCount: number;
  keukengerei: string[];
  miseSections: ComponentMiseSection[];
  stepSections: ComponentStepsSection[];
}

export function makeScopedKey(recipeId: string, itemId: number | string): string {
  return `${recipeId}::${itemId}`;
}

export function getShortRecipeTitle(titel: string): string {
  const withoutMet = titel.split(' met ')[0].trim();
  return withoutMet.length >= 4 ? withoutMet : titel;
}

/**
 * Normaliseert basis-ingrediëntnamen voor herkenning van enkelvoud/meervoud (bijv. ui/uien, ei/eieren).
 */
function normalizeBaseName(name: string): string {
  const cleaned = name.trim().toLowerCase().replace(/\s+/g, ' ');
  if (cleaned === 'uien') return 'ui';
  if (cleaned === 'eieren') return 'ei';
  if (cleaned === 'teentje knoflook') return 'teentjes knoflook';
  return cleaned;
}

function normalizeText(value: string | null): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function makeGroceryBucketKey(
  afdeling: SupermarketSection,
  item: Pick<GroceryItem, 'name' | 'unit' | 'note' | 'scalable'>
): string {
  const baseName = normalizeBaseName(item.name);
  const normUnit = normalizeText(item.unit);
  const normNote = normalizeText(item.note);
  return `${afdeling}::${baseName}::${normUnit}::${
    item.scalable ? 's' : 'n'
  }::${normNote}`;
}

interface RawBucket {
  afdeling: SupermarketSection;
  baseName: string;
  displayName: string;
  unit: string | null;
  note: string | null;
  scalable: boolean;
  rawAmountSum: number;
  inVoorraad: boolean;
  sourceTitles: Set<string>;
}

function buildMergedGroups(
  recipes: Recipe[],
  personen: number,
  pantry?: PantryRuntimeLookup
): MergedGroceryGroup[] {
  const buckets = new Map<string, RawBucket>();
  const baseNameBucketsBySection = new Map<string, Set<string>>();

  for (const recipe of recipes) {
    const shortTitle = getShortRecipeTitle(recipe.titel);
    for (const group of recipe.boodschappen) {
      for (const item of group.items) {
        const baseName = normalizeBaseName(item.name);
        const bucketId = makeGroceryBucketKey(group.afdeling, item);

        const sectionBaseKey = `${group.afdeling}::${baseName}`;
        if (!baseNameBucketsBySection.has(sectionBaseKey)) {
          baseNameBucketsBySection.set(sectionBaseKey, new Set());
        }
        baseNameBucketsBySection.get(sectionBaseKey)!.add(bucketId);

        const rawScaled =
          item.scalable && item.amount !== null && recipe.basisPersonen > 0
            ? (item.amount * personen) / recipe.basisPersonen
            : 0;

        const resolvedInVoorraad = pantry
          ? resolveGroceryItemPantry(
              item,
              group.afdeling,
              pantry.catalog,
              pantry.activePantryIds
            ).isInPantry
          : item.inVoorraad;

        const existing = buckets.get(bucketId);
        if (existing) {
          existing.rawAmountSum += rawScaled;
          // Conservatief: alleen voorraad als elke bron het als voorraad markeert
          existing.inVoorraad = existing.inVoorraad && resolvedInVoorraad;
          existing.sourceTitles.add(shortTitle);
        } else {
          buckets.set(bucketId, {
            afdeling: group.afdeling,
            baseName,
            displayName: item.name,
            unit: item.unit,
            note: item.note,
            scalable: item.scalable,
            rawAmountSum: rawScaled,
            inVoorraad: resolvedInVoorraad,
            sourceTitles: new Set([shortTitle]),
          });
        }
      }
    }
  }

  const sectionMap = new Map<SupermarketSection, MergedGroceryItem[]>();

  for (const [bucketId, bucket] of buckets.entries()) {
    const sectionBaseKey = `${bucket.afdeling}::${bucket.baseName}`;
    const hasVariantInSameSection =
      (baseNameBucketsBySection.get(sectionBaseKey)?.size ?? 0) > 1;

    let quantityText: string | null = null;
    if (bucket.scalable && bucket.rawAmountSum > 0) {
      const rounded = roundCulinaryAmount(bucket.rawAmountSum, bucket.unit);
      const formattedNum = formatAmount(rounded);
      const displayUnit = formatUnitForAmount(bucket.unit, rounded);
      quantityText = displayUnit ? `${formattedNum} ${displayUnit}` : formattedNum;
    }

    // Bij gecombineerde recepten met verschillende snijwijze/eenheid van hetzelfde basisingrediënt
    // tonen we expliciet de herkomst zodat mise-en-place nooit misloopt.
    const sourceLabel =
      recipes.length > 1 && hasVariantInSameSection
        ? Array.from(bucket.sourceTitles).join(' & ')
        : null;

    const mergedItem: MergedGroceryItem = {
      key: bucketId,
      afdeling: bucket.afdeling,
      quantityText,
      nameText: bucket.displayName,
      noteText: bucket.note,
      inVoorraad: bucket.inVoorraad,
      scalable: bucket.scalable,
      sourceLabel,
    };

    if (!sectionMap.has(bucket.afdeling)) {
      sectionMap.set(bucket.afdeling, []);
    }
    sectionMap.get(bucket.afdeling)!.push(mergedItem);
  }

  const orderedGroups: MergedGroceryGroup[] = [];
  for (const section of SUPERMARKET_SECTIONS) {
    const items = sectionMap.get(section);
    if (items && items.length > 0) {
      orderedGroups.push({ afdeling: section, items });
    }
  }

  return orderedGroups;
}

export function filterGroceryGroupsForPantry(
  groups: MergedGroceryGroup[],
  hidePantry: boolean
): MergedGroceryGroup[] {
  if (!hidePantry) return groups;
  return groups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !item.inVoorraad),
    }))
    .filter((group) => group.items.length > 0);
}

export function formatMergedGroceryLine(item: MergedGroceryItem): string {
  const base = item.quantityText
    ? `${item.quantityText} ${item.nameText}`
    : item.nameText;
  const withNote = item.noteText ? `${base} (${item.noteText})` : base;
  return item.sourceLabel ? `${withNote} — ${item.sourceLabel}` : withNote;
}

function formatComposedTime(recipes: Recipe[]): string {
  const parsedMinutes = recipes.map((r) => {
    const match = r.bereidingstijd.match(/(\d+)/);
    return match ? Number(match[1]) : null;
  });

  if (parsedMinutes.every((m): m is number => m !== null && m > 0)) {
    const longest = Math.max(...parsedMinutes);
    return `ca. ${longest} min (${parsedMinutes.join(' + ')} min, deels tegelijk)`;
  }

  return recipes
    .map((r) => `${getShortRecipeTitle(r.titel)}: ${r.bereidingstijd}`)
    .join(' · ');
}

export function composeMeal(
  primary: Recipe,
  addons: Recipe[],
  personen: number,
  hidePantry = false,
  pantry?: PantryRuntimeLookup,
  primaryScopeId?: string
): ComposedMeal {
  const uniqueAddons: Recipe[] = [];
  const seen = new Set<string>([primary.id]);
  for (const addon of addons) {
    if (uniqueAddons.length >= MAX_ADDONS) break;
    if (!seen.has(addon.id)) {
      seen.add(addon.id);
      uniqueAddons.push(addon);
    }
  }

  const allRecipes = [primary, ...uniqueAddons];
  const isComposed = uniqueAddons.length > 0;

  const titel = isComposed
    ? `${primary.titel} + ${uniqueAddons
        .map((addon) => getShortRecipeTitle(addon.titel))
        .join(' + ')}`
    : primary.titel;

  const effort = allRecipes.reduce<EffortLevel>(
    (highest, current) =>
      EFFORT_RANK[current.effort] > EFFORT_RANK[highest]
        ? current.effort
        : highest,
    primary.effort
  );

  const timeDisplay = isComposed
    ? formatComposedTime(allRecipes)
    : primary.bereidingstijd;

  const baseKostenSchatting =
    Math.round(
      allRecipes.reduce((sum, r) => sum + r.extraKostenSchatting, 0) * 100
    ) / 100;

  const allGroceryGroups = buildMergedGroups(allRecipes, personen, pantry);
  const groceryGroups = filterGroceryGroupsForPantry(allGroceryGroups, hidePantry);

  const totalPantryCount = allGroceryGroups.reduce(
    (sum, group) => sum + group.items.filter((item) => item.inVoorraad).length,
    0
  );

  const totalMergedCount = allGroceryGroups.reduce(
    (sum, group) => sum + group.items.length,
    0
  );

  const pantrySummary: RecipePantrySummary = pantry
    ? calculateDynamicMealCost(allRecipes, pantry.catalog, pantry.activePantryIds)
    : {
        totalCount: totalMergedCount,
        pantryCount: totalPantryCount,
        toBuyCount: totalMergedCount - totalPantryCount,
        checkedToBuyCount: 0,
        baseCost: baseKostenSchatting,
        estimatedCost: baseKostenSchatting,
        isAdjusted: false,
      };

  const extraKostenSchatting = pantrySummary.estimatedCost;

  const costBreakdown: CostBreakdownItem[] = allRecipes.map((r) => ({
    recipeId: r.id,
    titel: r.titel,
    shortTitle: getShortRecipeTitle(r.titel),
    amount: pantry
      ? calculateDynamicMealCost([r], pantry.catalog, pantry.activePantryIds)
          .estimatedCost
      : r.extraKostenSchatting,
    basisPersonen: r.basisPersonen,
  }));

  const seenUtensils = new Set<string>();
  const keukengerei: string[] = [];
  for (const recipe of allRecipes) {
    for (const tool of recipe.keukengerei) {
      const norm = tool.trim().toLowerCase();
      if (!seenUtensils.has(norm)) {
        seenUtensils.add(norm);
        keukengerei.push(tool);
      }
    }
  }

  const miseSections: ComponentMiseSection[] = allRecipes.map((recipe, idx) => {
    const scopeId = idx === 0 && primaryScopeId ? primaryScopeId : recipe.id;
    return {
      recipeId: recipe.id,
      recipeTitle: recipe.titel,
      shortTitle: getShortRecipeTitle(recipe.titel),
      isPrimary: idx === 0,
      items: recipe.miseEnPlace.map((text, itemIndex) => ({
        key: makeScopedKey(scopeId, itemIndex),
        text,
      })),
    };
  });

  const stepSections: ComponentStepsSection[] = allRecipes.map((recipe, idx) => {
    const scopeId = idx === 0 && primaryScopeId ? primaryScopeId : recipe.id;
    return {
      recipeId: recipe.id,
      recipeTitle: recipe.titel,
      shortTitle: getShortRecipeTitle(recipe.titel),
      isPrimary: idx === 0,
      steps: recipe.bereidingswijze.map((step) => ({
        ...step,
        key: makeScopedKey(scopeId, step.stap),
      })),
    };
  });

  return {
    primary,
    addons: uniqueAddons,
    isComposed,
    titel,
    effort,
    timeDisplay,
    extraKostenSchatting,
    baseKostenSchatting,
    pantrySummary,
    costBreakdown,
    groceryGroups,
    allGroceryGroups,
    totalPantryCount,
    keukengerei,
    miseSections,
    stepSections,
  };
}

export function buildComposedClipboardList(
  meal: ComposedMeal,
  gekozenPersonen: number,
  checkedKeys: Set<string>
): string {
  const groupsToCopy = filterGroceryGroupsForPantry(meal.allGroceryGroups, true);
  const sections: string[] = [];

  for (const group of groupsToCopy) {
    const remainingLines: string[] = [];
    for (const item of group.items) {
      if (checkedKeys.has(item.key)) continue;
      remainingLines.push(`- ${formatMergedGroceryLine(item)}`);
    }
    if (remainingLines.length > 0) {
      sections.push(`${group.afdeling}\n${remainingLines.join('\n')}`);
    }
  }

  const header = `Boodschappen — ${meal.titel} (${gekozenPersonen} ${
    gekozenPersonen === 1 ? 'persoon' : 'personen'
  })`;

  if (sections.length === 0) {
    return `${header}\n\nAlles staat al in huis of is afgevinkt.`;
  }

  return `${header}\n\n${sections.join('\n\n')}`;
}

export type { GroceryItem };
