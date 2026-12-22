import { EffortLevel, Recipe } from '../types/recipe';
import {
  calculateDynamicMealCost,
  PantryCatalogIndex,
  RecipePantrySummary,
} from './pantry';
import { formatEuro } from './scaling';

export const BASIS_VARIANT_ID = 'basis';

const EFFORT_ORDER: Record<EffortLevel, number> = {
  Laag: 1,
  Gemiddeld: 2,
  Hoog: 3,
};

export interface ResolvedRecipeVariant {
  id: string;
  isBasis: boolean;
  label: string;
  omschrijving: string | null;
  /** Volledig uitgeschreven Recipe-object voor de gekozen uitvoering. */
  recipe: Recipe;
  /** Unieke scope-sleutel voor mise-en-place / bereidingsstappen zodat vinkjes per versie niet botsen. */
  scopeId: string;
}

export interface ActiveVariantResolution {
  hasVariants: boolean;
  variants: ResolvedRecipeVariant[];
  active: ResolvedRecipeVariant;
  isInvalidRequested: boolean;
  sectionLabel: string;
}

export interface RecipeOverviewMetrics {
  hasVariants: boolean;
  variantCount: number;
  variantLabels: string[];
  minEffort: EffortLevel;
  maxEffort: EffortLevel;
  allEfforts: Set<EffortLevel>;
  timeDisplay: string;
  minCost: number;
  maxCost: number;
  minToBuyCount: number;
  maxToBuyCount: number;
  minTotalCount: number;
  maxTotalCount: number;
  /** Beste (minste te halen / goedkoopste) samenvatting — gebruikt voor "Minste te halen"-sortering. */
  bestSummary: RecipePantrySummary;
  /** True als minstens 1 variant volledig in huis is (€ 0,00). */
  anyAllInStock: boolean;
  /** True als álle varianten volledig in huis zijn. */
  allInStock: boolean;
}

export function hasRecipeVariants(recipe: Recipe): boolean {
  return Boolean(recipe.varianten && recipe.varianten.opties.length > 0);
}

/**
 * Geeft voor elk recept een uniforme lijst van uitvoeringen terug:
 * - Gewone recepten zonder `varianten`: 1 entry (basis).
 * - Recepten met `varianten`: `[basis, ...opties]`.
 */
export function getRecipeVariants(recipe: Recipe): ResolvedRecipeVariant[] {
  if (!recipe.varianten || recipe.varianten.opties.length === 0) {
    return [
      {
        id: BASIS_VARIANT_ID,
        isBasis: true,
        label: 'Standaard',
        omschrijving: null,
        recipe,
        scopeId: recipe.id,
      },
    ];
  }

  const { basisLabel, basisOmschrijving, opties } = recipe.varianten;
  const basisRecipe: Recipe = {
    ...recipe,
    titel: `${recipe.titel} — ${basisLabel}`,
  };

  const list: ResolvedRecipeVariant[] = [
    {
      id: BASIS_VARIANT_ID,
      isBasis: true,
      label: basisLabel,
      omschrijving: basisOmschrijving ?? null,
      recipe: basisRecipe,
      scopeId: recipe.id,
    },
  ];

  for (const opt of opties) {
    const variantRecipe: Recipe = {
      ...recipe,
      titel: opt.titel ?? `${recipe.titel} — ${opt.label}`,
      effort: opt.effort,
      bereidingstijd: opt.bereidingstijd,
      extraKostenSchatting: opt.extraKostenSchatting,
      boodschappen: opt.boodschappen,
      keukengerei: opt.keukengerei,
      miseEnPlace: opt.miseEnPlace,
      bereidingswijze: opt.bereidingswijze,
    };

    list.push({
      id: opt.id,
      isBasis: false,
      label: opt.label,
      omschrijving: opt.omschrijving ?? null,
      recipe: variantRecipe,
      scopeId: `${recipe.id}@${opt.id}`,
    });
  }

  return list;
}

/**
 * Kiest de actieve variant op basis van de URL-parameter `?variant=...` (met veilige fallback naar basis).
 */
export function resolveRecipeVariant(
  recipe: Recipe,
  requestedVariantId: string | null | undefined
): ActiveVariantResolution {
  const variants = getRecipeVariants(recipe);
  const hasVariants = variants.length > 1;
  const sectionLabel = recipe.varianten?.label ?? 'Kies jouw uitvoering';
  const cleaned = (requestedVariantId ?? '').trim();

  if (!hasVariants || !cleaned || cleaned === BASIS_VARIANT_ID) {
    return {
      hasVariants,
      variants,
      active: variants[0],
      isInvalidRequested: Boolean(cleaned && cleaned !== BASIS_VARIANT_ID && !hasVariants),
      sectionLabel,
    };
  }

  const match = variants.find((v) => v.id === cleaned);
  if (match) {
    return {
      hasVariants,
      variants,
      active: match,
      isInvalidRequested: false,
      sectionLabel,
    };
  }

  return {
    hasVariants,
    variants,
    active: variants[0],
    isInvalidRequested: true,
    sectionLabel,
  };
}

/**
 * Parst een bereidingstijdstring naar minuten voor automatische tijdranges (bijv. "ca. 20 minuten" -> 20).
 */
export function parsePreparationMinutes(raw: string): number | null {
  const lower = raw.toLowerCase();
  const minMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*(?:min|minuten)/);
  if (minMatch) {
    const num = Number(minMatch[1].replace(',', '.'));
    return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
  }
  const hourMatch = lower.match(/(\d+(?:[.,]\d+)?)\s*uur/);
  if (hourMatch) {
    const num = Number(hourMatch[1].replace(',', '.'));
    return Number.isFinite(num) && num > 0 ? Math.round(num * 60) : null;
  }
  const fallback = lower.match(/(\d+)/);
  if (fallback) {
    const num = Number(fallback[1]);
    return Number.isFinite(num) && num > 0 ? num : null;
  }
  return null;
}

export function formatTimeRange(variants: ResolvedRecipeVariant[]): string {
  if (variants.length <= 1) {
    return variants[0]?.recipe.bereidingstijd ?? '';
  }

  const parsed = variants.map((v) => parsePreparationMinutes(v.recipe.bereidingstijd));
  if (parsed.every((m): m is number => m !== null && m > 0)) {
    const min = Math.min(...parsed);
    const max = Math.max(...parsed);
    if (min === max) {
      return variants[0].recipe.bereidingstijd;
    }
    return `ca. ${min}–${max} min`;
  }

  return variants[0].recipe.bereidingstijd;
}

export function formatOverviewCostDisplay(metrics: RecipeOverviewMetrics): string {
  if (metrics.allInStock) {
    return '€ 0,00 (alles in huis)';
  }
  if (!metrics.hasVariants || Math.abs(metrics.minCost - metrics.maxCost) < 0.01) {
    return metrics.minToBuyCount === 0
      ? '€ 0,00 (alles in huis)'
      : `~${formatEuro(metrics.minCost)} extra`;
  }
  if (metrics.minCost <= 0) {
    return `€ 0,00 – ${formatEuro(metrics.maxCost)} extra`;
  }
  return `~${formatEuro(metrics.minCost)} – ${formatEuro(metrics.maxCost)} extra`;
}

export function getRecipeOverviewMetrics(
  recipe: Recipe,
  catalog: PantryCatalogIndex,
  activePantryIds: ReadonlySet<string>
): RecipeOverviewMetrics {
  const variants = getRecipeVariants(recipe);
  const hasVariants = variants.length > 1;

  const summaries = variants.map((v) =>
    calculateDynamicMealCost([v.recipe], catalog, activePantryIds)
  );

  let bestSummary = summaries[0];
  for (const current of summaries.slice(1)) {
    if (
      current.toBuyCount < bestSummary.toBuyCount ||
      (current.toBuyCount === bestSummary.toBuyCount &&
        current.estimatedCost < bestSummary.estimatedCost)
    ) {
      bestSummary = current;
    }
  }

  const effortsSorted = [...variants]
    .map((v) => v.recipe.effort)
    .sort((a, b) => EFFORT_ORDER[a] - EFFORT_ORDER[b]);

  const minCost = Math.min(...summaries.map((s) => s.estimatedCost));
  const maxCost = Math.max(...summaries.map((s) => s.estimatedCost));
  const minToBuyCount = Math.min(...summaries.map((s) => s.toBuyCount));
  const maxToBuyCount = Math.max(...summaries.map((s) => s.toBuyCount));
  const minTotalCount = Math.min(...summaries.map((s) => s.totalCount));
  const maxTotalCount = Math.max(...summaries.map((s) => s.totalCount));

  return {
    hasVariants,
    variantCount: variants.length,
    variantLabels: variants.map((v) => v.label),
    minEffort: effortsSorted[0],
    maxEffort: effortsSorted[effortsSorted.length - 1],
    allEfforts: new Set(effortsSorted),
    timeDisplay: formatTimeRange(variants),
    minCost,
    maxCost,
    minToBuyCount,
    maxToBuyCount,
    minTotalCount,
    maxTotalCount,
    bestSummary,
    anyAllInStock: minToBuyCount === 0,
    allInStock: maxToBuyCount === 0,
  };
}

function variantSearchableText(
  baseRecipe: Recipe,
  variant: ResolvedRecipeVariant,
  linkedNames: string[]
): string {
  return [
    baseRecipe.titel,
    baseRecipe.categorie,
    ...(baseRecipe.keukens ?? []),
    variant.label,
    variant.omschrijving ?? '',
    variant.recipe.effort,
    ...linkedNames,
    ...variant.recipe.boodschappen.flatMap((g) =>
      g.items.flatMap((i) => [i.name, i.note ?? ''])
    ),
  ]
    .join(' ')
    .toLowerCase();
}

/**
 * Controleert of een recept (of een van zijn varianten) overeenkomt met een zoekopdracht.
 * Geeft bij een specifieke match in een niet-basis variant ook die variant terug voor directe deep-link!
 */
export function matchRecipeSearchWithVariant(
  recipe: Recipe,
  query: string,
  linkedNames: string[]
): { matched: boolean; matchedVariant: ResolvedRecipeVariant | null } {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return { matched: true, matchedVariant: null };
  }

  const tokens = normalized.split(/\s+/).filter(Boolean);
  const variants = getRecipeVariants(recipe);

  // Check eerst of de basisversie al matcht
  const basisText = variantSearchableText(recipe, variants[0], linkedNames);
  if (tokens.every((token) => basisText.includes(token))) {
    return { matched: true, matchedVariant: null };
  }

  // Check daarna elke specifieke variant apart
  for (const variant of variants.slice(1)) {
    const vText = variantSearchableText(recipe, variant, linkedNames);
    if (tokens.every((token) => vText.includes(token))) {
      return { matched: true, matchedVariant: variant };
    }
  }

  // Fallback: gecombineerde tekst over alle varianten (bijv. "sloppy cheddar")
  const combined = variants
    .map((v) => variantSearchableText(recipe, v, linkedNames))
    .join(' ');
  if (tokens.every((token) => combined.includes(token))) {
    return { matched: true, matchedVariant: null };
  }

  return { matched: false, matchedVariant: null };
}
