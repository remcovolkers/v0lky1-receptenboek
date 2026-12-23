import {
  EffortLevel,
  GroceryGroup,
  GroceryItem,
  LEGACY_CATEGORY_MAP,
  MAX_CUISINES_PER_RECIPE,
  PreparationStep,
  RECIPE_CATEGORIES,
  RECIPE_CUISINES,
  Recipe,
  RecipeCategory,
  RecipeCuisine,
  SUPERMARKET_SECTIONS,
  SupermarketSection,
} from '../types/recipe';
import { makeGroceryBucketKey } from './compose';
import {
  RecipeBodyFields,
  validateFullRecipe,
  validateRecipeBody,
} from './recipeValidation';
import {
  formatAmount,
  formatUnitForAmount,
  roundCulinaryAmount,
} from './scaling';
import { BASIS_VARIANT_ID } from './variants';

export const RECIPE_OVERRIDES_STORAGE_KEY = 'receptenboek:v1:recipe-overrides';
export const MAX_COOKING_NOTES_PER_RECIPE = 5;
export const MAX_COOKING_NOTE_LENGTH = 220;

export type RecipeBodyOverride = Partial<RecipeBodyFields>;

export interface RecipeCookingNote {
  id: string;
  text: string;
  createdAt: string;
}

export interface RecipeOverrideEntry {
  recipeId: string;
  categorie?: RecipeCategory;
  /** Optionele wereldkeuken-override: array (1–2 keukens) of null om expliciet te wissen. */
  keukens?: RecipeCuisine[] | null;
  base?: RecipeBodyOverride;
  variants?: Record<string, RecipeBodyOverride>;
  notes?: RecipeCookingNote[];
  /** Signature van het recept zoals gepubliceerd naar GitHub main (verbergt "Niet het origineel" tijdens Pages rebuild). */
  publishedSignature?: string;
  publishedAt?: string;
  updatedAt: string;
}

export interface RecipeOverridesState {
  version: 1;
  byRecipeId: Record<string, RecipeOverrideEntry>;
  /** Tombstones voor "Herstel origineel" zodat Gist-sync een verwijderde override niet terughaalt. */
  deletedRecipeIds?: Record<string, string>;
  updatedAt?: string;
}

export type RecipePatchOperation =
  | {
      type: 'update_ingredient';
      matchName: string;
      afdeling?: SupermarketSection;
      amount?: number | null;
      unit?: string | null;
      name?: string;
      note?: string | null;
      scalable?: boolean;
      inVoorraad?: boolean;
    }
  | {
      type: 'add_ingredient';
      afdeling: SupermarketSection;
      amount: number | null;
      unit: string | null;
      name: string;
      note?: string | null;
      scalable: boolean;
      inVoorraad?: boolean;
    }
  | {
      type: 'remove_ingredient';
      matchName: string;
    }
  | {
      type: 'update_mise';
      /** 1-gebaseerde positie in miseEnPlace (1 = eerste punt). */
      itemNumber: number;
      text: string;
    }
  | {
      type: 'add_mise';
      text: string;
    }
  | {
      type: 'remove_mise';
      itemNumber: number;
    }
  | {
      type: 'update_step';
      stap: number;
      titel?: string;
      tekst: string;
      minutenVoorServeren?: number;
    }
  | {
      type: 'add_step';
      titel: string;
      tekst: string;
      afterStap?: number;
      minutenVoorServeren?: number;
    }
  | {
      type: 'remove_step';
      stap: number;
    }
  | {
      type: 'add_utensil';
      text: string;
    }
  | {
      type: 'remove_utensil';
      matchText: string;
    }
  | {
      type: 'update_meta';
      bereidingstijd?: string;
      effort?: EffortLevel;
      extraKostenSchatting?: number;
      categorie?: RecipeCategory;
      keukens?: RecipeCuisine[] | null;
    }
  | {
      type: 'add_note';
      text: string;
    };

export interface RecipeProposal {
  targetRecipeId: string;
  targetVariantId: string | null;
  summary: string;
  operations: RecipePatchOperation[];
}

export interface RecipeDiffItem {
  kind: 'ingredient' | 'mise' | 'step' | 'utensil' | 'meta' | 'note';
  action: 'added' | 'changed' | 'removed';
  label: string;
  before: string | null;
  after: string | null;
  scaledHint?: string | null;
}

export interface PreviewProposalResult {
  ok: boolean;
  updatedRecipe: Recipe;
  targetVariantId: string | null;
  diffItems: RecipeDiffItem[];
  newNotes: string[];
  errors: string[];
  warnings: string[];
  hasBodyChanges: boolean;
  bodyOverride: RecipeBodyOverride;
  categorieOverride?: RecipeCategory;
  keukensOverride?: RecipeCuisine[] | null;
}

export interface ActiveRecipeInlineDiff {
  /** True wanneer het recept onbevestigde wijzigingen heeft t.o.v. het basisrecept in Git. */
  hasUnpublishedBodyChanges: boolean;
  /** True wanneer een wijziging al naar GitHub is gecommit en wacht tot de nieuwe Pages-build live staat. */
  isPublishedPendingBuild: boolean;
  changedStepsByNumber: Map<
    number,
    { status: 'changed' | 'added'; originalStep: PreparationStep | null }
  >;
  removedSteps: PreparationStep[];
  changedMiseByIndex: Map<
    number,
    { status: 'changed' | 'added'; originalText: string | null }
  >;
  removedMise: string[];
  changedGroceriesByKey: Map<
    string,
    { status: 'changed' | 'added'; originalLine: string | null }
  >;
  removedGroceries: Array<{ afdeling: SupermarketSection; line: string }>;
  changedMeta: {
    bereidingstijd?: { before: string; after: string };
    effort?: { before: EffortLevel; after: EffortLevel };
    categorie?: { before: RecipeCategory; after: RecipeCategory };
    keukens?: { before: RecipeCuisine[]; after: RecipeCuisine[] };
  };
  summaryItems: RecipeDiffItem[];
}

const LEGACY_FALLBACK_TS = '1970-01-01T00:00:00.000Z';

export function getDefaultRecipeOverridesState(): RecipeOverridesState {
  return {
    version: 1,
    byRecipeId: {},
  };
}

function normalizeMatchText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function cloneBody(body: RecipeBodyFields): RecipeBodyFields {
  return {
    effort: body.effort,
    bereidingstijd: body.bereidingstijd,
    extraKostenSchatting: body.extraKostenSchatting,
    boodschappen: body.boodschappen.map((g) => ({
      afdeling: g.afdeling,
      items: g.items.map((item) => ({ ...item })),
    })),
    keukengerei: [...body.keukengerei],
    miseEnPlace: [...body.miseEnPlace],
    bereidingswijze: body.bereidingswijze.map((s) => ({ ...s })),
  };
}

function extractBodyFields(source: RecipeBodyFields): RecipeBodyFields {
  return {
    effort: source.effort,
    bereidingstijd: source.bereidingstijd,
    extraKostenSchatting: source.extraKostenSchatting,
    boodschappen: source.boodschappen,
    keukengerei: source.keukengerei,
    miseEnPlace: source.miseEnPlace,
    bereidingswijze: source.bereidingswijze,
  };
}

function mergeBodyOverride(
  original: RecipeBodyFields,
  override?: RecipeBodyOverride
): RecipeBodyFields {
  if (!override) return cloneBody(original);
  const resolvedSteps: PreparationStep[] = override.bereidingswijze
    ? override.bereidingswijze.map((step, idx) => {
        if (typeof step.minutenVoorServeren === 'number') {
          return { ...step };
        }
        const fallbackMin = original.bereidingswijze[idx]?.minutenVoorServeren;
        return fallbackMin !== undefined
          ? { ...step, minutenVoorServeren: fallbackMin }
          : { ...step };
      })
    : original.bereidingswijze;
  return cloneBody({
    effort: override.effort ?? original.effort,
    bereidingstijd: override.bereidingstijd ?? original.bereidingstijd,
    extraKostenSchatting:
      override.extraKostenSchatting ?? original.extraKostenSchatting,
    boodschappen: override.boodschappen ?? original.boodschappen,
    keukengerei: override.keukengerei ?? original.keukengerei,
    miseEnPlace: override.miseEnPlace ?? original.miseEnPlace,
    bereidingswijze: resolvedSteps,
  });
}

function stableStringHash(input: string): string {
  // 2x 32-bit FNV-1a gecombineerd voor korte, stabiele 16-hex fingerprint
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0)
    .toString(16)
    .padStart(8, '0')}`;
}

export function serializeCanonicalRecipeJson(recipe: Recipe): string {
  const cleanKeukens = normalizeKeukens(recipe.keukens);
  const ordered: Record<string, unknown> = {
    id: recipe.id,
    titel: recipe.titel,
    categorie: recipe.categorie,
  };
  if (cleanKeukens.length > 0) {
    ordered.keukens = cleanKeukens;
  }
  ordered.effort = recipe.effort;
  if (recipe.rol !== undefined) ordered.rol = recipe.rol;
  if (recipe.bereidingsMoment !== undefined) {
    ordered.bereidingsMoment = recipe.bereidingsMoment;
  }
  if (recipe.aanbevolenErbij !== undefined) {
    ordered.aanbevolenErbij = recipe.aanbevolenErbij;
  }
  ordered.basisPersonen = recipe.basisPersonen;
  ordered.bereidingstijd = recipe.bereidingstijd;
  ordered.extraKostenSchatting = recipe.extraKostenSchatting;
  ordered.boodschappen = recipe.boodschappen;
  ordered.keukengerei = recipe.keukengerei;
  ordered.miseEnPlace = recipe.miseEnPlace;
  ordered.bereidingswijze = recipe.bereidingswijze;
  if (recipe.varianten !== undefined) {
    ordered.varianten = recipe.varianten;
  }
  return `${JSON.stringify(ordered, null, 2)}\n`;
}

export function computeRecipeSignature(recipe: Recipe): string {
  return stableStringHash(serializeCanonicalRecipeJson(recipe));
}

export function formatRawGroceryLine(
  item: Pick<GroceryItem, 'amount' | 'unit' | 'name' | 'note' | 'scalable'>,
  personen = 1,
  basisPersonen = 1
): string {
  let qtyPart = '';
  if (item.scalable && item.amount !== null && basisPersonen > 0) {
    const scaled = (item.amount * personen) / basisPersonen;
    const rounded = roundCulinaryAmount(scaled, item.unit);
    const numStr = formatAmount(rounded);
    const unitStr = formatUnitForAmount(item.unit, rounded);
    qtyPart = unitStr ? `${numStr} ${unitStr}` : numStr;
  }
  const base = qtyPart ? `${qtyPart} ${item.name}` : item.name;
  return item.note ? `${base} (${item.note})` : base;
}

function bodiesEqual(a: RecipeBodyFields, b: RecipeBodyFields): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function computeBodyOverrideDiff(
  original: RecipeBodyFields,
  updated: RecipeBodyFields
): RecipeBodyOverride {
  const out: RecipeBodyOverride = {};
  if (updated.effort !== original.effort) out.effort = updated.effort;
  if (updated.bereidingstijd !== original.bereidingstijd) {
    out.bereidingstijd = updated.bereidingstijd;
  }
  if (updated.extraKostenSchatting !== original.extraKostenSchatting) {
    out.extraKostenSchatting = updated.extraKostenSchatting;
  }
  if (JSON.stringify(updated.boodschappen) !== JSON.stringify(original.boodschappen)) {
    out.boodschappen = updated.boodschappen;
  }
  if (JSON.stringify(updated.keukengerei) !== JSON.stringify(original.keukengerei)) {
    out.keukengerei = updated.keukengerei;
  }
  if (JSON.stringify(updated.miseEnPlace) !== JSON.stringify(original.miseEnPlace)) {
    out.miseEnPlace = updated.miseEnPlace;
  }
  if (
    JSON.stringify(updated.bereidingswijze) !== JSON.stringify(original.bereidingswijze)
  ) {
    out.bereidingswijze = updated.bereidingswijze;
  }
  return out;
}

const VALID_CATEGORY_SET = new Set<string>(RECIPE_CATEGORIES);
const VALID_CUISINE_SET = new Set<string>(RECIPE_CUISINES);

export function normalizeKeukens(
  input: readonly string[] | null | undefined
): RecipeCuisine[] {
  if (!Array.isArray(input) || input.length === 0) return [];
  const result: RecipeCuisine[] = [];
  for (const item of input) {
    if (
      typeof item === 'string' &&
      VALID_CUISINE_SET.has(item) &&
      !result.includes(item as RecipeCuisine)
    ) {
      result.push(item as RecipeCuisine);
      if (result.length >= MAX_CUISINES_PER_RECIPE) break;
    }
  }
  return result;
}

export function keukensEqual(
  a: readonly RecipeCuisine[] | null | undefined,
  b: readonly RecipeCuisine[] | null | undefined
): boolean {
  const normA = normalizeKeukens(a);
  const normB = normalizeKeukens(b);
  if (normA.length !== normB.length) return false;
  const sortedA = [...normA].sort();
  const sortedB = [...normB].sort();
  return sortedA.every((val, idx) => val === sortedB[idx]);
}

export function applyRecipeOverride(
  baseRecipe: Recipe,
  entry?: RecipeOverrideEntry
): Recipe {
  if (!entry) return baseRecipe;
  const hasCategorie = Boolean(entry.categorie && VALID_CATEGORY_SET.has(entry.categorie));
  const hasKeukensOverride = entry.keukens !== undefined;
  const hasBase = entry.base && Object.keys(entry.base).length > 0;
  const hasVariants =
    entry.variants && Object.keys(entry.variants).length > 0 && Boolean(baseRecipe.varianten);
  if (!hasCategorie && !hasKeukensOverride && !hasBase && !hasVariants) return baseRecipe;

  const mergedBase = mergeBodyOverride(baseRecipe, entry.base);
  const nextRecipe: Recipe = {
    ...baseRecipe,
    ...mergedBase,
    ...(hasCategorie ? { categorie: entry.categorie! } : {}),
  };

  if (hasKeukensOverride) {
    const cleanKeukens = normalizeKeukens(entry.keukens);
    if (cleanKeukens.length > 0) {
      nextRecipe.keukens = cleanKeukens;
    } else {
      delete nextRecipe.keukens;
    }
  }

  if (baseRecipe.varianten && entry.variants) {
    nextRecipe.varianten = {
      ...baseRecipe.varianten,
      opties: baseRecipe.varianten.opties.map((opt) => {
        const varOverride = entry.variants?.[opt.id];
        if (!varOverride || Object.keys(varOverride).length === 0) return opt;
        const mergedOpt = mergeBodyOverride(opt, varOverride);
        return {
          ...opt,
          ...mergedOpt,
        };
      }),
    };
  }

  return nextRecipe;
}

export function applyAllRecipeOverrides(
  baseRecipes: Recipe[],
  state: RecipeOverridesState
): Recipe[] {
  if (Object.keys(state.byRecipeId).length === 0) return baseRecipes;
  return baseRecipes.map((recipe) =>
    applyRecipeOverride(recipe, state.byRecipeId[recipe.id])
  );
}

export function hasEffectiveBodyOverride(
  baseRecipe: Recipe,
  entry?: RecipeOverrideEntry
): boolean {
  if (!entry) return false;
  const effective = applyRecipeOverride(baseRecipe, entry);
  return computeRecipeSignature(baseRecipe) !== computeRecipeSignature(effective);
}

export function isEntryPublishedPendingBuild(
  baseRecipe: Recipe,
  entry?: RecipeOverrideEntry
): boolean {
  if (!entry?.publishedSignature) return false;
  const effective = applyRecipeOverride(baseRecipe, entry);
  const effectiveSig = computeRecipeSignature(effective);
  const baseSig = computeRecipeSignature(baseRecipe);
  return effectiveSig === entry.publishedSignature && baseSig !== effectiveSig;
}

function sortGroceryGroups(groups: GroceryGroup[]): GroceryGroup[] {
  const order = new Map<string, number>(
    SUPERMARKET_SECTIONS.map((s, idx) => [s, idx])
  );
  return groups
    .filter((g) => g.items.length > 0)
    .sort((a, b) => (order.get(a.afdeling) ?? 999) - (order.get(b.afdeling) ?? 999));
}

function findIngredientLocation(
  groups: GroceryGroup[],
  matchName: string
): { groupIndex: number; itemIndex: number } | null {
  const needle = normalizeMatchText(matchName);
  if (!needle) return null;

  // 1. Exacte match eerst
  for (let g = 0; g < groups.length; g++) {
    for (let i = 0; i < groups[g].items.length; i++) {
      if (normalizeMatchText(groups[g].items[i].name) === needle) {
        return { groupIndex: g, itemIndex: i };
      }
    }
  }
  // 2. Substring match als fallback
  for (let g = 0; g < groups.length; g++) {
    for (let i = 0; i < groups[g].items.length; i++) {
      const candidate = normalizeMatchText(groups[g].items[i].name);
      if (candidate.includes(needle) || needle.includes(candidate)) {
        return { groupIndex: g, itemIndex: i };
      }
    }
  }
  return null;
}

function renumberSteps(steps: PreparationStep[]): PreparationStep[] {
  return steps.map((step, idx) => ({
    stap: idx + 1,
    titel: step.titel.trim(),
    tekst: step.tekst.trim(),
    ...(typeof step.minutenVoorServeren === 'number'
      ? { minutenVoorServeren: step.minutenVoorServeren }
      : {}),
  })) as PreparationStep[];
}

export function previewRecipeProposal(
  currentEffectiveRecipe: Recipe,
  baseOriginalRecipe: Recipe,
  proposal: RecipeProposal,
  activePersonen: number
): PreviewProposalResult {
  const errors: string[] = [];
  const diffItems: RecipeDiffItem[] = [];
  const newNotes: string[] = [];
  let workingCategorie: RecipeCategory = currentEffectiveRecipe.categorie;
  let workingKeukens: RecipeCuisine[] = normalizeKeukens(currentEffectiveRecipe.keukens);

  const normalizedVariantId =
    proposal.targetVariantId && proposal.targetVariantId !== BASIS_VARIANT_ID
      ? proposal.targetVariantId
      : null;

  let currentBodySource: RecipeBodyFields | null = null;
  let originalBodySource: RecipeBodyFields | null = null;

  if (normalizedVariantId) {
    const currentOpt = currentEffectiveRecipe.varianten?.opties.find(
      (o) => o.id === normalizedVariantId
    );
    const originalOpt = baseOriginalRecipe.varianten?.opties.find(
      (o) => o.id === normalizedVariantId
    );
    if (!currentOpt || !originalOpt) {
      return {
        ok: false,
        updatedRecipe: currentEffectiveRecipe,
        targetVariantId: normalizedVariantId,
        diffItems: [],
        newNotes: [],
        errors: [`Variant "${normalizedVariantId}" bestaat niet in dit recept.`],
        warnings: [],
        hasBodyChanges: false,
        bodyOverride: {},
      };
    }
    currentBodySource = extractBodyFields(currentOpt);
    originalBodySource = extractBodyFields(originalOpt);
  } else {
    currentBodySource = extractBodyFields(currentEffectiveRecipe);
    originalBodySource = extractBodyFields(baseOriginalRecipe);
  }

  const working = cloneBody(currentBodySource);
  const basisPersonen = currentEffectiveRecipe.basisPersonen;
  const isScaledView = activePersonen !== basisPersonen;

  for (const op of proposal.operations) {
    switch (op.type) {
      case 'update_ingredient': {
        const loc = findIngredientLocation(working.boodschappen, op.matchName);
        if (!loc) {
          errors.push(
            `Ingrediënt "${op.matchName}" niet gevonden om aan te passen.`
          );
          break;
        }
        const sourceGroup = working.boodschappen[loc.groupIndex];
        const prevItem = sourceGroup.items[loc.itemIndex];
        const nextScalable = op.scalable ?? prevItem.scalable;
        const nextItem: GroceryItem = {
          name: op.name !== undefined ? op.name.trim() : prevItem.name,
          amount: nextScalable
            ? op.amount !== undefined
              ? op.amount
              : prevItem.amount
            : null,
          unit: nextScalable
            ? op.unit !== undefined
              ? op.unit
              : prevItem.unit
            : null,
          note:
            op.note !== undefined
              ? op.note && op.note.trim().length > 0
                ? op.note.trim()
                : null
              : prevItem.note,
          scalable: nextScalable,
          inVoorraad: op.inVoorraad ?? prevItem.inVoorraad,
        };
        const targetSection = op.afdeling ?? sourceGroup.afdeling;
        if (targetSection === sourceGroup.afdeling) {
          sourceGroup.items[loc.itemIndex] = nextItem;
        } else {
          sourceGroup.items.splice(loc.itemIndex, 1);
          const dest = working.boodschappen.find((g) => g.afdeling === targetSection);
          if (dest) {
            dest.items.push(nextItem);
          } else {
            working.boodschappen.push({
              afdeling: targetSection,
              items: [nextItem],
            });
          }
          working.boodschappen = sortGroceryGroups(working.boodschappen);
        }

        const beforeLine = formatRawGroceryLine(prevItem, basisPersonen, basisPersonen);
        const afterLine = formatRawGroceryLine(nextItem, basisPersonen, basisPersonen);
        const scaledHint =
          isScaledView && nextItem.scalable
            ? `Voor jouw ${activePersonen} pers.: ${formatRawGroceryLine(
                nextItem,
                activePersonen,
                basisPersonen
              )}`
            : null;
        diffItems.push({
          kind: 'ingredient',
          action: 'changed',
          label: `Ingrediënt (${targetSection})`,
          before: beforeLine,
          after: afterLine,
          scaledHint,
        });
        break;
      }

      case 'add_ingredient': {
        const nextItem: GroceryItem = {
          name: op.name.trim(),
          amount: op.scalable ? op.amount : null,
          unit: op.scalable ? op.unit : null,
          note: op.note && op.note.trim().length > 0 ? op.note.trim() : null,
          scalable: op.scalable,
          inVoorraad: op.inVoorraad ?? false,
        };
        const dest = working.boodschappen.find((g) => g.afdeling === op.afdeling);
        if (dest) {
          dest.items.push(nextItem);
        } else {
          working.boodschappen.push({
            afdeling: op.afdeling,
            items: [nextItem],
          });
          working.boodschappen = sortGroceryGroups(working.boodschappen);
        }
        const afterLine = formatRawGroceryLine(nextItem, basisPersonen, basisPersonen);
        const scaledHint =
          isScaledView && nextItem.scalable
            ? `Voor jouw ${activePersonen} pers.: ${formatRawGroceryLine(
                nextItem,
                activePersonen,
                basisPersonen
              )}`
            : null;
        diffItems.push({
          kind: 'ingredient',
          action: 'added',
          label: `Nieuw ingrediënt (${op.afdeling})`,
          before: null,
          after: afterLine,
          scaledHint,
        });
        break;
      }

      case 'remove_ingredient': {
        const loc = findIngredientLocation(working.boodschappen, op.matchName);
        if (!loc) {
          errors.push(`Ingrediënt "${op.matchName}" niet gevonden om te verwijderen.`);
          break;
        }
        const removed = working.boodschappen[loc.groupIndex].items.splice(
          loc.itemIndex,
          1
        )[0];
        working.boodschappen = sortGroceryGroups(working.boodschappen);
        diffItems.push({
          kind: 'ingredient',
          action: 'removed',
          label: 'Ingrediënt verwijderd',
          before: formatRawGroceryLine(removed, basisPersonen, basisPersonen),
          after: null,
        });
        break;
      }

      case 'update_mise': {
        const idx = op.itemNumber - 1;
        if (idx < 0 || idx >= working.miseEnPlace.length) {
          errors.push(`Mise-en-place punt ${op.itemNumber} bestaat niet.`);
          break;
        }
        const before = working.miseEnPlace[idx];
        const after = op.text.trim();
        working.miseEnPlace[idx] = after;
        diffItems.push({
          kind: 'mise',
          action: 'changed',
          label: `Mise-en-place punt ${op.itemNumber}`,
          before,
          after,
        });
        break;
      }

      case 'add_mise': {
        const after = op.text.trim();
        working.miseEnPlace.push(after);
        diffItems.push({
          kind: 'mise',
          action: 'added',
          label: `Nieuw mise-en-place punt`,
          before: null,
          after,
        });
        break;
      }

      case 'remove_mise': {
        const idx = op.itemNumber - 1;
        if (idx < 0 || idx >= working.miseEnPlace.length) {
          errors.push(`Mise-en-place punt ${op.itemNumber} bestaat niet.`);
          break;
        }
        const removed = working.miseEnPlace.splice(idx, 1)[0];
        diffItems.push({
          kind: 'mise',
          action: 'removed',
          label: `Mise-en-place punt ${op.itemNumber} verwijderd`,
          before: removed,
          after: null,
        });
        break;
      }

      case 'update_step': {
        const idx = working.bereidingswijze.findIndex((s) => s.stap === op.stap);
        if (idx < 0) {
          errors.push(`Bereidingsstap ${op.stap} bestaat niet.`);
          break;
        }
        const prev = working.bereidingswijze[idx];
        const nextTitle =
          op.titel && op.titel.trim().length > 0 ? op.titel.trim() : prev.titel;
        const nextText = op.tekst.trim();
        const nextMin =
          typeof op.minutenVoorServeren === 'number'
            ? op.minutenVoorServeren
            : prev.minutenVoorServeren;
        working.bereidingswijze[idx] = {
          stap: prev.stap,
          titel: nextTitle,
          tekst: nextText,
          ...(typeof nextMin === 'number' ? { minutenVoorServeren: nextMin } : {}),
        } as PreparationStep;
        const timingChanged =
          typeof nextMin === 'number' &&
          typeof prev.minutenVoorServeren === 'number' &&
          nextMin !== prev.minutenVoorServeren;
        const formatStepDiffText = (
          titel: string,
          tekst: string,
          mins: number | undefined
        ) => {
          const base = prev.titel !== nextTitle ? `${titel} — ${tekst}` : tekst;
          if (!timingChanged || typeof mins !== 'number') return base;
          return `[${mins === 0 ? 'Klaar' : `-${mins} min`}] ${base}`;
        };
        diffItems.push({
          kind: 'step',
          action: 'changed',
          label: `Stap ${prev.stap}: ${nextTitle}`,
          before: formatStepDiffText(prev.titel, prev.tekst, prev.minutenVoorServeren),
          after: formatStepDiffText(nextTitle, nextText, nextMin),
        });
        break;
      }

      case 'add_step': {
        const insertIndex =
          typeof op.afterStap === 'number' &&
          op.afterStap >= 0 &&
          op.afterStap <= working.bereidingswijze.length
            ? op.afterStap
            : working.bereidingswijze.length;
        const neighborNext = working.bereidingswijze[insertIndex]?.minutenVoorServeren;
        const neighborPrev = working.bereidingswijze[insertIndex - 1]?.minutenVoorServeren;
        const resolvedMin =
          typeof op.minutenVoorServeren === 'number'
            ? op.minutenVoorServeren
            : typeof neighborNext === 'number'
            ? neighborNext
            : typeof neighborPrev === 'number'
            ? neighborPrev
            : 0;
        const newStep: PreparationStep = {
          stap: insertIndex + 1,
          titel: op.titel.trim(),
          tekst: op.tekst.trim(),
          minutenVoorServeren: resolvedMin,
        };
        working.bereidingswijze.splice(insertIndex, 0, newStep);
        working.bereidingswijze = renumberSteps(working.bereidingswijze);
        diffItems.push({
          kind: 'step',
          action: 'added',
          label: `Nieuwe stap ${insertIndex + 1}: ${newStep.titel}`,
          before: null,
          after: newStep.tekst,
        });
        break;
      }

      case 'remove_step': {
        const idx = working.bereidingswijze.findIndex((s) => s.stap === op.stap);
        if (idx < 0) {
          errors.push(`Bereidingsstap ${op.stap} bestaat niet.`);
          break;
        }
        const removed = working.bereidingswijze.splice(idx, 1)[0];
        working.bereidingswijze = renumberSteps(working.bereidingswijze);
        diffItems.push({
          kind: 'step',
          action: 'removed',
          label: `Stap ${removed.stap}: ${removed.titel} verwijderd`,
          before: removed.tekst,
          after: null,
        });
        break;
      }

      case 'add_utensil': {
        const clean = op.text.trim();
        if (
          clean.length > 0 &&
          !working.keukengerei.some(
            (t) => normalizeMatchText(t) === normalizeMatchText(clean)
          )
        ) {
          working.keukengerei.push(clean);
          diffItems.push({
            kind: 'utensil',
            action: 'added',
            label: 'Keukengerei toegevoegd',
            before: null,
            after: clean,
          });
        }
        break;
      }

      case 'remove_utensil': {
        const needle = normalizeMatchText(op.matchText);
        const idx = working.keukengerei.findIndex(
          (t) =>
            normalizeMatchText(t) === needle || normalizeMatchText(t).includes(needle)
        );
        if (idx < 0) {
          errors.push(`Keukengerei "${op.matchText}" niet gevonden.`);
          break;
        }
        const removed = working.keukengerei.splice(idx, 1)[0];
        diffItems.push({
          kind: 'utensil',
          action: 'removed',
          label: 'Keukengerei verwijderd',
          before: removed,
          after: null,
        });
        break;
      }

      case 'update_meta': {
        if (op.bereidingstijd && op.bereidingstijd.trim() !== working.bereidingstijd) {
          const before = working.bereidingstijd;
          const after = op.bereidingstijd.trim();
          working.bereidingstijd = after;
          diffItems.push({
            kind: 'meta',
            action: 'changed',
            label: 'Bereidingstijd',
            before,
            after,
          });
        }
        if (op.effort && op.effort !== working.effort) {
          const before = working.effort;
          const after = op.effort;
          working.effort = after;
          diffItems.push({
            kind: 'meta',
            action: 'changed',
            label: 'Effort level',
            before,
            after,
          });
        }
        if (
          typeof op.extraKostenSchatting === 'number' &&
          Number.isFinite(op.extraKostenSchatting) &&
          op.extraKostenSchatting >= 0 &&
          op.extraKostenSchatting !== working.extraKostenSchatting
        ) {
          const before = `€ ${working.extraKostenSchatting.toFixed(2).replace('.', ',')}`;
          const after = `€ ${op.extraKostenSchatting.toFixed(2).replace('.', ',')}`;
          working.extraKostenSchatting = Math.round(op.extraKostenSchatting * 100) / 100;
          diffItems.push({
            kind: 'meta',
            action: 'changed',
            label: 'Extra kosten schatting',
            before,
            after,
          });
        }
        if (
          op.categorie &&
          VALID_CATEGORY_SET.has(op.categorie) &&
          op.categorie !== workingCategorie
        ) {
          const before = workingCategorie;
          const after = op.categorie;
          workingCategorie = after;
          diffItems.push({
            kind: 'meta',
            action: 'changed',
            label: 'Categorie',
            before,
            after,
          });
        }
        if (op.keukens !== undefined) {
          const after = op.keukens === null ? [] : normalizeKeukens(op.keukens);
          if (!keukensEqual(workingKeukens, after)) {
            const beforeLabel =
              workingKeukens.length > 0 ? workingKeukens.join(', ') : 'Geen';
            const afterLabel = after.length > 0 ? after.join(', ') : 'Geen';
            workingKeukens = after;
            diffItems.push({
              kind: 'meta',
              action: 'changed',
              label: 'Wereldkeuken',
              before: beforeLabel,
              after: afterLabel,
            });
          }
        }
        break;
      }

      case 'add_note': {
        const clean = op.text.trim().slice(0, MAX_COOKING_NOTE_LENGTH);
        if (clean.length > 0) {
          newNotes.push(clean);
          diffItems.push({
            kind: 'note',
            action: 'added',
            label: 'Persoonlijke kooknotitie',
            before: null,
            after: clean,
          });
        }
        break;
      }
    }
  }

  const hasCategorieChange = workingCategorie !== currentEffectiveRecipe.categorie;
  const hasKeukensChange = !keukensEqual(
    workingKeukens,
    normalizeKeukens(currentEffectiveRecipe.keukens)
  );
  const hasBodyChanges =
    hasCategorieChange || hasKeukensChange || !bodiesEqual(currentBodySource, working);
  const allowLegacyTiming = currentBodySource.bereidingswijze.some(
    (s) => typeof s.minutenVoorServeren !== 'number'
  );
  const bodyValidation = validateRecipeBody(working, {
    originalBody: originalBodySource,
    allowLegacyMissingTiming: allowLegacyTiming,
  });

  const updatedRecipe: Recipe = normalizedVariantId
    ? {
        ...currentEffectiveRecipe,
        categorie: workingCategorie,
        varianten: currentEffectiveRecipe.varianten
          ? {
              ...currentEffectiveRecipe.varianten,
              opties: currentEffectiveRecipe.varianten.opties.map((opt) =>
                opt.id === normalizedVariantId ? { ...opt, ...working } : opt
              ),
            }
          : undefined,
      }
    : {
        ...currentEffectiveRecipe,
        ...working,
        categorie: workingCategorie,
      };

  if (workingKeukens.length > 0) {
    updatedRecipe.keukens = workingKeukens;
  } else {
    delete updatedRecipe.keukens;
  }

  const fullValidation = validateFullRecipe(updatedRecipe, {
    allowLegacyMissingTiming: allowLegacyTiming,
  });
  const allErrors = [...errors, ...bodyValidation.errors, ...fullValidation.errors].filter(
    (msg, idx, arr) => arr.indexOf(msg) === idx
  );

  if (diffItems.length === 0 && allErrors.length === 0) {
    allErrors.push('Dit voorstel bevat geen concrete wijzigingen.');
  }

  const bodyOverride = computeBodyOverrideDiff(originalBodySource, working);
  const categorieOverride =
    workingCategorie !== baseOriginalRecipe.categorie ? workingCategorie : undefined;
  const baseKeukens = normalizeKeukens(baseOriginalRecipe.keukens);
  const keukensOverride: RecipeCuisine[] | null | undefined = keukensEqual(
    workingKeukens,
    baseKeukens
  )
    ? undefined
    : workingKeukens.length > 0
    ? workingKeukens
    : null;

  return {
    ok: allErrors.length === 0,
    updatedRecipe,
    targetVariantId: normalizedVariantId,
    diffItems,
    newNotes,
    errors: allErrors,
    warnings: bodyValidation.warnings,
    hasBodyChanges,
    bodyOverride,
    ...(categorieOverride ? { categorieOverride } : {}),
    ...(keukensOverride !== undefined ? { keukensOverride } : {}),
  };
}

/**
 * Vergelijkt het actieve (eventueel aangepaste) receptlichaam direct met het basisrecept uit Git
 * zodat de UI per stap, mise-en-place en ingrediënt exact "Niet het origineel" + "Toon origineel" kan tonen.
 */
export function computeActiveBodyInlineDiff(
  originalRecipe: Recipe,
  effectiveRecipe: Recipe,
  entry: RecipeOverrideEntry | undefined,
  activeVariantId: string | null,
  personen: number
): ActiveRecipeInlineDiff {
  const empty: ActiveRecipeInlineDiff = {
    hasUnpublishedBodyChanges: false,
    isPublishedPendingBuild: false,
    changedStepsByNumber: new Map(),
    removedSteps: [],
    changedMiseByIndex: new Map(),
    removedMise: [],
    changedGroceriesByKey: new Map(),
    removedGroceries: [],
    changedMeta: {},
    summaryItems: [],
  };

  if (!entry) return empty;

  const isPending = isEntryPublishedPendingBuild(originalRecipe, entry);
  if (isPending) {
    return {
      ...empty,
      isPublishedPendingBuild: true,
    };
  }

  const normVar =
    activeVariantId && activeVariantId !== BASIS_VARIANT_ID ? activeVariantId : null;

  const origBody: RecipeBodyFields | undefined = normVar
    ? originalRecipe.varianten?.opties.find((o) => o.id === normVar)
    : originalRecipe;
  const effBody: RecipeBodyFields | undefined = normVar
    ? effectiveRecipe.varianten?.opties.find((o) => o.id === normVar)
    : effectiveRecipe;

  const categoryChanged = originalRecipe.categorie !== effectiveRecipe.categorie;
  const origKeukens = normalizeKeukens(originalRecipe.keukens);
  const effKeukens = normalizeKeukens(effectiveRecipe.keukens);
  const keukensChanged = !keukensEqual(origKeukens, effKeukens);
  if (!origBody || !effBody) return empty;
  if (
    !categoryChanged &&
    !keukensChanged &&
    bodiesEqual(extractBodyFields(origBody), extractBodyFields(effBody))
  ) {
    // Mogelijk is een ANDERE variant aangepast:
    return {
      ...empty,
      hasUnpublishedBodyChanges: hasEffectiveBodyOverride(originalRecipe, entry),
    };
  }

  const changedStepsByNumber = new Map<
    number,
    { status: 'changed' | 'added'; originalStep: PreparationStep | null }
  >();
  const removedSteps: PreparationStep[] = [];
  const summaryItems: RecipeDiffItem[] = [];

  // Stappen vergelijken
  effBody.bereidingswijze.forEach((step, idx) => {
    const orig = origBody.bereidingswijze[idx];
    if (!orig) {
      changedStepsByNumber.set(step.stap, { status: 'added', originalStep: null });
      summaryItems.push({
        kind: 'step',
        action: 'added',
        label: `Stap ${step.stap}: ${step.titel}`,
        before: null,
        after: step.tekst,
      });
    } else if (
      orig.titel !== step.titel ||
      orig.tekst !== step.tekst ||
      orig.minutenVoorServeren !== step.minutenVoorServeren
    ) {
      changedStepsByNumber.set(step.stap, { status: 'changed', originalStep: orig });
      const origTiming =
        typeof orig.minutenVoorServeren === 'number' &&
        orig.minutenVoorServeren !== step.minutenVoorServeren
          ? `[${orig.minutenVoorServeren === 0 ? 'Klaar' : `-${orig.minutenVoorServeren} min`}] `
          : '';
      const stepTiming =
        typeof step.minutenVoorServeren === 'number' &&
        orig.minutenVoorServeren !== step.minutenVoorServeren
          ? `[${step.minutenVoorServeren === 0 ? 'Klaar' : `-${step.minutenVoorServeren} min`}] `
          : '';
      summaryItems.push({
        kind: 'step',
        action: 'changed',
        label: `Stap ${step.stap}: ${step.titel}`,
        before: `${origTiming}${orig.titel} — ${orig.tekst}`,
        after: `${stepTiming}${step.titel} — ${step.tekst}`,
      });
    }
  });
  if (origBody.bereidingswijze.length > effBody.bereidingswijze.length) {
    for (
      let i = effBody.bereidingswijze.length;
      i < origBody.bereidingswijze.length;
      i++
    ) {
      const removed = origBody.bereidingswijze[i];
      removedSteps.push(removed);
      summaryItems.push({
        kind: 'step',
        action: 'removed',
        label: `Stap ${removed.stap}: ${removed.titel}`,
        before: removed.tekst,
        after: null,
      });
    }
  }

  // Mise-en-place vergelijken
  const changedMiseByIndex = new Map<
    number,
    { status: 'changed' | 'added'; originalText: string | null }
  >();
  const removedMise: string[] = [];
  effBody.miseEnPlace.forEach((text, idx) => {
    const orig = origBody.miseEnPlace[idx];
    if (orig === undefined) {
      changedMiseByIndex.set(idx, { status: 'added', originalText: null });
      summaryItems.push({
        kind: 'mise',
        action: 'added',
        label: `Mise-en-place punt ${idx + 1}`,
        before: null,
        after: text,
      });
    } else if (orig !== text) {
      changedMiseByIndex.set(idx, { status: 'changed', originalText: orig });
      summaryItems.push({
        kind: 'mise',
        action: 'changed',
        label: `Mise-en-place punt ${idx + 1}`,
        before: orig,
        after: text,
      });
    }
  });
  if (origBody.miseEnPlace.length > effBody.miseEnPlace.length) {
    for (let i = effBody.miseEnPlace.length; i < origBody.miseEnPlace.length; i++) {
      removedMise.push(origBody.miseEnPlace[i]);
      summaryItems.push({
        kind: 'mise',
        action: 'removed',
        label: `Mise-en-place punt ${i + 1}`,
        before: origBody.miseEnPlace[i],
        after: null,
      });
    }
  }

  // Ingrediënten vergelijken
  const origByKey = new Map<string, { afdeling: SupermarketSection; item: GroceryItem }>();
  const origByNormName = new Map<
    string,
    { key: string; afdeling: SupermarketSection; item: GroceryItem }
  >();
  for (const g of origBody.boodschappen) {
    for (const item of g.items) {
      const key = makeGroceryBucketKey(g.afdeling, item);
      origByKey.set(key, { afdeling: g.afdeling, item });
      origByNormName.set(normalizeMatchText(item.name), {
        key,
        afdeling: g.afdeling,
        item,
      });
    }
  }

  const matchedOrigKeys = new Set<string>();
  const changedGroceriesByKey = new Map<
    string,
    { status: 'changed' | 'added'; originalLine: string | null }
  >();

  for (const g of effBody.boodschappen) {
    for (const item of g.items) {
      const key = makeGroceryBucketKey(g.afdeling, item);
      const exactOrig = origByKey.get(key);
      if (exactOrig) {
        matchedOrigKeys.add(key);
        const origLine = formatRawGroceryLine(
          exactOrig.item,
          personen,
          originalRecipe.basisPersonen
        );
        const effLine = formatRawGroceryLine(
          item,
          personen,
          effectiveRecipe.basisPersonen
        );
        if (
          exactOrig.item.amount !== item.amount ||
          exactOrig.item.unit !== item.unit ||
          exactOrig.item.note !== item.note ||
          exactOrig.item.name !== item.name ||
          exactOrig.item.scalable !== item.scalable
        ) {
          changedGroceriesByKey.set(key, {
            status: 'changed',
            originalLine: origLine,
          });
          summaryItems.push({
            kind: 'ingredient',
            action: 'changed',
            label: `Ingrediënt (${g.afdeling})`,
            before: origLine,
            after: effLine,
          });
        }
        continue;
      }

      const byName = origByNormName.get(normalizeMatchText(item.name));
      const effLine = formatRawGroceryLine(
        item,
        personen,
        effectiveRecipe.basisPersonen
      );
      if (byName) {
        matchedOrigKeys.add(byName.key);
        const origLine = formatRawGroceryLine(
          byName.item,
          personen,
          originalRecipe.basisPersonen
        );
        changedGroceriesByKey.set(key, {
          status: 'changed',
          originalLine: origLine,
        });
        summaryItems.push({
          kind: 'ingredient',
          action: 'changed',
          label: `Ingrediënt (${g.afdeling})`,
          before: origLine,
          after: effLine,
        });
      } else {
        changedGroceriesByKey.set(key, { status: 'added', originalLine: null });
        summaryItems.push({
          kind: 'ingredient',
          action: 'added',
          label: `Ingrediënt (${g.afdeling})`,
          before: null,
          after: effLine,
        });
      }
    }
  }

  const removedGroceries: Array<{ afdeling: SupermarketSection; line: string }> = [];
  for (const [key, entryOrig] of origByKey.entries()) {
    if (!matchedOrigKeys.has(key)) {
      const line = formatRawGroceryLine(
        entryOrig.item,
        personen,
        originalRecipe.basisPersonen
      );
      removedGroceries.push({ afdeling: entryOrig.afdeling, line });
      summaryItems.push({
        kind: 'ingredient',
        action: 'removed',
        label: `Ingrediënt (${entryOrig.afdeling})`,
        before: line,
        after: null,
      });
    }
  }

  const changedMeta: ActiveRecipeInlineDiff['changedMeta'] = {};
  if (originalRecipe.categorie !== effectiveRecipe.categorie) {
    changedMeta.categorie = {
      before: originalRecipe.categorie,
      after: effectiveRecipe.categorie,
    };
    summaryItems.push({
      kind: 'meta',
      action: 'changed',
      label: 'Categorie',
      before: originalRecipe.categorie,
      after: effectiveRecipe.categorie,
    });
  }
  if (keukensChanged) {
    changedMeta.keukens = {
      before: origKeukens,
      after: effKeukens,
    };
    summaryItems.push({
      kind: 'meta',
      action: 'changed',
      label: 'Wereldkeuken',
      before: origKeukens.length > 0 ? origKeukens.join(', ') : 'Geen',
      after: effKeukens.length > 0 ? effKeukens.join(', ') : 'Geen',
    });
  }
  if (origBody.bereidingstijd !== effBody.bereidingstijd) {
    changedMeta.bereidingstijd = {
      before: origBody.bereidingstijd,
      after: effBody.bereidingstijd,
    };
    summaryItems.push({
      kind: 'meta',
      action: 'changed',
      label: 'Bereidingstijd',
      before: origBody.bereidingstijd,
      after: effBody.bereidingstijd,
    });
  }
  if (origBody.effort !== effBody.effort) {
    changedMeta.effort = { before: origBody.effort, after: effBody.effort };
    summaryItems.push({
      kind: 'meta',
      action: 'changed',
      label: 'Effort level',
      before: origBody.effort,
      after: effBody.effort,
    });
  }
  if (origBody.extraKostenSchatting !== effBody.extraKostenSchatting) {
    summaryItems.push({
      kind: 'meta',
      action: 'changed',
      label: 'Extra kosten schatting',
      before: `€ ${origBody.extraKostenSchatting.toFixed(2).replace('.', ',')}`,
      after: `€ ${effBody.extraKostenSchatting.toFixed(2).replace('.', ',')}`,
    });
  }

  // Keukengerei vergelijken
  const origUtensilSet = new Set(origBody.keukengerei.map(normalizeMatchText));
  const effUtensilSet = new Set(effBody.keukengerei.map(normalizeMatchText));
  for (const tool of effBody.keukengerei) {
    if (!origUtensilSet.has(normalizeMatchText(tool))) {
      summaryItems.push({
        kind: 'utensil',
        action: 'added',
        label: 'Keukengerei toegevoegd',
        before: null,
        after: tool,
      });
    }
  }
  for (const tool of origBody.keukengerei) {
    if (!effUtensilSet.has(normalizeMatchText(tool))) {
      summaryItems.push({
        kind: 'utensil',
        action: 'removed',
        label: 'Keukengerei verwijderd',
        before: tool,
        after: null,
      });
    }
  }

  return {
    hasUnpublishedBodyChanges:
      summaryItems.length > 0 || hasEffectiveBodyOverride(originalRecipe, entry),
    isPublishedPendingBuild: false,
    changedStepsByNumber,
    removedSteps,
    changedMiseByIndex,
    removedMise,
    changedGroceriesByKey,
    removedGroceries,
    changedMeta,
    summaryItems,
  };
}

// --- Pure State-mutaties ---

export function applyValidatedProposalToOverridesState(
  prev: RecipeOverridesState,
  recipeId: string,
  preview: PreviewProposalResult,
  nowIso: string
): RecipeOverridesState {
  const existing = prev.byRecipeId[recipeId];
  const nextEntry: RecipeOverrideEntry = {
    recipeId,
    ...(existing?.categorie ? { categorie: existing.categorie } : {}),
    ...(existing?.keukens !== undefined ? { keukens: existing.keukens } : {}),
    ...(existing?.base ? { base: existing.base } : {}),
    ...(existing?.variants ? { variants: { ...existing.variants } } : {}),
    ...(existing?.notes ? { notes: [...existing.notes] } : {}),
    updatedAt: nowIso,
  };

  if (preview.hasBodyChanges) {
    if (preview.categorieOverride) {
      nextEntry.categorie = preview.categorieOverride;
    } else if (preview.diffItems.some((d) => d.kind === 'meta' && d.label === 'Categorie')) {
      delete nextEntry.categorie;
    }
    if (preview.keukensOverride !== undefined) {
      nextEntry.keukens = preview.keukensOverride;
    } else if (
      preview.diffItems.some((d) => d.kind === 'meta' && d.label === 'Wereldkeuken')
    ) {
      delete nextEntry.keukens;
    }
    // Nieuwe body-wijziging wist een eventuele oude publishedSignature zodat "Niet het origineel" weer netjes getoond wordt
    if (preview.targetVariantId) {
      const nextVariants = { ...(nextEntry.variants ?? {}) };
      if (Object.keys(preview.bodyOverride).length > 0) {
        nextVariants[preview.targetVariantId] = preview.bodyOverride;
      } else {
        delete nextVariants[preview.targetVariantId];
      }
      if (Object.keys(nextVariants).length > 0) {
        nextEntry.variants = nextVariants;
      } else {
        delete nextEntry.variants;
      }
    } else {
      if (Object.keys(preview.bodyOverride).length > 0) {
        nextEntry.base = preview.bodyOverride;
      } else {
        delete nextEntry.base;
      }
    }
  } else if (existing?.publishedSignature) {
    nextEntry.publishedSignature = existing.publishedSignature;
    nextEntry.publishedAt = existing.publishedAt;
  }

  if (preview.newNotes.length > 0) {
    const existingNotes = nextEntry.notes ?? [];
    const added: RecipeCookingNote[] = preview.newNotes.map((text, idx) => ({
      id: `note-${Date.now().toString(36)}-${idx}-${Math.random()
        .toString(36)
        .slice(2, 6)}`,
      text,
      createdAt: nowIso,
    }));
    nextEntry.notes = [...existingNotes, ...added].slice(-MAX_COOKING_NOTES_PER_RECIPE);
  }

  const nextDeleted = prev.deletedRecipeIds ? { ...prev.deletedRecipeIds } : undefined;
  if (nextDeleted && recipeId in nextDeleted) {
    delete nextDeleted[recipeId];
  }

  return {
    version: 1,
    byRecipeId: {
      ...prev.byRecipeId,
      [recipeId]: nextEntry,
    },
    ...(nextDeleted && Object.keys(nextDeleted).length > 0
      ? { deletedRecipeIds: nextDeleted }
      : {}),
    updatedAt: nowIso,
  };
}

export function setRecipeCategoryOverrideState(
  prev: RecipeOverridesState,
  baseRecipe: Recipe,
  nextCategory: RecipeCategory,
  nowIso: string,
  nextKeukens?: RecipeCuisine[]
): RecipeOverridesState {
  const existing = prev.byRecipeId[baseRecipe.id];
  const isBackToOriginalCategory = nextCategory === baseRecipe.categorie;

  let nextKeukensOverride: RecipeCuisine[] | null | undefined;
  if (nextKeukens !== undefined) {
    const cleanNext = normalizeKeukens(nextKeukens);
    const cleanBase = normalizeKeukens(baseRecipe.keukens);
    if (keukensEqual(cleanNext, cleanBase)) {
      nextKeukensOverride = undefined;
    } else {
      nextKeukensOverride = cleanNext.length > 0 ? cleanNext : null;
    }
  } else {
    nextKeukensOverride = existing?.keukens;
  }

  const isBackToOriginal =
    isBackToOriginalCategory && nextKeukensOverride === undefined;

  const hasOtherBody =
    Boolean(existing?.base && Object.keys(existing.base).length > 0) ||
    Boolean(existing?.variants && Object.keys(existing.variants).length > 0);
  const hasNotes = Boolean(existing?.notes && existing.notes.length > 0);

  const nextDeleted = prev.deletedRecipeIds ? { ...prev.deletedRecipeIds } : undefined;

  if (isBackToOriginal && !hasOtherBody && !hasNotes) {
    if (!existing) return prev;
    const nextById = { ...prev.byRecipeId };
    delete nextById[baseRecipe.id];
    return {
      version: 1,
      byRecipeId: nextById,
      deletedRecipeIds: { ...(nextDeleted ?? {}), [baseRecipe.id]: nowIso },
      updatedAt: nowIso,
    };
  }

  const candidateEntry: RecipeOverrideEntry = {
    recipeId: baseRecipe.id,
    ...(!isBackToOriginalCategory ? { categorie: nextCategory } : {}),
    ...(nextKeukensOverride !== undefined ? { keukens: nextKeukensOverride } : {}),
    ...(existing?.base ? { base: existing.base } : {}),
    ...(existing?.variants ? { variants: { ...existing.variants } } : {}),
    ...(existing?.notes ? { notes: [...existing.notes] } : {}),
    updatedAt: nowIso,
  };

  // Behoud een wachtende publishedSignature wanneer het herstel van de categorie exact overeenkomt met de al gepubliceerde staat
  const shouldKeepPublished =
    Boolean(existing?.publishedSignature) &&
    computeRecipeSignature(applyRecipeOverride(baseRecipe, candidateEntry)) ===
      existing!.publishedSignature;

  const nextEntry: RecipeOverrideEntry = shouldKeepPublished
    ? {
        ...candidateEntry,
        publishedSignature: existing!.publishedSignature,
        ...(existing!.publishedAt ? { publishedAt: existing!.publishedAt } : {}),
      }
    : candidateEntry;

  if (nextDeleted && baseRecipe.id in nextDeleted) {
    delete nextDeleted[baseRecipe.id];
  }

  return {
    version: 1,
    byRecipeId: {
      ...prev.byRecipeId,
      [baseRecipe.id]: nextEntry,
    },
    ...(nextDeleted && Object.keys(nextDeleted).length > 0
      ? { deletedRecipeIds: nextDeleted }
      : {}),
    updatedAt: nowIso,
  };
}

export function addManualCookingNoteState(
  prev: RecipeOverridesState,
  recipeId: string,
  rawText: string,
  nowIso: string
): RecipeOverridesState {
  const clean = rawText.trim().slice(0, MAX_COOKING_NOTE_LENGTH);
  if (!clean) return prev;

  const existing = prev.byRecipeId[recipeId];
  const note: RecipeCookingNote = {
    id: `note-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    text: clean,
    createdAt: nowIso,
  };
  const nextEntry: RecipeOverrideEntry = {
    ...(existing ?? { recipeId }),
    notes: [...(existing?.notes ?? []), note].slice(-MAX_COOKING_NOTES_PER_RECIPE),
    updatedAt: nowIso,
  };

  const nextDeleted = prev.deletedRecipeIds ? { ...prev.deletedRecipeIds } : undefined;
  if (nextDeleted && recipeId in nextDeleted) {
    delete nextDeleted[recipeId];
  }

  return {
    version: 1,
    byRecipeId: {
      ...prev.byRecipeId,
      [recipeId]: nextEntry,
    },
    ...(nextDeleted && Object.keys(nextDeleted).length > 0
      ? { deletedRecipeIds: nextDeleted }
      : {}),
    updatedAt: nowIso,
  };
}

export function removeCookingNoteState(
  prev: RecipeOverridesState,
  recipeId: string,
  noteId: string,
  nowIso: string
): RecipeOverridesState {
  const existing = prev.byRecipeId[recipeId];
  if (!existing?.notes) return prev;
  const remainingNotes = existing.notes.filter((n) => n.id !== noteId);
  if (remainingNotes.length === existing.notes.length) return prev;

  const hasOtherOverrides =
    Boolean(existing.categorie) ||
    existing.keukens !== undefined ||
    Boolean(existing.base && Object.keys(existing.base).length > 0) ||
    Boolean(existing.variants && Object.keys(existing.variants).length > 0);

  if (!hasOtherOverrides && remainingNotes.length === 0) {
    const nextById = { ...prev.byRecipeId };
    delete nextById[recipeId];
    return {
      version: 1,
      byRecipeId: nextById,
      deletedRecipeIds: { ...(prev.deletedRecipeIds ?? {}), [recipeId]: nowIso },
      updatedAt: nowIso,
    };
  }

  return {
    version: 1,
    byRecipeId: {
      ...prev.byRecipeId,
      [recipeId]: {
        ...existing,
        notes: remainingNotes.length > 0 ? remainingNotes : undefined,
        updatedAt: nowIso,
      },
    },
    ...(prev.deletedRecipeIds ? { deletedRecipeIds: prev.deletedRecipeIds } : {}),
    updatedAt: nowIso,
  };
}

export function resetRecipeBodyOverrideState(
  prev: RecipeOverridesState,
  recipeId: string,
  nowIso: string,
  options?: { keepNotes?: boolean }
): RecipeOverridesState {
  const existing = prev.byRecipeId[recipeId];
  if (!existing) return prev;

  const keepNotes = options?.keepNotes ?? true;
  if (keepNotes && existing.notes && existing.notes.length > 0) {
    return {
      version: 1,
      byRecipeId: {
        ...prev.byRecipeId,
        [recipeId]: {
          recipeId,
          notes: existing.notes,
          updatedAt: nowIso,
        },
      },
      ...(prev.deletedRecipeIds ? { deletedRecipeIds: prev.deletedRecipeIds } : {}),
      updatedAt: nowIso,
    };
  }

  const nextById = { ...prev.byRecipeId };
  delete nextById[recipeId];
  return {
    version: 1,
    byRecipeId: nextById,
    deletedRecipeIds: { ...(prev.deletedRecipeIds ?? {}), [recipeId]: nowIso },
    updatedAt: nowIso,
  };
}

export function markRecipeOverridePublishedState(
  prev: RecipeOverridesState,
  recipeId: string,
  publishedSignature: string,
  nowIso: string
): RecipeOverridesState {
  const existing = prev.byRecipeId[recipeId];
  if (!existing) return prev;

  return {
    version: 1,
    byRecipeId: {
      ...prev.byRecipeId,
      [recipeId]: {
        ...existing,
        publishedSignature,
        publishedAt: nowIso,
        updatedAt: nowIso,
      },
    },
    ...(prev.deletedRecipeIds ? { deletedRecipeIds: prev.deletedRecipeIds } : {}),
    updatedAt: nowIso,
  };
}

/**
 * Ruimt automatisch gepubliceerde overrides op zodra het gebundelde basisrecept in de nieuwe
 * GitHub Pages build exact overeenkomt met `publishedSignature` (bewaart evt. persoonlijke notities).
 */
export function prunePublishedOverridesState(
  prev: RecipeOverridesState,
  baseRecipes: Recipe[],
  nowIso: string
): { state: RecipeOverridesState; prunedIds: string[] } {
  const baseById = new Map(baseRecipes.map((r) => [r.id, r]));
  const prunedIds: string[] = [];
  let nextById: Record<string, RecipeOverrideEntry> | null = null;
  let nextDeleted: Record<string, string> | undefined = prev.deletedRecipeIds
    ? { ...prev.deletedRecipeIds }
    : undefined;

  for (const [recipeId, entry] of Object.entries(prev.byRecipeId)) {
    if (!entry.publishedSignature) continue;
    const baseRecipe = baseById.get(recipeId);
    if (!baseRecipe) continue;
    if (computeRecipeSignature(baseRecipe) !== entry.publishedSignature) continue;

    prunedIds.push(recipeId);
    if (!nextById) nextById = { ...prev.byRecipeId };

    if (entry.notes && entry.notes.length > 0) {
      nextById[recipeId] = {
        recipeId,
        notes: entry.notes,
        updatedAt: nowIso,
      };
    } else {
      delete nextById[recipeId];
      nextDeleted = { ...(nextDeleted ?? {}), [recipeId]: nowIso };
    }
  }

  if (!nextById) return { state: prev, prunedIds: [] };

  return {
    state: {
      version: 1,
      byRecipeId: nextById,
      ...(nextDeleted && Object.keys(nextDeleted).length > 0
        ? { deletedRecipeIds: nextDeleted }
        : {}),
      updatedAt: nowIso,
    },
    prunedIds,
  };
}

export function restoreRecipeOverrideSnapshotState(
  current: RecipeOverridesState,
  snapshot: RecipeOverridesState,
  recipeId: string,
  nowIso: string
): RecipeOverridesState {
  const prevEntry = snapshot.byRecipeId[recipeId];
  const nextById = { ...current.byRecipeId };
  const nextDeleted = current.deletedRecipeIds ? { ...current.deletedRecipeIds } : {};

  if (prevEntry) {
    nextById[recipeId] = {
      ...prevEntry,
      updatedAt: nowIso,
    };
    delete nextDeleted[recipeId];
  } else {
    delete nextById[recipeId];
    nextDeleted[recipeId] = nowIso;
  }

  return {
    version: 1,
    byRecipeId: nextById,
    ...(Object.keys(nextDeleted).length > 0 ? { deletedRecipeIds: nextDeleted } : {}),
    updatedAt: nowIso,
  };
}

// --- Parsing, opslag & conflictloze Gist-merge ---

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
}

function parseCookingNotes(raw: unknown): RecipeCookingNote[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const result: RecipeCookingNote[] = [];
  for (const item of raw) {
    if (!isPlainObject(item)) continue;
    if (typeof item.id === 'string' && typeof item.text === 'string') {
      const text = item.text.trim().slice(0, MAX_COOKING_NOTE_LENGTH);
      if (text.length > 0) {
        result.push({
          id: item.id,
          text,
          createdAt:
            typeof item.createdAt === 'string' ? item.createdAt : LEGACY_FALLBACK_TS,
        });
      }
    }
  }
  return result.length > 0 ? result.slice(-MAX_COOKING_NOTES_PER_RECIPE) : undefined;
}

export function parseRecipeOverridesState(raw: unknown): RecipeOverridesState {
  if (!isPlainObject(raw)) return getDefaultRecipeOverridesState();

  const byRecipeId: Record<string, RecipeOverrideEntry> = {};
  if (isPlainObject(raw.byRecipeId)) {
    for (const [recipeId, entryRaw] of Object.entries(raw.byRecipeId)) {
      if (!isPlainObject(entryRaw) || !recipeId.trim()) continue;
      const notes = parseCookingNotes(entryRaw.notes);
      let categorie: RecipeCategory | undefined;
      if (typeof entryRaw.categorie === 'string') {
        if (VALID_CATEGORY_SET.has(entryRaw.categorie)) {
          categorie = entryRaw.categorie as RecipeCategory;
        } else if (entryRaw.categorie in LEGACY_CATEGORY_MAP) {
          const mapped = LEGACY_CATEGORY_MAP[entryRaw.categorie];
          if (mapped) categorie = mapped;
        }
      }
      let keukens: RecipeCuisine[] | null | undefined;
      if (entryRaw.keukens === null) {
        keukens = null;
      } else if (Array.isArray(entryRaw.keukens)) {
        const cleaned = normalizeKeukens(
          entryRaw.keukens.filter((k): k is string => typeof k === 'string')
        );
        keukens = cleaned.length > 0 ? cleaned : null;
      }
      const base = isPlainObject(entryRaw.base)
        ? (entryRaw.base as RecipeBodyOverride)
        : undefined;
      const variants = isPlainObject(entryRaw.variants)
        ? (entryRaw.variants as Record<string, RecipeBodyOverride>)
        : undefined;
      const publishedSignature =
        typeof entryRaw.publishedSignature === 'string' &&
        entryRaw.publishedSignature.length > 0
          ? entryRaw.publishedSignature
          : undefined;
      const publishedAt =
        typeof entryRaw.publishedAt === 'string' && entryRaw.publishedAt.length > 0
          ? entryRaw.publishedAt
          : undefined;

      if (!categorie && keukens === undefined && !base && !variants && !notes) continue;
      byRecipeId[recipeId] = {
        recipeId,
        ...(categorie ? { categorie } : {}),
        ...(keukens !== undefined ? { keukens } : {}),
        ...(base ? { base } : {}),
        ...(variants ? { variants } : {}),
        ...(notes ? { notes } : {}),
        ...(publishedSignature ? { publishedSignature } : {}),
        ...(publishedAt ? { publishedAt } : {}),
        updatedAt:
          typeof entryRaw.updatedAt === 'string' && entryRaw.updatedAt.length > 0
            ? entryRaw.updatedAt
            : typeof raw.updatedAt === 'string'
            ? raw.updatedAt
            : LEGACY_FALLBACK_TS,
      };
    }
  }

  const deletedRecipeIds: Record<string, string> = {};
  if (isPlainObject(raw.deletedRecipeIds)) {
    for (const [k, v] of Object.entries(raw.deletedRecipeIds)) {
      if (typeof v === 'string' && v.length > 0) {
        deletedRecipeIds[k] = v;
      }
    }
  }

  return {
    version: 1,
    byRecipeId,
    ...(Object.keys(deletedRecipeIds).length > 0 ? { deletedRecipeIds } : {}),
    ...(typeof raw.updatedAt === 'string' && raw.updatedAt.length > 0
      ? { updatedAt: raw.updatedAt }
      : {}),
  };
}

export function loadRecipeOverridesState(): RecipeOverridesState {
  try {
    const raw = window.localStorage.getItem(RECIPE_OVERRIDES_STORAGE_KEY);
    if (!raw) return getDefaultRecipeOverridesState();
    return parseRecipeOverridesState(JSON.parse(raw));
  } catch {
    return getDefaultRecipeOverridesState();
  }
}

export function saveRecipeOverridesState(state: RecipeOverridesState): void {
  try {
    window.localStorage.setItem(RECIPE_OVERRIDES_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Negeer opslagfouten in privémodus/quota
  }
}

function compareIsoTs(a: string | undefined, b: string | undefined): number {
  const normA = a ?? '';
  const normB = b ?? '';
  if (normA === normB) return 0;
  return normA > normB ? 1 : -1;
}

function maxIsoTs(a: string | undefined, b: string | undefined): string | undefined {
  if (!a) return b;
  if (!b) return a;
  return a >= b ? a : b;
}

function normalizedStateForDiff(state: RecipeOverridesState): string {
  const keys = Object.keys(state.byRecipeId).sort();
  const orderedById: Record<string, RecipeOverrideEntry> = {};
  for (const k of keys) orderedById[k] = state.byRecipeId[k];
  const delKeys = Object.keys(state.deletedRecipeIds ?? {}).sort();
  const orderedDel: Record<string, string> = {};
  for (const k of delKeys) orderedDel[k] = state.deletedRecipeIds![k];
  return JSON.stringify({ byRecipeId: orderedById, deletedRecipeIds: orderedDel });
}

export function mergeRecipeOverridesStates(
  local: RecipeOverridesState,
  remote: RecipeOverridesState
): {
  merged: RecipeOverridesState;
  changedLocally: boolean;
  needsRemotePush: boolean;
} {
  const localDel = local.deletedRecipeIds ?? {};
  const remoteDel = remote.deletedRecipeIds ?? {};
  const allIds = new Set<string>([
    ...Object.keys(local.byRecipeId),
    ...Object.keys(remote.byRecipeId),
    ...Object.keys(localDel),
    ...Object.keys(remoteDel),
  ]);

  const mergedById: Record<string, RecipeOverrideEntry> = {};
  const mergedDel: Record<string, string> = {};

  for (const id of allIds) {
    const localEntry = local.byRecipeId[id];
    const remoteEntry = remote.byRecipeId[id];
    const deletedAt = maxIsoTs(localDel[id], remoteDel[id]);
    const localTs = localEntry?.updatedAt;
    const remoteTs = remoteEntry?.updatedAt;
    const latestPresentTs = maxIsoTs(localTs, remoteTs);

    if (deletedAt && (!latestPresentTs || compareIsoTs(deletedAt, latestPresentTs) >= 0)) {
      mergedDel[id] = deletedAt;
      continue;
    }

    if (remoteEntry && (!localEntry || compareIsoTs(remoteTs, localTs) > 0)) {
      mergedById[id] = remoteEntry;
    } else if (localEntry) {
      mergedById[id] = localEntry;
    }
  }

  const latestOverall = maxIsoTs(local.updatedAt, remote.updatedAt);
  const merged: RecipeOverridesState = {
    version: 1,
    byRecipeId: mergedById,
    ...(Object.keys(mergedDel).length > 0 ? { deletedRecipeIds: mergedDel } : {}),
    ...(latestOverall ? { updatedAt: latestOverall } : {}),
  };

  const mergedSig = normalizedStateForDiff(merged);
  return {
    merged,
    changedLocally: normalizedStateForDiff(local) !== mergedSig,
    needsRemotePush: normalizedStateForDiff(remote) !== mergedSig,
  };
}
