export const RECIPE_CATEGORIES = [
  'Doordeweeks & Snel',
  'Stoof, Oven & Comfort',
  'Pasta, Rijst & Noedels',
  'Vlees, Burgers & Streetfood',
  'Soepen & Maaltijdsalades',
  'Bijgerechten, Sauzen & Basis',
  'Ontbijt, Lunch & Bakken',
] as const;

export type RecipeCategory = (typeof RECIPE_CATEGORIES)[number];

export const EFFORT_LEVELS = ['Laag', 'Gemiddeld', 'Hoog'] as const;
export type EffortLevel = (typeof EFFORT_LEVELS)[number];

export const EFFORT_DESCRIPTIONS: Record<EffortLevel, string> = {
  Laag: 'Snel klaar (≤ 25–30 min)',
  Gemiddeld: 'Mag even duren (30–60 min)',
  Hoog: 'Goed uitpakken (60+ min)',
};

/**
 * Vaste supermarktafdelingen in logische Nederlandse winkelloopvolgorde.
 */
export const SUPERMARKET_SECTIONS = [
  'Vers (Groente & Fruit)',
  'Bakkerij',
  'Vleeswaren & Gevogelte',
  'Vis & Vega',
  'Zuivel & Koeling',
  'Kruidenierswaren',
  'Diepvries',
] as const;

export type SupermarketSection = (typeof SUPERMARKET_SECTIONS)[number];

export interface GroceryItem {
  amount: number | null;
  unit: string | null;
  name: string;
  note: string | null;
  scalable: boolean;
  inVoorraad: boolean;
}

export interface GroceryGroup {
  afdeling: SupermarketSection;
  items: GroceryItem[];
}

export interface PreparationStep {
  stap: number;
  titel: string;
  tekst: string;
}

export const RECIPE_ROLES = ['hoofdgerecht', 'bijgerecht', 'basis'] as const;
export type RecipeRole = (typeof RECIPE_ROLES)[number];

export interface RecipePairingConfig {
  label?: string;
  receptIds: string[];
  /** 'een' (standaard, 1-tik wisselen tussen opties) vs. 'meerdere' (chips onafhankelijk aan/uitzetten tot MAX_ADDONS). */
  selectie?: 'een' | 'meerdere';
}

export interface RecipeVariant {
  /** Stabiele lowercase kebab-case slug voor URL (?variant=...), bijv. "classic" of "smoky-bbq". */
  id: string;
  /** Korte naam op de versie-chip, bijv. "Classic American". */
  label: string;
  /** Optionele korte 1-regelige smaak-omschrijving direct onder de chips. */
  omschrijving?: string;
  /** Optionele alternatieve volledige titel; anders "<hoofdtitel> (<label>)". */
  titel?: string;
  effort: EffortLevel;
  bereidingstijd: string;
  extraKostenSchatting: number;
  boodschappen: GroceryGroup[];
  keukengerei: string[];
  miseEnPlace: string[];
  bereidingswijze: PreparationStep[];
}

export interface RecipeVariantsConfig {
  /** Optionele koptekst boven de versie-kiezer (standaard "Kies jouw uitvoering"). */
  label?: string;
  /** Korte naam voor de standaardversie (de hoofdvelden van het recept), bijv. "Budget". */
  basisLabel: string;
  /** Optionele 1-regelige omschrijving voor de standaardversie. */
  basisOmschrijving?: string;
  /** Aanvullende varianten naast de standaardversie (minimaal 1). */
  opties: RecipeVariant[];
}

export interface Recipe {
  id: string;
  titel: string;
  categorie: RecipeCategory;
  effort: EffortLevel;
  rol?: RecipeRole;
  aanbevolenErbij?: RecipePairingConfig;
  varianten?: RecipeVariantsConfig;
  basisPersonen: number;
  bereidingstijd: string;
  extraKostenSchatting: number;
  boodschappen: GroceryGroup[];
  keukengerei: string[];
  miseEnPlace: string[];
  bereidingswijze: PreparationStep[];
}

export interface RecipeIndexEntry {
  id: string;
  bestand: string;
  titel: string;
  categorie: RecipeCategory;
  effort: EffortLevel;
  rol?: RecipeRole;
  basisPersonen: number;
  bereidingstijd: string;
  extraKostenSchatting: number;
}

export interface RecipeIndex {
  version: number;
  recepten: RecipeIndexEntry[];
}

export interface PantryGroup {
  titel: string;
  items: string[];
}

export const STANDARD_PANTRY: PantryGroup[] = [
  {
    titel: 'Olie & vet',
    items: [
      'Neutrale bakolie (arachide-/zonnebloemolie)',
      'Olijfolie',
      'Roomboter',
    ],
  },
  {
    titel: 'Smaakmakers',
    items: [
      'Zout',
      'Zwarte peper',
      'Knoflookpoeder',
      'Uienpoeder',
      'Paprikapoeder',
      'Chilivlokken',
      'Gedroogde tuinkruiden / Italiaanse kruiden',
      'Sojasaus',
      'Azijn',
      'Mosterd',
      'Honing',
    ],
  },
  {
    titel: 'Basis',
    items: [
      'Bloem',
      'Suiker',
      'Bouillonblokjes',
      'Tomatenpuree',
      'Eieren',
      'Melk',
      'Uien',
      'Knoflook',
    ],
  },
];

export interface RecipeLocalState {
  personen: number;
  hidePantry: boolean;
  hidePantryOnPrint: boolean;
  checkedGroceries: string[];
  checkedMiseEnPlace: string[];
  checkedSteps: string[];
}
