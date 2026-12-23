import {
  EFFORT_LEVELS,
  GroceryGroup,
  MAX_CUISINES_PER_RECIPE,
  PREP_MOMENTS,
  PreparationStep,
  RECIPE_CATEGORIES,
  RECIPE_CUISINES,
  RECIPE_ROLES,
  Recipe,
  SUPERMARKET_SECTIONS,
} from '../types/recipe';

export const VALID_CATEGORIES = new Set<string>(RECIPE_CATEGORIES);
export const VALID_CUISINES = new Set<string>(RECIPE_CUISINES);
export const VALID_EFFORTS = new Set<string>(EFFORT_LEVELS);
export const VALID_ROLES = new Set<string>(RECIPE_ROLES);
export const VALID_PREP_MOMENTS = new Set<string>(PREP_MOMENTS);
export const VALID_SECTIONS = new Set<string>(SUPERMARKET_SECTIONS);
export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Exact gespiegeld aan scripts/validate-recipes.mjs zodat AI-voorstellen nooit CI of schaling kunnen breken.
export const COMBINED_SALT_PEPPER_REGEX = /\bpeper\b.*\bzout\b|\bzout\b.*\bpeper\b/i;
export const SPECIFIC_PEPPER_REGEX =
  /(?:zwarte|witte|tricolore|vierseizoenen|4-seizoenen|gekleurde|gemengde|groene|rode|roze|cayenne|chili|sichuan|jalape|habanero|serrano|rawit|spaanse?|madame|rokerige|gerookte)/i;
export const HARDCODED_QTY_REGEX =
  /\b\d+(?:[.,]\d+)?\s*(?:gram|gr|g|kg|ml|l|cl|dl|el|tl|eetlepel(?:s)?|theelepel(?:s)?|stuks?|teentje(?:s)?|kop(?:je|jes)?|blik(?:je|jes)?|pak(?:je|jes)?|bos(?:je|jes)?)\b|\b\d+\s+(?:ui|uien|ei|eieren|bosui|bosuien|knoflook)\b/gi;

export interface RecipeBodyFields {
  effort: Recipe['effort'];
  bereidingstijd: string;
  extraKostenSchatting: number;
  boodschappen: GroceryGroup[];
  keukengerei: string[];
  miseEnPlace: string[];
  bereidingswijze: PreparationStep[];
}

export interface RecipeValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

function totalTextLength(body: Pick<RecipeBodyFields, 'miseEnPlace' | 'bereidingswijze'>): number {
  const miseLen = body.miseEnPlace.reduce((sum, line) => sum + line.length, 0);
  const stepsLen = body.bereidingswijze.reduce(
    (sum, step) => sum + step.titel.length + step.tekst.length,
    0
  );
  return miseLen + stepsLen;
}

export function validateRecipeBody(
  body: Partial<RecipeBodyFields> | null | undefined,
  options?: {
    scopeLabel?: string;
    originalBody?: Pick<RecipeBodyFields, 'miseEnPlace' | 'bereidingswijze'>;
    /** Alleen true bij het laden van oudere opgeslagen Gist-recepten zonder minutenVoorServeren. */
    allowLegacyMissingTiming?: boolean;
  }
): RecipeValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const prefix = options?.scopeLabel ? `${options.scopeLabel}: ` : '';

  if (!body || typeof body !== 'object') {
    return {
      valid: false,
      errors: [`${prefix}Receptinhoud ontbreekt.`],
      warnings: [],
    };
  }

  if (body.effort !== undefined && !VALID_EFFORTS.has(body.effort)) {
    errors.push(`${prefix}Ongeldig effort level "${String(body.effort)}".`);
  }

  if (
    body.bereidingstijd !== undefined &&
    (typeof body.bereidingstijd !== 'string' || body.bereidingstijd.trim().length < 2)
  ) {
    errors.push(`${prefix}Bereidingstijd mag niet leeg zijn.`);
  }

  if (
    body.extraKostenSchatting !== undefined &&
    (typeof body.extraKostenSchatting !== 'number' ||
      !Number.isFinite(body.extraKostenSchatting) ||
      body.extraKostenSchatting < 0)
  ) {
    errors.push(`${prefix}Extra kosten moeten een getal >= 0 zijn.`);
  }

  // Boodschappen
  if (!Array.isArray(body.boodschappen) || body.boodschappen.length === 0) {
    errors.push(`${prefix}Boodschappen moet minimaal 1 supermarktafdeling bevatten.`);
  } else {
    const seenSections = new Set<string>();
    for (const group of body.boodschappen) {
      if (!VALID_SECTIONS.has(group?.afdeling)) {
        errors.push(
          `${prefix}Ongeldige supermarktafdeling "${String(
            group?.afdeling
          )}". Gebruik een van de 7 vaste afdelingen.`
        );
      } else if (seenSections.has(group.afdeling)) {
        errors.push(`${prefix}Dubbele supermarktafdeling "${group.afdeling}".`);
      } else {
        seenSections.add(group.afdeling);
      }

      if (!Array.isArray(group?.items) || group.items.length === 0) {
        errors.push(
          `${prefix}Afdeling "${String(group?.afdeling)}" mag niet leeg zijn.`
        );
        continue;
      }

      for (const item of group.items) {
        if (typeof item?.name !== 'string' || item.name.trim().length === 0) {
          errors.push(
            `${prefix}Ingrediënt zonder naam in afdeling "${group.afdeling}".`
          );
        } else {
          const itemName = item.name.trim();
          if (COMBINED_SALT_PEPPER_REGEX.test(itemName)) {
            errors.push(
              `${prefix}Gecombineerd item "${itemName}": splits peper en zout in losse regels ("Zout" en bijv. "Zwarte peper").`
            );
          } else if (
            /\bpeper(?:korrels)?\b/i.test(itemName) &&
            !SPECIFIC_PEPPER_REGEX.test(itemName)
          ) {
            errors.push(
              `${prefix}Onduidelijke pepersoort in "${itemName}": benoem altijd welke soort (bijv. "Zwarte peper", "Witte peper" of "Cayennepeper").`
            );
          }
        }

        if (typeof item?.scalable !== 'boolean') {
          errors.push(
            `${prefix}Veld "scalable" moet boolean zijn voor "${String(item?.name)}".`
          );
        }
        if (typeof item?.inVoorraad !== 'boolean') {
          errors.push(
            `${prefix}Veld "inVoorraad" moet boolean zijn voor "${String(item?.name)}".`
          );
        }

        if (item?.scalable === true) {
          if (
            typeof item.amount !== 'number' ||
            !Number.isFinite(item.amount) ||
            item.amount <= 0
          ) {
            errors.push(
              `${prefix}Schaalbaar ingrediënt "${item.name}" vereist een positieve numerieke hoeveelheid.`
            );
          }
        } else if (item?.scalable === false) {
          if (item.amount !== null || item.unit !== null) {
            errors.push(
              `${prefix}Niet-schaalbaar ingrediënt "${item.name}" moet amount: null en unit: null hebben.`
            );
          }
        }
      }
    }
  }

  // Keukengerei
  if (!Array.isArray(body.keukengerei) || body.keukengerei.length === 0) {
    errors.push(`${prefix}Keukengerei moet minimaal 1 item bevatten.`);
  } else {
    body.keukengerei.forEach((tool, idx) => {
      if (typeof tool !== 'string' || tool.trim().length === 0) {
        errors.push(`${prefix}Keukengerei[${idx}] mag niet leeg zijn.`);
      }
    });
  }

  // Mise-en-place
  if (!Array.isArray(body.miseEnPlace) || body.miseEnPlace.length === 0) {
    errors.push(`${prefix}Mise-en-place moet minimaal 1 punt bevatten.`);
  } else {
    if (body.miseEnPlace.length > 5) {
      warnings.push(
        `${prefix}Mise-en-place heeft ${body.miseEnPlace.length} punten (richtlijn voor 1 A4-pagina: max. 5).`
      );
    }
    body.miseEnPlace.forEach((line, idx) => {
      if (typeof line !== 'string' || line.trim().length === 0) {
        errors.push(`${prefix}Mise-en-place punt ${idx + 1} mag niet leeg zijn.`);
        return;
      }
      const matches = line.match(HARDCODED_QTY_REGEX);
      if (matches) {
        errors.push(
          `${prefix}Mise-en-place punt ${idx + 1} bevat een vaste hoeveelheid (${matches.join(
            ', '
          )}). Verwijder harde getallen zodat dynamisch schalen blijft kloppen.`
        );
      }
    });
  }

  // Bereidingswijze
  if (!Array.isArray(body.bereidingswijze) || body.bereidingswijze.length === 0) {
    errors.push(`${prefix}Bereidingswijze moet minimaal 1 stap bevatten.`);
  } else {
    if (body.bereidingswijze.length > 6) {
      warnings.push(
        `${prefix}Bereidingswijze heeft ${body.bereidingswijze.length} stappen (richtlijn voor 1 A4-pagina: max. 6).`
      );
    }
    let prevMinuten = Infinity;
    body.bereidingswijze.forEach((step, idx) => {
      const expectedStap = idx + 1;
      if (step?.stap !== expectedStap) {
        errors.push(`${prefix}Bereidingsstap ${idx + 1} moet stapnummer ${expectedStap} hebben.`);
      }
      if (typeof step?.titel !== 'string' || step.titel.trim().length === 0) {
        errors.push(`${prefix}Bereidingsstap ${expectedStap} mist een titel.`);
      }
      if (typeof step?.tekst !== 'string' || step.tekst.trim().length === 0) {
        errors.push(`${prefix}Bereidingsstap ${expectedStap} mist tekst.`);
      } else {
        const matches = step.tekst.match(HARDCODED_QTY_REGEX);
        if (matches) {
          errors.push(
            `${prefix}Stap ${step.stap} bevat een vaste hoeveelheid (${matches.join(
              ', '
            )}). Verwijder harde getallen zodat dynamisch schalen blijft kloppen.`
          );
        }
      }
      const mins = (step as Partial<PreparationStep> | undefined)?.minutenVoorServeren;
      if (mins === undefined && options?.allowLegacyMissingTiming) {
        return;
      }
      if (
        typeof mins !== 'number' ||
        !Number.isInteger(mins) ||
        mins < 0 ||
        mins > 1440
      ) {
        errors.push(
          `${prefix}Stap ${expectedStap} vereist een geheel getal voor minutenVoorServeren (0–1440).`
        );
      } else {
        if (mins > prevMinuten) {
          errors.push(
            `${prefix}Stap ${expectedStap} heeft minutenVoorServeren=${mins} (> vorige stap ${prevMinuten}). Tijden moeten aflopen richting 0 (serveren).`
          );
        }
        prevMinuten = mins;
      }
    });
  }

  // A4-lengtegroei-signaal t.o.v. origineel
  if (
    options?.originalBody &&
    Array.isArray(body.miseEnPlace) &&
    Array.isArray(body.bereidingswijze)
  ) {
    const oldLen = totalTextLength(options.originalBody);
    const newLen = totalTextLength({
      miseEnPlace: body.miseEnPlace,
      bereidingswijze: body.bereidingswijze,
    });
    if (oldLen > 0 && newLen > oldLen * 1.25 && newLen - oldLen > 120) {
      warnings.push(
        'De tekst is flink langer geworden — check even het A4-voorbeeld zodat het recept op 1 pagina blijft passen.'
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function validateFullRecipe(
  recipe: Recipe,
  options?: { allowLegacyMissingTiming?: boolean }
): RecipeValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!recipe || typeof recipe !== 'object') {
    return { valid: false, errors: ['Ongeldig receptobject.'], warnings: [] };
  }

  if (typeof recipe.id !== 'string' || !SLUG_REGEX.test(recipe.id)) {
    errors.push(`Ongeldig recept-id "${String(recipe.id)}".`);
  }
  if (typeof recipe.titel !== 'string' || recipe.titel.trim().length < 2) {
    errors.push('Titel is verplicht.');
  }
  if (!VALID_CATEGORIES.has(recipe.categorie)) {
    errors.push(`Ongeldige categorie "${String(recipe.categorie)}".`);
  }
  if (recipe.keukens !== undefined) {
    if (!Array.isArray(recipe.keukens)) {
      errors.push('Veld "keukens" moet een array zijn.');
    } else {
      if (recipe.keukens.length > MAX_CUISINES_PER_RECIPE) {
        errors.push(
          `Maximaal ${MAX_CUISINES_PER_RECIPE} wereldkeukens per recept toegestaan.`
        );
      }
      const seenCuisines = new Set<string>();
      for (const cuisine of recipe.keukens) {
        if (!VALID_CUISINES.has(cuisine)) {
          errors.push(`Ongeldige wereldkeuken "${String(cuisine)}".`);
        } else if (seenCuisines.has(cuisine)) {
          errors.push(`Dubbele wereldkeuken "${cuisine}".`);
        } else {
          seenCuisines.add(cuisine);
        }
      }
    }
  }
  if (!VALID_EFFORTS.has(recipe.effort)) {
    errors.push(`Ongeldig effort level "${String(recipe.effort)}".`);
  }
  if (recipe.rol !== undefined && !VALID_ROLES.has(recipe.rol)) {
    errors.push(`Ongeldige rol "${String(recipe.rol)}".`);
  }
  if (
    recipe.bereidingsMoment !== undefined &&
    !VALID_PREP_MOMENTS.has(recipe.bereidingsMoment)
  ) {
    errors.push(`Ongeldig bereidingsMoment "${String(recipe.bereidingsMoment)}".`);
  }
  if (
    typeof recipe.basisPersonen !== 'number' ||
    !Number.isInteger(recipe.basisPersonen) ||
    recipe.basisPersonen < 1 ||
    recipe.basisPersonen > 20
  ) {
    errors.push('basisPersonen moet een geheel getal tussen 1 en 20 zijn.');
  }

  const baseResult = validateRecipeBody(recipe, {
    allowLegacyMissingTiming: options?.allowLegacyMissingTiming,
  });
  errors.push(...baseResult.errors);
  warnings.push(...baseResult.warnings);

  if (recipe.varianten) {
    if (
      typeof recipe.varianten.basisLabel !== 'string' ||
      recipe.varianten.basisLabel.trim().length === 0
    ) {
      errors.push('varianten.basisLabel is verplicht.');
    }
    if (
      !Array.isArray(recipe.varianten.opties) ||
      recipe.varianten.opties.length === 0
    ) {
      errors.push('varianten.opties moet minimaal 1 variant bevatten.');
    } else {
      const seenIds = new Set<string>();
      for (const opt of recipe.varianten.opties) {
        if (typeof opt.id !== 'string' || !SLUG_REGEX.test(opt.id) || opt.id === 'basis') {
          errors.push(`Ongeldige variant-id "${String(opt.id)}".`);
        } else if (seenIds.has(opt.id)) {
          errors.push(`Dubbele variant-id "${opt.id}".`);
        } else {
          seenIds.add(opt.id);
        }
        const optResult = validateRecipeBody(opt, {
          scopeLabel: `Variant "${opt.label || opt.id}"`,
          allowLegacyMissingTiming: options?.allowLegacyMissingTiming,
        });
        errors.push(...optResult.errors);
        warnings.push(...optResult.warnings);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
