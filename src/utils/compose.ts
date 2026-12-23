import {
  EffortLevel,
  GroceryItem,
  PrepMoment,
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

export type PrepViewMode = 'combined' | 'separate';

/**
 * Formatteert minuten vóór serveren naar een rustig, scanbaar label (bijv. `-40 min`, `-2u 30`, `Klaar`).
 */
export function formatCountdownMinutes(minutes: number, compact = false): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return 'Klaar';
  const rounded = Math.round(minutes);
  if (rounded < 60) {
    return compact ? `-${rounded}m` : `-${rounded} min`;
  }
  const hours = Math.floor(rounded / 60);
  const rem = rounded % 60;
  if (rem === 0) {
    return `-${hours}u`;
  }
  return `-${hours}u ${String(rem).padStart(2, '0')}`;
}

/**
 * Parseert een 24-uurs tijdstring (`HH:MM`) naar minuten vanaf middernacht (0–1439).
 */
export function parseServeTimeHHMM(raw: string | null | undefined): number | null {
  if (typeof raw !== 'string') return null;
  const match = raw.trim().match(/^([01]\d|2[0-3]):([0-5]\d)$/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Formatteert minuten vanaf middernacht (met veilige wrap rond 00:00) als `HH:MM`.
 */
export function formatClockTimeFromMinutes(totalMinutes: number): string {
  const norm = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(norm / 60)).padStart(2, '0');
  const mm = String(norm % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Geeft per stap het tijdlabel terug: kloktijd (`17:50`) als `targetServeTime` is ingevuld,
 * anders relatieve afteltijd (`-40 min`, `-2u 30`, `Klaar`).
 */
export function formatStepScheduleLabel(
  minutesBeforeDone: number | undefined,
  targetServeTime?: string | null,
  compact = false
): string | null {
  if (
    typeof minutesBeforeDone !== 'number' ||
    !Number.isFinite(minutesBeforeDone) ||
    minutesBeforeDone < 0
  ) {
    return null;
  }
  const serveMinutes = parseServeTimeHHMM(targetServeTime);
  if (serveMinutes !== null) {
    return formatClockTimeFromMinutes(serveMinutes - minutesBeforeDone);
  }
  return formatCountdownMinutes(minutesBeforeDone, compact);
}

/**
 * Berekent het startmoment (`HH:MM`) op basis van de langste tijdlijn-stap en gewenste eettijd.
 */
export function computeStartClockTime(
  maxMinutesBeforeDone: number,
  targetServeTime: string | null | undefined
): string | null {
  const serveMinutes = parseServeTimeHHMM(targetServeTime);
  if (
    serveMinutes === null ||
    !Number.isFinite(maxMinutesBeforeDone) ||
    maxMinutesBeforeDone < 0
  ) {
    return null;
  }
  return formatClockTimeFromMinutes(serveMinutes - maxMinutesBeforeDone);
}

export function getRecipeMaxStepMinutes(recipe: Recipe): number | null {
  const valid = recipe.bereidingswijze
    .map((s) => s.minutenVoorServeren)
    .filter((m): m is number => typeof m === 'number' && Number.isFinite(m) && m >= 0);
  if (valid.length === 0) return null;
  return Math.max(...valid);
}

export function parseBereidingstijdMinutes(text: string): number | null {
  const hourMatch = text.match(/(\d+(?:[.,]\d+)?)\s*uur/i);
  if (hourMatch) {
    const hours = Number(hourMatch[1].replace(',', '.'));
    if (Number.isFinite(hours) && hours > 0) return Math.round(hours * 60);
  }
  const minMatch = text.match(/(\d+(?:[.,]\d+)?)\s*min/i);
  if (minMatch) {
    const mins = Number(minMatch[1].replace(',', '.'));
    if (Number.isFinite(mins) && mins > 0) return Math.round(mins);
  }
  const plainMatch = text.match(/(\d+)/);
  return plainMatch ? Number(plainMatch[1]) : null;
}

function formatDurationCompact(minutes: number): string {
  const rounded = Math.round(minutes);
  if (rounded >= 90) {
    const hours = Math.floor(rounded / 60);
    const rem = rounded % 60;
    return rem === 0 ? `${hours} uur` : `${hours}u ${String(rem).padStart(2, '0')}`;
  }
  return `${rounded} min`;
}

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
  bereidingsMoment: PrepMoment;
  isSeparate: boolean;
  steps: Array<
    PreparationStep & {
      key: string;
    }
  >;
}

export interface CombinedTimelineStep {
  key: string;
  stap: number;
  titel: string;
  tekst: string;
  minutenVoorServeren?: number;
  recipeId: string;
  recipeTitle: string;
  shortTitle: string;
  isPrimary: boolean;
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
  /** Componenten die standaard `vooraf` (apart) staan bij dit gecombineerde gerecht. */
  defaultSeparateRecipeIds: string[];
  /** Actueel apart gezette component-ID's binnen dit gerecht. */
  separateRecipeIds: string[];
  /** Secties die apart / vooraf bereid worden in de hybride weergave. */
  separateStepSections: ComponentStepsSection[];
  /** Secties die meedraaien in de gecombineerde warme tijdlijn. */
  timedStepSections: ComponentStepsSection[];
  /** Gezamenlijke tijdlijn, aflopend op `minutenVoorServeren` richting 0 (serveren). */
  combinedTimeline: CombinedTimelineStep[];
  /** Starttijd (in minuten vóór serveren) van de actieve gecombineerde tijdlijn. */
  timelineStartMinutes: number;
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
    const stepMax = getRecipeMaxStepMinutes(r);
    if (stepMax !== null && stepMax > 0) return stepMax;
    return parseBereidingstijdMinutes(r.bereidingstijd);
  });

  if (parsedMinutes.every((m): m is number => m !== null && m > 0)) {
    const longest = Math.max(...parsedMinutes);
    const hasHours = parsedMinutes.some((m) => m >= 90);
    const parts = hasHours
      ? parsedMinutes.map((m) => formatDurationCompact(m)).join(' + ')
      : `${parsedMinutes.join(' + ')} min`;
    return `ca. ${formatDurationCompact(longest)} (${parts}, deels tegelijk)`;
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
  primaryScopeId?: string,
  separateRecipeIds?: readonly string[]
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

  const validComponentIds = new Set(allRecipes.map((r) => r.id));
  const voorafIds = isComposed
    ? allRecipes.filter((r) => r.bereidingsMoment === 'vooraf').map((r) => r.id)
    : [];
  // Alleen standaard apart zetten als er ten minste één warm/direct gerecht overblijft voor de tijdlijn
  const defaultSeparateRecipeIds =
    voorafIds.length > 0 && voorafIds.length < allRecipes.length ? voorafIds : [];

  const effectiveSeparateIds =
    isComposed && separateRecipeIds !== undefined
      ? Array.from(new Set(separateRecipeIds.filter((id) => validComponentIds.has(id))))
      : defaultSeparateRecipeIds;
  const separateSet = new Set(effectiveSeparateIds);

  const stepSections: ComponentStepsSection[] = allRecipes.map((recipe, idx) => {
    const scopeId = idx === 0 && primaryScopeId ? primaryScopeId : recipe.id;
    return {
      recipeId: recipe.id,
      recipeTitle: recipe.titel,
      shortTitle: getShortRecipeTitle(recipe.titel),
      isPrimary: idx === 0,
      bereidingsMoment: recipe.bereidingsMoment ?? 'direct',
      isSeparate: separateSet.has(recipe.id),
      steps: recipe.bereidingswijze.map((step) => ({
        ...step,
        key: makeScopedKey(scopeId, step.stap),
      })),
    };
  });

  const separateStepSections = stepSections.filter((s) => s.isSeparate);
  const timedStepSections = stepSections.filter((s) => !s.isSeparate);

  const timelineWithOrder: Array<{
    item: CombinedTimelineStep;
    componentIdx: number;
    sortMinutes: number;
  }> = [];

  timedStepSections.forEach((section, componentIdx) => {
    for (const step of section.steps) {
      const sortMinutes =
        typeof step.minutenVoorServeren === 'number' &&
        Number.isFinite(step.minutenVoorServeren)
          ? step.minutenVoorServeren
          : -1;
      timelineWithOrder.push({
        item: {
          key: step.key,
          stap: step.stap,
          titel: step.titel,
          tekst: step.tekst,
          ...(typeof step.minutenVoorServeren === 'number'
            ? { minutenVoorServeren: step.minutenVoorServeren }
            : {}),
          recipeId: section.recipeId,
          recipeTitle: section.recipeTitle,
          shortTitle: section.shortTitle,
          isPrimary: section.isPrimary,
        },
        componentIdx,
        sortMinutes,
      });
    }
  });

  timelineWithOrder.sort((a, b) => {
    if (b.sortMinutes !== a.sortMinutes) return b.sortMinutes - a.sortMinutes;
    if (a.item.isPrimary !== b.item.isPrimary) return a.item.isPrimary ? -1 : 1;
    if (a.componentIdx !== b.componentIdx) return a.componentIdx - b.componentIdx;
    return a.item.stap - b.item.stap;
  });

  const combinedTimeline = timelineWithOrder.map((entry) => entry.item);

  const timelineCandidates = (
    combinedTimeline.length > 0
      ? combinedTimeline
      : stepSections.flatMap((s) => s.steps)
  )
    .map((s) => s.minutenVoorServeren)
    .filter((m): m is number => typeof m === 'number' && Number.isFinite(m) && m >= 0);

  const timelineStartMinutes =
    timelineCandidates.length > 0 ? Math.max(...timelineCandidates) : 0;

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
    defaultSeparateRecipeIds,
    separateRecipeIds: effectiveSeparateIds,
    separateStepSections,
    timedStepSections,
    combinedTimeline,
    timelineStartMinutes,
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
