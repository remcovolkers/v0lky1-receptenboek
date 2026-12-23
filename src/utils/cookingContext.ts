import { Recipe, RecipeCategory, RecipeCuisine } from '../types/recipe';
import { ComposedMeal, PrepViewMode } from './compose';
import { PantryCatalogIndex } from './pantry';
import { formatRawGroceryLine, RecipeCookingNote } from './recipeOverrides';

export type CookingPhase = 'voorbereiden' | 'mise-en-place' | 'koken' | 'klaar';

export interface CookingStarterChip {
  id: string;
  label: string;
  prompt: string;
}

export interface CookingContextRecipeSummary {
  id: string;
  titel: string;
  categorie: RecipeCategory;
  keukens: RecipeCuisine[];
  isPrimary: boolean;
  activeVariantId: string | null;
  activeVariantLabel: string | null;
  basisPersonen: number;
  bereidingstijd: string;
  effort: string;
  ingredients: Array<{
    afdeling: string;
    name: string;
    basisLine: string;
    scaledLine: string;
    scalable: boolean;
    inVoorraad: boolean;
  }>;
  keukengerei: string[];
  miseEnPlace: Array<{
    itemNumber: number;
    text: string;
    checked: boolean;
  }>;
  bereidingswijze: Array<{
    stap: number;
    titel: string;
    tekst: string;
    minutenVoorServeren?: number;
    done: boolean;
  }>;
  notes: string[];
}

export interface CookingAssistantContext {
  mealTitle: string;
  personen: number;
  kitchenName: string;
  isComposed: boolean;
  prepMode: PrepViewMode;
  separateRecipeIds: string[];
  targetServeTime: string | null;
  phase: CookingPhase;
  phaseLabel: string;
  subtitle: string;
  currentStep: {
    recipeId: string;
    recipeTitle: string;
    stap: number;
    titel: string;
    tekst: string;
    minutenVoorServeren?: number;
  } | null;
  progress: {
    groceriesChecked: number;
    groceriesTotal: number;
    miseChecked: number;
    miseTotal: number;
    stepsDone: number;
    stepsTotal: number;
  };
  recipes: CookingContextRecipeSummary[];
  inPantryLabels: string[];
  starterChips: CookingStarterChip[];
}

export interface BuildCookingContextInput {
  meal: ComposedMeal;
  activeVariantId: string | null;
  activeVariantLabel: string | null;
  personen: number;
  kitchenName?: string;
  prepMode?: PrepViewMode;
  targetServeTime?: string | null;
  checkedGroceries: ReadonlySet<string>;
  checkedMiseEnPlace: ReadonlySet<string>;
  checkedSteps: ReadonlySet<string>;
  catalog: PantryCatalogIndex;
  activePantryIds: ReadonlySet<string>;
  notesByRecipeId: Record<string, RecipeCookingNote[] | undefined>;
}

function summarizeRecipeComponent(
  recipe: Recipe,
  options: {
    isPrimary: boolean;
    activeVariantId: string | null;
    activeVariantLabel: string | null;
    personen: number;
    miseSectionItems: Array<{ key: string; text: string }>;
    stepSectionItems: Array<{
      key: string;
      stap: number;
      titel: string;
      tekst: string;
      minutenVoorServeren?: number;
    }>;
    checkedMiseEnPlace: ReadonlySet<string>;
    checkedSteps: ReadonlySet<string>;
    notes: RecipeCookingNote[];
  }
): CookingContextRecipeSummary {
  const ingredients: CookingContextRecipeSummary['ingredients'] = [];
  for (const group of recipe.boodschappen) {
    for (const item of group.items) {
      ingredients.push({
        afdeling: group.afdeling,
        name: item.name,
        basisLine: formatRawGroceryLine(
          item,
          recipe.basisPersonen,
          recipe.basisPersonen
        ),
        scaledLine: formatRawGroceryLine(item, options.personen, recipe.basisPersonen),
        scalable: item.scalable,
        inVoorraad: item.inVoorraad,
      });
    }
  }

  return {
    id: recipe.id,
    titel: recipe.titel,
    categorie: recipe.categorie,
    keukens: [...(recipe.keukens ?? [])],
    isPrimary: options.isPrimary,
    activeVariantId: options.activeVariantId,
    activeVariantLabel: options.activeVariantLabel,
    basisPersonen: recipe.basisPersonen,
    bereidingstijd: recipe.bereidingstijd,
    effort: recipe.effort,
    ingredients,
    keukengerei: [...recipe.keukengerei],
    miseEnPlace: options.miseSectionItems.map((m, idx) => ({
      itemNumber: idx + 1,
      text: m.text,
      checked: options.checkedMiseEnPlace.has(m.key),
    })),
    bereidingswijze: options.stepSectionItems.map((s) => ({
      stap: s.stap,
      titel: s.titel,
      tekst: s.tekst,
      ...(typeof s.minutenVoorServeren === 'number'
        ? { minutenVoorServeren: s.minutenVoorServeren }
        : {}),
      done: options.checkedSteps.has(s.key),
    })),
    notes: options.notes.map((n) => n.text),
  };
}

export function buildCookingContext(
  input: BuildCookingContextInput
): CookingAssistantContext {
  const {
    meal,
    activeVariantId,
    activeVariantLabel,
    personen,
    kitchenName = 'Remco',
    prepMode = 'combined',
    targetServeTime = null,
    checkedGroceries,
    checkedMiseEnPlace,
    checkedSteps,
    catalog,
    activePantryIds,
    notesByRecipeId,
  } = input;

  const allGroceryKeys = meal.allGroceryGroups.flatMap((g) =>
    g.items.map((i) => i.key)
  );
  const groceriesChecked = allGroceryKeys.filter((k) =>
    checkedGroceries.has(k)
  ).length;

  const allMise = meal.miseSections.flatMap((s) => s.items);
  const miseChecked = allMise.filter((m) => checkedMiseEnPlace.has(m.key)).length;

  const allSteps =
    meal.isComposed && prepMode === 'combined'
      ? [
          ...meal.separateStepSections.flatMap((section) =>
            section.steps.map((step) => ({
              recipeId: section.recipeId,
              recipeTitle: section.recipeTitle,
              ...step,
            }))
          ),
          ...meal.combinedTimeline.map((step) => ({
            recipeId: step.recipeId,
            recipeTitle: step.recipeTitle,
            key: step.key,
            stap: step.stap,
            titel: step.titel,
            tekst: step.tekst,
            minutenVoorServeren: step.minutenVoorServeren,
          })),
        ]
      : meal.stepSections.flatMap((section) =>
          section.steps.map((step) => ({
            recipeId: section.recipeId,
            recipeTitle: section.recipeTitle,
            ...step,
          }))
        );
  const stepsDone = allSteps.filter((s) => checkedSteps.has(s.key)).length;
  const firstOpenStep = allSteps.find((s) => !checkedSteps.has(s.key)) ?? null;

  let phase: CookingPhase;
  let phaseLabel: string;

  if (allSteps.length > 0 && stepsDone === allSteps.length) {
    phase = 'klaar';
    phaseLabel = 'Alle stappen klaar';
  } else if (stepsDone > 0 || (allMise.length > 0 && miseChecked === allMise.length)) {
    phase = 'koken';
    phaseLabel = firstOpenStep
      ? `Stap ${firstOpenStep.stap} van ${allSteps.length}`
      : 'Bezig met koken';
  } else if (miseChecked > 0) {
    phase = 'mise-en-place';
    phaseLabel = `Mise-en-place (${miseChecked}/${allMise.length})`;
  } else {
    phase = 'voorbereiden';
    phaseLabel = 'Voorbereiden';
  }

  const subtitleParts: string[] = [phaseLabel, `${personen} pers.`, kitchenName];
  if (activeVariantLabel) {
    subtitleParts.unshift(activeVariantLabel);
  }

  const allComponents = [meal.primary, ...meal.addons];
  const recipes: CookingContextRecipeSummary[] = allComponents.map((comp, idx) => {
    const miseSec = meal.miseSections[idx];
    const stepSec = meal.stepSections[idx];
    return summarizeRecipeComponent(comp, {
      isPrimary: idx === 0,
      activeVariantId: idx === 0 ? activeVariantId : null,
      activeVariantLabel: idx === 0 ? activeVariantLabel : null,
      personen,
      miseSectionItems: miseSec?.items ?? [],
      stepSectionItems: stepSec?.steps ?? [],
      checkedMiseEnPlace,
      checkedSteps,
      notes: notesByRecipeId[comp.id] ?? [],
    });
  });

  // Compacte voorraadlijst zodat Gemini gericht vervangers kiest die echt in huis liggen
  const inPantryLabels = catalog.items
    .filter((item) => activePantryIds.has(item.id))
    .map((item) => item.label)
    .slice(0, 120);

  let starterChips: CookingStarterChip[];
  if (phase === 'klaar') {
    starterChips = [
      {
        id: 'refine-next-time',
        label: 'Pas aan voor volgende keer',
        prompt:
          'Ik heb dit recept net gemaakt en wil iets blijvend aanpassen voor de volgende keer. Help me dit netjes in het recept aan te passen.',
      },
      {
        id: 'save-tip',
        label: 'Sla kooktip op',
        prompt:
          'Ik wil een korte persoonlijke kooknotitie bij dit recept opslaan voor de volgende keer.',
      },
      {
        id: 'improve-flavor',
        label: 'Hoe nog lekkerder?',
        prompt:
          'Wat is de slimste kleine tweak om dit gerecht een volgende keer nog smaakvoller te maken?',
      },
    ];
  } else if (phase === 'koken' && firstOpenStep) {
    starterChips = [
      {
        id: 'help-current-step',
        label: `Hulp bij stap ${firstOpenStep.stap}`,
        prompt: `Ik ben nu bij stap ${firstOpenStep.stap} (${firstOpenStep.titel}). Waar moet ik het meest op letten zodat dit perfect lukt?`,
      },
      {
        id: 'troubleshoot',
        label: 'Saus / garing loopt anders',
        prompt:
          'Er gaat iets net anders dan verwacht met de dikte, kleur of garing. Stel één korte vraag of geef direct de 2 snelste reddingen voor deze stap.',
      },
      {
        id: 'pantry-swap',
        label: 'Vervanger uit voorraad',
        prompt:
          'Ik mis een ingrediënt of wil iets vervangen — welk goed alternatief heb ik nu al in mijn voorraadkast?',
      },
    ];
  } else {
    starterChips = [
      {
        id: 'pantry-swap',
        label: 'Vervanger uit voorraad',
        prompt:
          'Ik mis een ingrediënt of wil iets wisselen. Kijk naar mijn voorraadkast en vraag welk ingrediënt ik wil vervangen.',
      },
      {
        id: 'prep-ahead',
        label: 'Slim voorbereiden',
        prompt:
          'Wat is de slimste volgorde voor mijn mise-en-place en wat kan ik alvast vooruit doen?',
      },
      {
        id: 'permanent-tweak',
        label: 'Pas recept blijvend aan',
        prompt:
          'Ik wil een ingrediënt of stap in dit recept blijvend aanpassen. Vraag kort wat ik wil veranderen.',
      },
    ];
  }

  return {
    mealTitle: meal.titel,
    personen,
    kitchenName,
    isComposed: meal.isComposed,
    prepMode,
    separateRecipeIds: [...meal.separateRecipeIds],
    targetServeTime: targetServeTime && targetServeTime.trim().length > 0 ? targetServeTime.trim() : null,
    phase,
    phaseLabel,
    subtitle: subtitleParts.join(' · '),
    currentStep: firstOpenStep
      ? {
          recipeId: firstOpenStep.recipeId,
          recipeTitle: firstOpenStep.recipeTitle,
          stap: firstOpenStep.stap,
          titel: firstOpenStep.titel,
          tekst: firstOpenStep.tekst,
          ...(typeof firstOpenStep.minutenVoorServeren === 'number'
            ? { minutenVoorServeren: firstOpenStep.minutenVoorServeren }
            : {}),
        }
      : null,
    progress: {
      groceriesChecked,
      groceriesTotal: allGroceryKeys.length,
      miseChecked,
      miseTotal: allMise.length,
      stepsDone,
      stepsTotal: allSteps.length,
    },
    recipes,
    inPantryLabels,
    starterChips,
  };
}
