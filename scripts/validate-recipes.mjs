import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';

const RECIPES_DIR = path.resolve(process.cwd(), 'data', 'recepten');
const INDEX_PATH = path.join(RECIPES_DIR, 'index.json');

const VALID_CATEGORIES = new Set([
  'Vlees & Kip',
  'Vis & Zeevruchten',
  'Vegetarisch',
  'Stoof',
  'Ovenschotels',
  'Stamppot',
  'Eenpansgerechten',
  'Pasta & Risotto',
  'Rijst & Noedels',
  'Burgers, Pizza & Streetfood',
  'Soepen',
  'Salades & Bowls',
  'Ontbijt & Lunch',
  'Taart, Gebak & Zoet',
  'Bijgerechten & Borrel',
  'Sauzen & Basis',
]);

const VALID_CUISINES = new Set([
  'Hollands',
  'Italiaans',
  'Mexicaans',
  'Aziatisch',
  'Amerikaans',
  'Brits & Pub',
  'Frans',
  'Spaans',
  'Grieks',
  'Midden-Oosters',
  'Indiaas',
]);
const MAX_CUISINES_PER_RECIPE = 2;

const VALID_EFFORTS = new Set(['Laag', 'Gemiddeld', 'Hoog']);
const VALID_ROLES = new Set(['hoofdgerecht', 'bijgerecht', 'basis']);
const VALID_PREP_MOMENTS = new Set(['direct', 'vooraf']);

const VALID_SECTIONS = new Set([
  'Vleeswaren & Gevogelte',
  'Vis & Vega',
  'Vers (Groente & Fruit)',
  'Zuivel & Koeling',
  'Bakkerij',
  'Kruidenierswaren',
  'Diepvries',
]);

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Detecteert gecombineerde "peper en zout"-items en onduidelijke losse "peper" zonder soort.
const COMBINED_SALT_PEPPER_REGEX = /\bpeper\b.*\bzout\b|\bzout\b.*\bpeper\b/i;
const SPECIFIC_PEPPER_REGEX =
  /(?:zwarte|witte|tricolore|vierseizoenen|4-seizoenen|gekleurde|gemengde|groene|rode|roze|cayenne|chili|sichuan|jalape|habanero|serrano|rawit|spaanse?|madame|rokerige|gerookte)/i;
// Detecteert harde ingrediënt-hoeveelheden die dynamisch schalen zouden breken in bereidingsteksten.
const HARDCODED_QTY_REGEX =
  /\b\d+(?:[.,]\d+)?\s*(?:gram|gr|g|kg|ml|l|cl|dl|el|tl|eetlepel(?:s)?|theelepel(?:s)?|stuks?|teentje(?:s)?|kop(?:je|jes)?|blik(?:je|jes)?|pak(?:je|jes)?|bos(?:je|jes)?)\b|\b\d+\s+(?:ui|uien|ei|eieren|bosui|bosuien|knoflook)\b/gi;

const errors = [];
const warnings = [];

function fail(file, message) {
  errors.push(`[${file}] ${message}`);
}

function warn(file, message) {
  warnings.push(`[${file}] ${message}`);
}

function readJson(filePath, label) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    fail(label, `Ongeldige JSON of onleesbaar bestand: ${err.message}`);
    return null;
  }
}

function validateRecipeBody(scopeLabel, body) {
  // Boodschappen
  if (!Array.isArray(body.boodschappen) || body.boodschappen.length === 0) {
    fail(scopeLabel, 'Veld "boodschappen" moet minimaal 1 supermarktafdeling bevatten.');
  } else {
    const seenSections = new Set();
    for (const group of body.boodschappen) {
      if (!VALID_SECTIONS.has(group?.afdeling)) {
        fail(
          scopeLabel,
          `Ongeldige supermarktafdeling "${group?.afdeling}". Gebruik een van de 7 vaste afdelingen.`
        );
      } else if (seenSections.has(group.afdeling)) {
        fail(scopeLabel, `Dubbele supermarktafdeling "${group.afdeling}".`);
      } else {
        seenSections.add(group.afdeling);
      }

      if (!Array.isArray(group?.items) || group.items.length === 0) {
        fail(scopeLabel, `Afdeling "${group?.afdeling}" mag niet leeg zijn (laat lege afdelingen weg).`);
        continue;
      }

      for (const item of group.items) {
        if (typeof item?.name !== 'string' || item.name.trim().length === 0) {
          fail(scopeLabel, `Ingrediënt zonder naam in afdeling "${group.afdeling}".`);
        } else {
          const itemName = item.name.trim();
          if (COMBINED_SALT_PEPPER_REGEX.test(itemName)) {
            fail(
              scopeLabel,
              `Gecombineerd item "${itemName}": splits peper en zout in twee losse ingrediënten ("Zout" en bijv. "Zwarte peper") zodat voorraadkast en boodschappenlijst elk product apart volgen.`
            );
          } else if (/\bpeper(?:korrels)?\b/i.test(itemName) && !SPECIFIC_PEPPER_REGEX.test(itemName)) {
            fail(
              scopeLabel,
              `Onduidelijke pepersoort in "${itemName}": specificeer altijd welke peper bedoeld wordt (bijv. "Zwarte peper", "Witte peper", "Tricolore peper" of "Cayennepeper").`
            );
          }
        }
        if (typeof item?.scalable !== 'boolean') {
          fail(scopeLabel, `Veld "scalable" moet boolean zijn voor "${item?.name}".`);
        }
        if (typeof item?.inVoorraad !== 'boolean') {
          fail(scopeLabel, `Veld "inVoorraad" moet boolean zijn voor "${item?.name}".`);
        }
        if (item?.scalable === true) {
          if (typeof item.amount !== 'number' || !Number.isFinite(item.amount) || item.amount <= 0) {
            fail(
              scopeLabel,
              `Schaalbaar item "${item.name}" vereist numerieke "amount" > 0 (gevonden: ${JSON.stringify(
                item.amount
              )}).`
            );
          }
        } else if (item?.scalable === false) {
          if (item.amount !== null || item.unit !== null) {
            fail(
              scopeLabel,
              `Niet-schaalbaar item "${item.name}" moet amount: null en unit: null hebben.`
            );
          }
        }
      }
    }
  }

  // Keukengerei
  if (!Array.isArray(body.keukengerei) || body.keukengerei.length === 0) {
    fail(scopeLabel, 'Veld "keukengerei" moet minimaal 1 item bevatten.');
  }

  // Mise-en-place + harde hoeveelheden check
  if (!Array.isArray(body.miseEnPlace) || body.miseEnPlace.length === 0) {
    fail(scopeLabel, 'Veld "miseEnPlace" moet minimaal 1 punt bevatten.');
  } else {
    if (body.miseEnPlace.length > 5) {
      warn(
        scopeLabel,
        `miseEnPlace heeft ${body.miseEnPlace.length} punten (richtlijn voor 1 A4-pagina: max 4–5).`
      );
    }
    body.miseEnPlace.forEach((line, idx) => {
      if (typeof line !== 'string' || line.trim().length === 0) {
        fail(scopeLabel, `miseEnPlace[${idx}] mag niet leeg zijn.`);
        return;
      }
      const matches = line.match(HARDCODED_QTY_REGEX);
      if (matches) {
        fail(
          scopeLabel,
          `miseEnPlace[${idx}] bevat vaste hoeveelheden (${matches.join(
            ', '
          )}). Verwijder harde getallen/maten zodat dynamisch schalen klopt.`
        );
      }
    });
  }

  // Bereidingswijze + harde hoeveelheden check
  if (!Array.isArray(body.bereidingswijze) || body.bereidingswijze.length === 0) {
    fail(scopeLabel, 'Veld "bereidingswijze" moet minimaal 1 stap bevatten.');
  } else {
    if (body.bereidingswijze.length > 6) {
      warn(
        scopeLabel,
        `bereidingswijze heeft ${body.bereidingswijze.length} stappen (richtlijn voor 1 A4-pagina: max 4–6).`
      );
    }
    let prevMinuten = Infinity;
    body.bereidingswijze.forEach((step, idx) => {
      const expectedStap = idx + 1;
      if (step?.stap !== expectedStap) {
        fail(scopeLabel, `bereidingswijze[${idx}].stap moet ${expectedStap} zijn.`);
      }
      if (typeof step?.titel !== 'string' || step.titel.trim().length === 0) {
        fail(scopeLabel, `bereidingswijze[${idx}].titel mag niet leeg zijn.`);
      }
      if (typeof step?.tekst !== 'string' || step.tekst.trim().length === 0) {
        fail(scopeLabel, `bereidingswijze[${idx}].tekst mag niet leeg zijn.`);
      } else {
        const matches = step.tekst.match(HARDCODED_QTY_REGEX);
        if (matches) {
          fail(
            scopeLabel,
            `bereidingswijze stap ${step.stap} bevat vaste hoeveelheden (${matches.join(
              ', '
            )}). Verwijder harde getallen/maten zodat dynamisch schalen klopt.`
          );
        }
      }
      const mins = step?.minutenVoorServeren;
      if (
        typeof mins !== 'number' ||
        !Number.isInteger(mins) ||
        mins < 0 ||
        mins > 1440
      ) {
        fail(
          scopeLabel,
          `bereidingswijze[${idx}].minutenVoorServeren moet een geheel getal tussen 0 en 1440 zijn (gevonden: ${JSON.stringify(
            mins
          )}).`
        );
      } else {
        if (mins > prevMinuten) {
          fail(
            scopeLabel,
            `bereidingswijze stap ${expectedStap} heeft minutenVoorServeren=${mins} wat groter is dan vorige stap (${prevMinuten}). Tijden moeten aflopen richting 0 (serveren).`
          );
        }
        prevMinuten = mins;
      }
    });
  }
}

if (!fs.existsSync(RECIPES_DIR)) {
  fail('data/recepten', 'Map data/recepten/ bestaat niet.');
} else {
  const indexJson = readJson(INDEX_PATH, 'index.json');
  const allJsonFiles = fs
    .readdirSync(RECIPES_DIR)
    .filter((f) => f.endsWith('.json') && f !== 'index.json')
    .sort();

  const indexedById = new Map();

  if (indexJson) {
    if (!Array.isArray(indexJson.recepten)) {
      fail('index.json', 'Veld "recepten" moet een array zijn.');
    } else {
      for (const entry of indexJson.recepten) {
        if (!entry || typeof entry.id !== 'string' || !SLUG_REGEX.test(entry.id)) {
          fail('index.json', `Ongeldig recept-id in index: ${JSON.stringify(entry?.id)}`);
          continue;
        }
        if (indexedById.has(entry.id)) {
          fail('index.json', `Dubbel recept-id in index: "${entry.id}"`);
          continue;
        }
        indexedById.set(entry.id, entry);

        const expectedFile = `${entry.id}.json`;
        if (entry.bestand !== expectedFile) {
          fail(
            'index.json',
            `Bestandsnaam voor "${entry.id}" moet "${expectedFile}" zijn (gevonden: "${entry.bestand}").`
          );
        }
        if (!allJsonFiles.includes(expectedFile)) {
          fail('index.json', `Verwezen receptbestand ontbreekt: ${expectedFile}`);
        }
      }
    }
  }

  const loadedRecipesById = new Map();

  for (const fileName of allJsonFiles) {
    const slug = fileName.replace(/\.json$/, '');
    const recipePath = path.join(RECIPES_DIR, fileName);
    const recipe = readJson(recipePath, fileName);
    if (!recipe) continue;
    loadedRecipesById.set(slug, { fileName, recipe });

    if (recipe.id !== slug) {
      fail(fileName, `Veld "id" ("${recipe.id}") moet gelijk zijn aan bestandsnaam "${slug}".`);
    }
    if (!SLUG_REGEX.test(recipe.id ?? '')) {
      fail(fileName, `Veld "id" moet lowercase kebab-case zijn: "${recipe.id}".`);
    }
    if (recipe.rol !== undefined && !VALID_ROLES.has(recipe.rol)) {
      fail(
        fileName,
        `Ongeldige rol "${recipe.rol}". Kies hoofdgerecht, bijgerecht of basis (of laat weg).`
      );
    }
    if (
      recipe.bereidingsMoment !== undefined &&
      !VALID_PREP_MOMENTS.has(recipe.bereidingsMoment)
    ) {
      fail(
        fileName,
        `Ongeldig bereidingsMoment "${recipe.bereidingsMoment}". Kies "direct" of "vooraf" (of laat weg).`
      );
    }
    if (!indexedById.has(recipe.id)) {
      fail(fileName, `Recept "${recipe.id}" ontbreekt in data/recepten/index.json.`);
    } else {
      const idxEntry = indexedById.get(recipe.id);
      for (const field of [
        'titel',
        'categorie',
        'effort',
        'basisPersonen',
        'bereidingstijd',
        'extraKostenSchatting',
      ]) {
        if (idxEntry[field] !== recipe[field]) {
          fail(
            fileName,
            `Metadata "${field}" verschilt tussen index.json (${JSON.stringify(
              idxEntry[field]
            )}) en ${fileName} (${JSON.stringify(recipe[field])}).`
          );
        }
      }
      if (idxEntry.rol !== undefined && idxEntry.rol !== recipe.rol) {
        fail(
          fileName,
          `Metadata "rol" verschilt tussen index.json (${JSON.stringify(
            idxEntry.rol
          )}) en ${fileName} (${JSON.stringify(recipe.rol)}).`
        );
      }
      const idxKeukens = Array.isArray(idxEntry.keukens) ? idxEntry.keukens : [];
      const recKeukens = Array.isArray(recipe.keukens) ? recipe.keukens : [];
      if (JSON.stringify(idxKeukens) !== JSON.stringify(recKeukens)) {
        fail(
          fileName,
          `Metadata "keukens" verschilt tussen index.json (${JSON.stringify(
            idxEntry.keukens
          )}) en ${fileName} (${JSON.stringify(recipe.keukens)}).`
        );
      }
    }

    if (typeof recipe.titel !== 'string' || recipe.titel.trim().length < 2) {
      fail(fileName, 'Veld "titel" is verplicht en mag niet leeg zijn.');
    }
    if (!VALID_CATEGORIES.has(recipe.categorie)) {
      fail(
        fileName,
        `Ongeldige categorie "${recipe.categorie}". Kies een van de ${VALID_CATEGORIES.size} vaste categorieën.`
      );
    }
    if (recipe.keukens !== undefined) {
      if (!Array.isArray(recipe.keukens)) {
        fail(fileName, 'Veld "keukens" moet een array zijn.');
      } else {
        if (recipe.keukens.length > MAX_CUISINES_PER_RECIPE) {
          fail(
            fileName,
            `Veld "keukens" mag maximaal ${MAX_CUISINES_PER_RECIPE} wereldkeukens bevatten.`
          );
        }
        const seenCuisines = new Set();
        for (const c of recipe.keukens) {
          if (!VALID_CUISINES.has(c)) {
            fail(
              fileName,
              `Ongeldige wereldkeuken "${c}". Kies een van de ${VALID_CUISINES.size} vaste wereldkeukens.`
            );
          } else if (seenCuisines.has(c)) {
            fail(fileName, `Dubbele wereldkeuken "${c}" in "keukens".`);
          } else {
            seenCuisines.add(c);
          }
        }
      }
    }
    if (!VALID_EFFORTS.has(recipe.effort)) {
      fail(fileName, `Ongeldig effort level "${recipe.effort}". Gebruik Laag, Gemiddeld of Hoog.`);
    }
    if (
      typeof recipe.basisPersonen !== 'number' ||
      !Number.isInteger(recipe.basisPersonen) ||
      recipe.basisPersonen < 1 ||
      recipe.basisPersonen > 12
    ) {
      fail(fileName, `Veld "basisPersonen" moet een geheel getal tussen 1 en 12 zijn.`);
    }
    if (typeof recipe.bereidingstijd !== 'string' || recipe.bereidingstijd.trim().length === 0) {
      fail(fileName, 'Veld "bereidingstijd" is verplicht.');
    }
    if (
      typeof recipe.extraKostenSchatting !== 'number' ||
      !Number.isFinite(recipe.extraKostenSchatting) ||
      recipe.extraKostenSchatting < 0
    ) {
      fail(fileName, 'Veld "extraKostenSchatting" moet een getal >= 0 zijn.');
    }

    validateRecipeBody(fileName, recipe);

    // Optioneel varianten-blok valideren
    if (recipe.varianten !== undefined) {
      const variants = recipe.varianten;
      if (!variants || typeof variants !== 'object') {
        fail(fileName, 'Veld "varianten" moet een object zijn.');
      } else {
        if (typeof variants.basisLabel !== 'string' || variants.basisLabel.trim().length === 0) {
          fail(fileName, 'Veld "varianten.basisLabel" is verplicht en mag niet leeg zijn.');
        }
        if (
          variants.label !== undefined &&
          (typeof variants.label !== 'string' || variants.label.trim().length === 0)
        ) {
          fail(fileName, 'Veld "varianten.label" mag niet leeg zijn.');
        }
        if (!Array.isArray(variants.opties) || variants.opties.length === 0) {
          fail(fileName, 'Veld "varianten.opties" moet minimaal 1 aanvullende variant bevatten.');
        } else {
          const seenVariantIds = new Set(['basis']);
          for (const opt of variants.opties) {
            if (!opt || typeof opt !== 'object') {
              fail(fileName, 'Elke entry in "varianten.opties" moet een object zijn.');
              continue;
            }
            const vScope = `${fileName}#${opt.id ?? '?'}`;
            if (typeof opt.id !== 'string' || !SLUG_REGEX.test(opt.id)) {
              fail(vScope, `Variant "id" moet lowercase kebab-case zijn: ${JSON.stringify(opt.id)}.`);
            } else if (seenVariantIds.has(opt.id)) {
              fail(vScope, `Dubbele of gereserveerde variant-id "${opt.id}".`);
            } else {
              seenVariantIds.add(opt.id);
            }
            if (typeof opt.label !== 'string' || opt.label.trim().length === 0) {
              fail(vScope, 'Variant "label" is verplicht en mag niet leeg zijn.');
            }
            if (!VALID_EFFORTS.has(opt.effort)) {
              fail(vScope, `Ongeldig effort level "${opt.effort}" in variant.`);
            }
            if (typeof opt.bereidingstijd !== 'string' || opt.bereidingstijd.trim().length === 0) {
              fail(vScope, 'Variant "bereidingstijd" is verplicht.');
            }
            if (
              typeof opt.extraKostenSchatting !== 'number' ||
              !Number.isFinite(opt.extraKostenSchatting) ||
              opt.extraKostenSchatting < 0
            ) {
              fail(vScope, 'Variant "extraKostenSchatting" moet een getal >= 0 zijn.');
            }
            validateRecipeBody(vScope, opt);
          }
        }
      }
    }
  }

  // Tweede pass: controleer referentie-integriteit van aanbevolenErbij
  for (const [slug, { fileName, recipe }] of loadedRecipesById.entries()) {
    if (recipe.aanbevolenErbij === undefined) continue;
    const pairing = recipe.aanbevolenErbij;
    if (!pairing || typeof pairing !== 'object') {
      fail(fileName, 'Veld "aanbevolenErbij" moet een object zijn.');
      continue;
    }
    if (
      pairing.label !== undefined &&
      (typeof pairing.label !== 'string' || pairing.label.trim().length === 0)
    ) {
      fail(fileName, 'Veld "aanbevolenErbij.label" mag niet leeg zijn.');
    }
    if (
      pairing.selectie !== undefined &&
      pairing.selectie !== 'een' &&
      pairing.selectie !== 'meerdere'
    ) {
      fail(
        fileName,
        `Ongeldige aanbevolenErbij.selectie "${pairing.selectie}". Gebruik "een" of "meerdere".`
      );
    }
    if (!Array.isArray(pairing.receptIds) || pairing.receptIds.length === 0) {
      fail(fileName, 'Veld "aanbevolenErbij.receptIds" moet minimaal 1 recept-id bevatten.');
      continue;
    }
    const seenTargets = new Set();
    for (const targetId of pairing.receptIds) {
      if (typeof targetId !== 'string' || !SLUG_REGEX.test(targetId)) {
        fail(fileName, `Ongeldige receptId in aanbevolenErbij: ${JSON.stringify(targetId)}.`);
        continue;
      }
      if (targetId === slug) {
        fail(fileName, `aanbevolenErbij mag niet naar zichzelf verwijzen ("${targetId}").`);
      }
      if (seenTargets.has(targetId)) {
        fail(fileName, `Dubbele receptId in aanbevolenErbij: "${targetId}".`);
      }
      seenTargets.add(targetId);
      if (!loadedRecipesById.has(targetId)) {
        fail(
          fileName,
          `aanbevolenErbij verwijst naar onbekend recept "${targetId}" (bestand ${targetId}.json ontbreekt).`
        );
      }
    }
  }

  console.log(
    `Recepten gecontroleerd: ${allJsonFiles.length} receptbestand(en) + index.json.`
  );
}

if (warnings.length > 0) {
  console.warn('\nWaarschuwingen (A4-richtlijn):');
  for (const w of warnings) console.warn(`  - ${w}`);
}

if (errors.length > 0) {
  console.error(`\nValidatie mislukt met ${errors.length} fout(en):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}

console.log('Alle recepten voldoen aan het schema en de schaalregels.');
