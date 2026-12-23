import {
  GroceryGroup,
  GroceryItem,
  Recipe,
  SUPERMARKET_SECTIONS,
  SupermarketSection,
} from '../types/recipe';
import {
  formatAmount,
  formatUnitForAmount,
  roundCulinaryAmount,
} from './scaling';

export const PANTRY_STORAGE_KEY = 'receptenboek:v1:pantry';

export interface PantryCatalogItem {
  id: string;
  label: string;
  afdeling: SupermarketSection;
  defaultInPantry: boolean;
  aliases: string[];
  estimatedPackPrice: number;
  isCustom?: boolean;
}

export interface CustomPantryItem {
  id: string;
  label: string;
  afdeling: SupermarketSection;
}

export interface PantryStorageState {
  version: 1;
  addedIds: string[];
  removedDefaultIds: string[];
  customItems: CustomPantryItem[];
  /** ISO-timestamp van de laatste wijziging (voor cloud-sync) */
  updatedAt?: string;
  /** Per item-id de ISO-timestamp van laatste wijziging (voor conflictloze item-level merge) */
  itemUpdatedAt?: Record<string, string>;
  /** Tombstones voor verwijderde custom items zodat ze bij sync niet terugkeren */
  deletedCustomIds?: Record<string, string>;
}

export interface PantryItemResolution {
  isInPantry: boolean;
  /** De 1 (of bij samengestelde items zoals "Peper en zout" 2) gekoppelde voorraad-ID's. */
  pantryIds: string[];
  /** True voor kraanwater — telt altijd als €0 zonder schakelaar in de voorraadkast. */
  alwaysAvailable: boolean;
  /** Richtprijs van een realistische NL winkelverpakking voor kostenherberekening. */
  estimatedPackPrice: number;
}

export interface RecipePantrySummary {
  totalCount: number;
  pantryCount: number;
  /** Aantal niet-voorraad items dat nog gehaald moet worden (excl. eventueel eenmalig afgevinkte items). */
  toBuyCount: number;
  /** Aantal niet-voorraad items dat eenmalig op dit recept is afgevinkt. */
  checkedToBuyCount: number;
  /** Oorspronkelijke recept-kostenschatting (o.b.v. standaard 22 voorraadproducten). */
  baseCost: number;
  /** Dynamische kostenschatting o.b.v. jouw huidige voorraad (en eventueel recept-vinkjes). */
  estimatedCost: number;
  /** True wanneer de berekende kosten afwijken van baseCost. */
  isAdjusted: boolean;
}

const SECTION_DEFAULT_PRICES: Record<SupermarketSection, number> = {
  'Vers (Groente & Fruit)': 1.5,
  Bakkerij: 2.0,
  'Vleeswaren & Gevogelte': 4.5,
  'Vis & Vega': 4.5,
  'Zuivel & Koeling': 2.0,
  Kruidenierswaren: 1.75,
  Diepvries: 2.0,
};

const TAP_WATER_NAMES = new Set([
  'water',
  'heet water',
  'kokend water',
  'warm water',
  'koud water',
  'koud kraanwater',
  'kraanwater',
]);

const SALT_AND_PEPPER_NAMES = new Set([
  'peper en zout',
  'peper en zout naar smaak',
  'zout en peper',
  'zout en peper naar smaak',
  'zout en zwarte peper',
  'zout en versgemalen zwarte peper',
  'zwarte peper en zout',
  'zwarte peper (en evt. zout naar smaak)',
]);

/**
 * Echte OF-keuzes uit recepten: op voorraad zodra je minstens één van de alternatieven in huis hebt.
 */
const ANY_OF_PANTRY_RULES: Record<string, string[]> = {
  'olie of boter om te bakken': ['neutrale-bakolie', 'roomboter'],
  'olie of boter': ['neutrale-bakolie', 'roomboter'],
  'olijfolie of boter om te bakken': ['olijfolie', 'roomboter'],
  'olijfolie of boter': ['olijfolie', 'roomboter'],
  'olijfolie of roomboter': ['olijfolie', 'roomboter'],
  'bak- of olijfolie': ['neutrale-bakolie', 'olijfolie'],
  'olie of olijfolie': ['neutrale-bakolie', 'olijfolie'],
  'bloem of maïzena': ['bloem', 'maizena'],
  'bloem of maizena': ['bloem', 'maizena'],
  'suiker of honing': ['suiker', 'honing'],
  'knoflookpoeder of rozemarijn (optioneel)': ['knoflookpoeder', 'gedroogde-kruiden'],
  'knoflookpoeder of rozemarijn': ['knoflookpoeder', 'gedroogde-kruiden'],
};

export function isLegacySaltAndPepperName(name: string): boolean {
  return SALT_AND_PEPPER_NAMES.has(normalizeIngredientName(name));
}

/**
 * Gecureerde Nederlandse keuken-, koelkast-, vriezer- & vleesvoorraadcatalogus.
 * Exact de 22 basisproducten uit AGENTS.md hebben `defaultInPantry: true`.
 */
export const BASE_PANTRY_CATALOG: PantryCatalogItem[] = [
  // --- VERS (GROENTE & FRUIT) ---
  {
    id: 'uien',
    label: 'Uien',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: true,
    aliases: ['ui', 'uien', 'gele ui', 'gele uien'],
    estimatedPackPrice: 1.5,
  },
  {
    id: 'knoflook',
    label: 'Knoflook',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: true,
    aliases: ['knoflook', 'teentje knoflook', 'teentjes knoflook', 'verse knoflook'],
    estimatedPackPrice: 1.25,
  },
  {
    id: 'kruimige-aardappelen',
    label: 'Aardappelen (kruimig)',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['kruimige aardappelen', 'kruimige aardappels', 'aardappelen', 'aardappels'],
    estimatedPackPrice: 2.5,
  },
  {
    id: 'voorgekookte-aardappelen',
    label: 'Voorgekookte aardappelblokjes / schijfjes / krieltjes',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: [
      'voorgekookte aardappelblokjes of krieltjes',
      'voorgekookte aardappelpartjes',
      'voorgekookte aardappelschijfjes',
      'aardappelschijfjes',
      'krieltjes',
      'aardappelpartjes',
      'aardappelblokjes',
    ],
    estimatedPackPrice: 2.25,
  },
  {
    id: 'vastkokende-aardappelen',
    label: 'Aardappelen (vastkokend)',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['vastkokende aardappelen', 'vastkokende aardappels'],
    estimatedPackPrice: 2.25,
  },
  {
    id: 'wortels',
    label: 'Winterpeen / wortels',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['winterpeen', 'wortels', 'wortel', 'peen'],
    estimatedPackPrice: 1.5,
  },
  {
    id: 'rode-ui',
    label: 'Rode ui',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['rode ui', 'rode uien'],
    estimatedPackPrice: 1.25,
  },
  {
    id: 'bosui',
    label: 'Bosui / lente-ui',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['bosui', 'lente-ui', 'bosuitjes'],
    estimatedPackPrice: 1.1,
  },
  {
    id: 'bleekselderij',
    label: 'Bleekselderij',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['bleekselderij', 'stengels bleekselderij'],
    estimatedPackPrice: 1.5,
  },
  {
    id: 'rode-paprika',
    label: 'Rode paprika',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['rode paprika', 'rode of groene paprika', 'paprika'],
    estimatedPackPrice: 1.35,
  },
  {
    id: 'groene-paprika',
    label: 'Groene paprika',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['groene paprika'],
    estimatedPackPrice: 1.25,
  },
  {
    id: 'komkommer',
    label: 'Komkommer',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['komkommer'],
    estimatedPackPrice: 1.0,
  },
  {
    id: 'tomaten',
    label: 'Tomaten',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['tomaten', 'tomaat', 'cherrytomaten'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'champignons',
    label: 'Champignons',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['kastanjechampignons', 'champignons'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'prei',
    label: 'Prei',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['prei', 'preien'],
    estimatedPackPrice: 1.1,
  },
  {
    id: 'soepgroente',
    label: 'Soepgroente',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['soepgroente', 'soepgroenten'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'sla',
    label: 'Sla (gemengde sla / rucola / ijsberg)',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: [
      'kropsla of ijsbergsla',
      'ijsbergsla',
      'kropsla',
      'gemengde sla',
      'rucola',
      'sla',
    ],
    estimatedPackPrice: 1.5,
  },
  {
    id: 'verse-spinazie',
    label: 'Verse spinazie',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['verse spinazie'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'avocado',
    label: 'Avocado',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['avocado', "avocado's"],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'bananen',
    label: 'Bananen',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['banaan', 'bananen', 'rijpe bananen'],
    estimatedPackPrice: 1.5,
  },
  {
    id: 'mexicaanse-groentemix',
    label: 'Mexicaanse groentemix',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['mexicaanse groentemix'],
    estimatedPackPrice: 2.5,
  },
  {
    id: 'verse-gember',
    label: 'Verse gember',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['verse gember', 'gember'],
    estimatedPackPrice: 1.5,
  },
  {
    id: 'kimchi',
    label: 'Kimchi',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['kimchi'],
    estimatedPackPrice: 3.5,
  },
  {
    id: 'verse-peterselie',
    label: 'Verse peterselie',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['verse peterselie', 'peterselie'],
    estimatedPackPrice: 1.5,
  },
  {
    id: 'verse-tijm',
    label: 'Verse tijm / rozemarijn',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: [
      'verse tijm',
      'verse rozemarijn',
      'verse harde kruiden (rozemarijn en/of tijm)',
    ],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'verse-basilicum',
    label: 'Verse basilicum',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: [
      'bosje verse basilicum',
      'verse basilicum',
      'verse zachte kruiden (basilicum of spinazie)',
    ],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'verse-dille',
    label: 'Verse dille',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['verse dille', 'dille'],
    estimatedPackPrice: 1.5,
  },
  {
    id: 'broccoli',
    label: 'Broccoli / groene groenten',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['broccoli', 'sperziebonen', 'groene groenten'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'citroen',
    label: 'Citroen / limoen',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: ['citroen', 'biologische citroen', 'limoen'],
    estimatedPackPrice: 1.0,
  },
  {
    id: 'coleslaw-mix',
    label: 'Spitskool / coleslaw-mix',
    afdeling: 'Vers (Groente & Fruit)',
    defaultInPantry: false,
    aliases: [
      'spitskool',
      'gesneden spitskool',
      'fijngesneden spitskool en wortel',
      'coleslaw-mix',
    ],
    estimatedPackPrice: 1.75,
  },

  // --- BAKKERIJ ---
  {
    id: 'witte-bollen',
    label: 'Witte bollen / hamburger- & briochebroodjes',
    afdeling: 'Bakkerij',
    defaultInPantry: false,
    aliases: [
      'witte bollen',
      'hamburgerbroodjes',
      'zachte witte hamburgerbroodjes',
      'brioche broodjes',
      'brioche hamburgerbroodjes',
      'brioche- of kaiserbroodjes',
      'kaiserbroodjes',
    ],
    estimatedPackPrice: 2.25,
  },
  {
    id: 'brood',
    label: 'Brood / stokbrood / wraps',
    afdeling: 'Bakkerij',
    defaultInPantry: false,
    aliases: ['brood', 'stokbrood', 'ciabatta', 'tortilla', 'tortillawraps', 'wraps'],
    estimatedPackPrice: 2.25,
  },
  {
    id: 'ontbijtkoek',
    label: 'Ontbijtkoek',
    afdeling: 'Bakkerij',
    defaultInPantry: false,
    aliases: ['ontbijtkoek', 'plakken ontbijtkoek'],
    estimatedPackPrice: 1.75,
  },

  // --- VLEESWAREN & GEVOGELTE ---
  {
    id: 'kipdijfilet',
    label: 'Kipdijfilet',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['kipdijfilet', 'kippendijfilet', 'kipdijfilet blokjes', 'kippendijen', 'kipdijen'],
    estimatedPackPrice: 5.5,
  },
  {
    id: 'kipfilet',
    label: 'Kipfilet',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['kipfilet', 'flinke kipfilets', 'kipfilets'],
    estimatedPackPrice: 5.5,
  },
  {
    id: 'kippenpoten',
    label: 'Kippenpoten / drumsticks',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['kippenpoten', 'drumsticks'],
    estimatedPackPrice: 4.75,
  },
  {
    id: 'rundergehakt',
    label: 'Rundergehakt',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['rundergehakt', 'mager rundergehakt'],
    estimatedPackPrice: 5.5,
  },
  {
    id: 'half-om-half-gehakt',
    label: 'Half-om-half gehakt',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['half-om-half gehakt', 'gehakt', 'h.o.h. gehakt'],
    estimatedPackPrice: 4.75,
  },
  {
    id: 'rookworst',
    label: 'Rookworst',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['rookworst', 'gelderse rookworst', 'stevige rookworst'],
    estimatedPackPrice: 3.5,
  },
  {
    id: 'spekreepjes',
    label: 'Gerookte spekreepjes',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['spekreepjes', 'gerookte spekreepjes', 'spekblokjes'],
    estimatedPackPrice: 3.25,
  },
  {
    id: 'ontbijtspek',
    label: 'Ontbijtspek / bacon',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['ontbijtspek', 'bacon'],
    estimatedPackPrice: 2.75,
  },
  {
    id: 'ham',
    label: 'Plakken ham / achterham',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: [
      'ham',
      'plakken ham',
      'plakken beenham of achterham',
      'achterham',
      'plakken beenham',
    ],
    estimatedPackPrice: 3.0,
  },
  {
    id: 'hele-beenham',
    label: 'Beenham (naturel)',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['beenham', 'naturel beenham', 'hele beenham', 'beenham naturel'],
    estimatedPackPrice: 8.5,
  },
  {
    id: 'varkenshaas',
    label: 'Varkenshaas',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['varkenshaas'],
    estimatedPackPrice: 6.5,
  },
  {
    id: 'sucuk',
    label: 'Sucuk (Turkse knoflookworst)',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['sucuk'],
    estimatedPackPrice: 4.0,
  },
  {
    id: 'soepballetjes',
    label: 'Soepballetjes',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['soepballetjes'],
    estimatedPackPrice: 3.25,
  },
  {
    id: 'biefstuk',
    label: 'Biefstuk / runderreepjes',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['biefstuk', 'runderreepjes'],
    estimatedPackPrice: 7.0,
  },
  {
    id: 'runderlappen',
    label: 'Runderlappen / riblappen',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['runderlappen', 'runderriblappen', 'stoofvlees', 'riblappen'],
    estimatedPackPrice: 9.5,
  },
  {
    id: 'hele-kip',
    label: 'Hele kip',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['hele kip'],
    estimatedPackPrice: 9.5,
  },
  {
    id: 'gerookte-kipfilet',
    label: 'Gerookte kipfilet (vleeswaar)',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['gerookte kipfilet'],
    estimatedPackPrice: 3.25,
  },
  {
    id: 'pepperoni',
    label: 'Pepperoni / salami',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['pepperoni', 'salami'],
    estimatedPackPrice: 2.25,
  },
  {
    id: 'cocktailworstjes',
    label: 'Cocktailworstjes',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['cocktailworstjes', 'knakworstjes'],
    estimatedPackPrice: 2.5,
  },
  {
    id: 'chorizo',
    label: 'Chorizo',
    afdeling: 'Vleeswaren & Gevogelte',
    defaultInPantry: false,
    aliases: ['chorizo'],
    estimatedPackPrice: 3.5,
  },

  // --- VIS & VEGA ---
  {
    id: 'zalmfilet',
    label: 'Zalmfilet',
    afdeling: 'Vis & Vega',
    defaultInPantry: false,
    aliases: ['zalmfilet', 'zalm'],
    estimatedPackPrice: 6.5,
  },
  {
    id: 'garnalen',
    label: 'Garnalen',
    afdeling: 'Vis & Vega',
    defaultInPantry: false,
    aliases: ['garnalen', 'gamba', "gamba's"],
    estimatedPackPrice: 5.5,
  },
  {
    id: 'tonijn-blik',
    label: 'Tonijn in blik',
    afdeling: 'Vis & Vega',
    defaultInPantry: false,
    aliases: ['tonijn', 'tonijn in blik'],
    estimatedPackPrice: 2.25,
  },
  {
    id: 'tofu',
    label: 'Tofu / tempeh',
    afdeling: 'Vis & Vega',
    defaultInPantry: false,
    aliases: ['tofu', 'tempeh'],
    estimatedPackPrice: 2.25,
  },

  // --- ZUIVEL & KOELING ---
  {
    id: 'roomboter',
    label: 'Roomboter',
    afdeling: 'Zuivel & Koeling',
    defaultInPantry: true,
    aliases: [
      'roomboter',
      'ongezouten roomboter',
      'gezouten roomboter',
      'boter',
      'roomboter om in te bakken',
      'roomboter om in te vetten',
      'roomboter om de bollen te besmeren',
    ],
    estimatedPackPrice: 2.5,
  },
  {
    id: 'eieren',
    label: 'Eieren',
    afdeling: 'Zuivel & Koeling',
    defaultInPantry: true,
    aliases: [
      'ei',
      'eieren',
      'eidooier',
      'eidooiers',
      'eieren (cheesecake)',
      'eieren (chocoladecake)',
      'scharreleieren',
    ],
    estimatedPackPrice: 2.75,
  },
  {
    id: 'melk',
    label: 'Melk',
    afdeling: 'Zuivel & Koeling',
    defaultInPantry: true,
    aliases: ['melk', 'volle melk', 'halfvolle melk'],
    estimatedPackPrice: 1.35,
  },
  {
    id: 'karnemelk',
    label: 'Karnemelk',
    afdeling: 'Zuivel & Koeling',
    defaultInPantry: false,
    aliases: ['karnemelk'],
    estimatedPackPrice: 1.4,
  },
  {
    id: 'lactosevrije-melk',
    label: 'Lactosevrije melk',
    afdeling: 'Zuivel & Koeling',
    defaultInPantry: false,
    aliases: ['halfvolle lactosevrije melk', 'lactosevrije melk'],
    estimatedPackPrice: 1.9,
  },
  {
    id: 'slagroom',
    label: 'Slagroom / kookroom',
    afdeling: 'Zuivel & Koeling',
    defaultInPantry: false,
    aliases: ['slagroom', 'kookroom', 'ongeklopte slagroom', 'slagroom of kookroom'],
    estimatedPackPrice: 1.6,
  },
  {
    id: 'zure-room',
    label: 'Zure room / crème fraîche',
    afdeling: 'Zuivel & Koeling',
    defaultInPantry: false,
    aliases: ['zure room', 'crème fraîche', 'creme fraiche'],
    estimatedPackPrice: 1.5,
  },
  {
    id: 'verse-roomkaas',
    label: 'Verse roomkaas',
    afdeling: 'Zuivel & Koeling',
    defaultInPantry: false,
    aliases: [
      'verse roomkaas',
      'roomkaas',
      'verse roomkaas (cheesecake)',
      'verse roomkaas (frosting)',
      'monchou',
    ],
    estimatedPackPrice: 2.25,
  },
  {
    id: 'mozzarella',
    label: 'Mozzarella',
    afdeling: 'Zuivel & Koeling',
    defaultInPantry: false,
    aliases: ['mozzarella', 'geraspte mozzarella'],
    estimatedPackPrice: 2.0,
  },
  {
    id: 'geraspte-kaas',
    label: 'Geraspte kaas / cheddar / Parmezaan / oude kaas',
    afdeling: 'Zuivel & Koeling',
    defaultInPantry: false,
    aliases: [
      'geraspte kaas',
      'jong belegen kaas',
      'oude kaas',
      'geraspte oude kaas',
      'cheddar',
      'plakjes cheddar',
      'cheddarplakken',
      'parmezaanse kaas',
    ],
    estimatedPackPrice: 2.5,
  },
  {
    id: 'feta',
    label: 'Feta',
    afdeling: 'Zuivel & Koeling',
    defaultInPantry: false,
    aliases: ['feta'],
    estimatedPackPrice: 2.0,
  },
  {
    id: 'zuivelspread',
    label: 'Zuivelspread',
    afdeling: 'Zuivel & Koeling',
    defaultInPantry: false,
    aliases: ['zuivelspread', 'kruidenkaas'],
    estimatedPackPrice: 2.0,
  },
  {
    id: 'kokosyoghurt',
    label: 'Kokosyoghurt',
    afdeling: 'Zuivel & Koeling',
    defaultInPantry: false,
    aliases: ['kokosyoghurt'],
    estimatedPackPrice: 2.75,
  },
  {
    id: 'taartdeeg',
    label: 'Quiche-, croissant- of bladerdeeg',
    afdeling: 'Zuivel & Koeling',
    defaultInPantry: false,
    aliases: [
      'rol vers quiche- en taartdeeg',
      'blik vers croissantdeeg',
      'croissantdeeg',
      'quichedeeg',
      'bladerdeeg',
      'taartdeeg',
    ],
    estimatedPackPrice: 2.25,
  },
  {
    id: 'yoghurt',
    label: 'Griekse yoghurt / yoghurt',
    afdeling: 'Zuivel & Koeling',
    defaultInPantry: false,
    aliases: ['yoghurt', 'griekse yoghurt'],
    estimatedPackPrice: 2.25,
  },

  // --- KRUIDENIERSWAREN (17 standaard basisproducten + veelgebruikte uitbreiding) ---
  {
    id: 'neutrale-bakolie',
    label: 'Neutrale bakolie (zonnebloem / arachide)',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: true,
    aliases: [
      'neutrale bakolie',
      'zonnebloemolie',
      'arachideolie',
      'bakolie',
      'zonnebloemolie om te bakken',
      'zonnebloemolie om te bakken en roosteren',
      'olie om te bakken',
    ],
    estimatedPackPrice: 2.5,
  },
  {
    id: 'olijfolie',
    label: 'Olijfolie',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: true,
    aliases: [
      'olijfolie',
      'olijfolie om te bakken',
      'extra vierge olijfolie',
    ],
    estimatedPackPrice: 5.5,
  },
  {
    id: 'zout',
    label: 'Zout',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: true,
    aliases: ['zout', 'snufje zout', 'zeezout', 'keukenzout', 'zout naar smaak'],
    estimatedPackPrice: 1.0,
  },
  {
    id: 'zwarte-peper',
    label: 'Zwarte peper',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: true,
    aliases: [
      'zwarte peper',
      'versgemalen zwarte peper',
      'snufje versgemalen zwarte peper',
      'zwarte peperkorrels',
    ],
    estimatedPackPrice: 2.0,
  },
  {
    id: 'knoflookpoeder',
    label: 'Knoflookpoeder',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: true,
    aliases: ['knoflookpoeder'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'uienpoeder',
    label: 'Uienpoeder',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: true,
    aliases: ['uienpoeder'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'paprikapoeder',
    label: 'Paprikapoeder',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: true,
    aliases: ['paprikapoeder', 'zoet paprikapoeder', 'mild paprikapoeder'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'chilivlokken',
    label: 'Chilivlokken',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: true,
    aliases: ['chilivlokken', 'rode chilivlokken'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'gedroogde-kruiden',
    label: 'Gedroogde tuinkruiden / Italiaanse kruiden',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: true,
    aliases: [
      'gedroogde tuinkruiden',
      'italiaanse kruiden',
      'gedroogde tijm',
      'gedroogde oregano',
      'gedroogde basilicum',
      'gedroogde rozemarijn',
      'gehaktkruiden',
      'gehaktkruiden (of peper, zout en snuf nootmuskaat)',
    ],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'sojasaus',
    label: 'Sojasaus',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: true,
    aliases: ['sojasaus', 'ketjap', 'lichte sojasaus'],
    estimatedPackPrice: 2.25,
  },
  {
    id: 'azijn',
    label: 'Azijn',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: true,
    aliases: [
      'azijn',
      'witte natuurazijn',
      'natuurazijn',
      'witte wijnazijn',
      'appelazijn',
      'rijstazijn',
    ],
    estimatedPackPrice: 1.5,
  },
  {
    id: 'mosterd',
    label: 'Mosterd',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: true,
    aliases: ['mosterd', 'grove mosterd', 'dijonmosterd', 'franse mosterd'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'honing',
    label: 'Honing',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: true,
    aliases: ['honing', 'vloeibare honing'],
    estimatedPackPrice: 3.0,
  },
  {
    id: 'bloem',
    label: 'Bloem',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: true,
    aliases: [
      'bloem',
      'tarwebloem',
      'bloem om te paneren',
      'patentbloem',
    ],
    estimatedPackPrice: 1.25,
  },
  {
    id: 'suiker',
    label: 'Suiker',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: true,
    aliases: [
      'suiker',
      'kristalsuiker',
      'fijne kristalsuiker',
      'fijne kristalsuiker (cheesecake)',
      'fijne kristalsuiker (chocoladecake)',
      'suiker of honing',
    ],
    estimatedPackPrice: 1.5,
  },
  {
    id: 'bouillonblokjes',
    label: 'Bouillonblokjes / bouillon',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: true,
    aliases: [
      'bouillonblokjes',
      'bouillon',
      'runderbouillon',
      'kippenbouillon',
      'kippenbouillonblokjes',
      'groentebouillon',
      'groentebouillonblokjes',
    ],
    estimatedPackPrice: 1.5,
  },
  {
    id: 'tomatenpuree',
    label: 'Tomatenpuree',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: true,
    aliases: ['tomatenpuree'],
    estimatedPackPrice: 0.75,
  },
  {
    id: 'witte-rijst',
    label: 'Witte rijst (langkorrel / basmati)',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: [
      'langkorrelrijst',
      'langkorrelige witte rijst',
      'witte rijst',
      'basmatirijst',
      'pandanrijst',
      'rijst',
    ],
    estimatedPackPrice: 2.25,
  },
  {
    id: 'pasta',
    label: 'Pasta (spaghetti / penne)',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['pasta', 'spaghetti', 'penne', 'macaroni', 'tagliatelle'],
    estimatedPackPrice: 1.5,
  },
  {
    id: 'noedels',
    label: 'Noedels',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['noedels', 'eiernoedels', 'udon noedels', 'ramen noedels'],
    estimatedPackPrice: 2.0,
  },
  {
    id: 'vermicelli',
    label: 'Vermicelli',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['vermicelli'],
    estimatedPackPrice: 1.25,
  },
  {
    id: 'tomatenblokjes',
    label: 'Tomatenblokjes / passata',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: [
      'tomatenblokjes',
      'gepelde tomaten of tomatenblokjes',
      'tomatenblokjes of passata',
      'passata',
      'gepelde tomaten',
    ],
    estimatedPackPrice: 1.35,
  },
  {
    id: 'witte-bonen',
    label: 'Boterbonen / witte bonen',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: [
      'boterbonen of cannellinibonen',
      'boterbonen of witte bonen',
      'cannellinibonen',
      'witte bonen',
      'boterbonen',
    ],
    estimatedPackPrice: 1.5,
  },
  {
    id: 'kokosmelk',
    label: 'Kokosmelk',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['kokosmelk'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'mayonaise',
    label: 'Mayonaise',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['mayonaise', 'mayo'],
    estimatedPackPrice: 2.5,
  },
  {
    id: 'sesamolie',
    label: 'Sesamolie',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['sesamolie', 'geroosterde sesamolie (paar druppels)', 'geroosterde sesamolie'],
    estimatedPackPrice: 3.25,
  },
  {
    id: 'gochujang',
    label: 'Gochujang',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['gochujang'],
    estimatedPackPrice: 3.75,
  },
  {
    id: 'frituurolie',
    label: 'Frituurolie',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['frituurolie (ca. 1 liter, 3–4 cm diep)', 'frituurolie'],
    estimatedPackPrice: 3.25,
  },
  {
    id: 'paneermeel',
    label: 'Paneermeel',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['paneermeel'],
    estimatedPackPrice: 1.35,
  },
  {
    id: 'panko',
    label: 'Panko',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['panko'],
    estimatedPackPrice: 2.25,
  },
  {
    id: 'gerookt-paprikapoeder',
    label: 'Gerookt paprikapoeder',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['gerookt paprikapoeder'],
    estimatedPackPrice: 2.0,
  },
  {
    id: 'komijn',
    label: 'Gemalen komijn (djinten)',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['gemalen komijn', 'komijnpoeder (djinten)', 'komijn'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'koriander-gemalen',
    label: 'Gemalen koriander (ketoembar)',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['gemalen koriander', 'ketoembar'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'cayennepeper',
    label: 'Cayennepeper',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['cayennepeper'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'cajun-kruiden',
    label: 'Cajun-kruiden',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['cajun-kruiden', 'cajunkruiden'],
    estimatedPackPrice: 2.25,
  },
  {
    id: 'gemberpoeder',
    label: 'Gemberpoeder',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['gemberpoeder'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'kerriepoeder',
    label: 'Kerriepoeder (mild)',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['kerriepoeder', 'kerrie', 'milde kerriepoeder', 'kerrie masala'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'kaneel',
    label: 'Kaneel (gemalen)',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['kaneel', 'gemalen kaneel', 'kaneelpoeder'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'laurierblaadjes',
    label: 'Laurierblaadjes',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['laurierblaadjes', 'laurier'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'kruidnagels',
    label: 'Kruidnagels',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['kruidnagels', 'kruidnagel'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'witte-peper',
    label: 'Witte peper',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['witte peper', 'gemalen witte peper'],
    estimatedPackPrice: 2.0,
  },
  {
    id: 'tricolore-peper',
    label: 'Tricolore / 4-seizoenenpeper',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: [
      'tricolore peper',
      'vierseizoenenpeper',
      '4-seizoenenpeper',
      'gekleurde peper',
      'gemengde peperkorrels',
    ],
    estimatedPackPrice: 2.5,
  },
  {
    id: 'grof-zeezout',
    label: 'Grof zeezout / vlokken',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: [
      'grof zeezout',
      'zeezoutvlokken',
      'zoutvlokken',
      'vlokken zeezout',
      'maldon zout',
      'fleur de sel',
    ],
    estimatedPackPrice: 2.5,
  },
  {
    id: 'maizena',
    label: 'Maïzena',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['maïzena', 'maizena', 'aardappelzetmeel'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'mosterdpoeder',
    label: 'Mosterdpoeder',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['mosterdpoeder'],
    estimatedPackPrice: 2.0,
  },
  {
    id: 'selderijzout',
    label: 'Selderijzout',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['selderijzout'],
    estimatedPackPrice: 2.0,
  },
  {
    id: 've-tsin',
    label: 'Ve-Tsin (MSG)',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['ve-tsin (msg)', 've-tsin', 'msg'],
    estimatedPackPrice: 2.25,
  },
  {
    id: 'baking-soda',
    label: 'Baking soda',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['baking soda', 'zuiveringszout'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'bakpoeder',
    label: 'Bakpoeder',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['bakpoeder'],
    estimatedPackPrice: 1.25,
  },
  {
    id: 'bruine-basterdsuiker',
    label: 'Bruine basterdsuiker',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['bruine basterdsuiker', 'basterdsuiker'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'poedersuiker',
    label: 'Poedersuiker',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['poedersuiker', 'poedersuiker om te bestuiven'],
    estimatedPackPrice: 1.25,
  },
  {
    id: 'amandelmeel',
    label: 'Amandelmeel',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['amandelmeel'],
    estimatedPackPrice: 4.5,
  },
  {
    id: 'vanille-extract',
    label: 'Vanille-extract',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['vanille-extract'],
    estimatedPackPrice: 3.5,
  },
  {
    id: 'vanillesuiker',
    label: 'Vanillesuiker',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['vanillesuiker'],
    estimatedPackPrice: 1.0,
  },
  {
    id: 'cacaopoeder',
    label: 'Donkere cacaopoeder',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['donkere cacaopoeder', 'cacaopoeder'],
    estimatedPackPrice: 2.5,
  },
  {
    id: 'rozijnen',
    label: 'Rozijnen',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['rozijnen'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'oreo-koekjes',
    label: 'Oreo-koekjes',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['oreo-koekjes', 'oreo'],
    estimatedPackPrice: 2.5,
  },
  {
    id: 'rum',
    label: 'Rum',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['flinke scheut rum (of warm water)', 'rum'],
    estimatedPackPrice: 3.5,
  },
  {
    id: 'worcestershiresaus',
    label: 'Worcestershiresaus',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['worcestershiresaus', 'worcestersaus'],
    estimatedPackPrice: 2.25,
  },
  {
    id: 'augurken',
    label: 'Augurken / augurkenplakjes',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['augurken', 'augurkenplakjes', 'zoetzure augurken'],
    estimatedPackPrice: 1.5,
  },
  {
    id: 'bokbier',
    label: 'Bokbier',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['bokbier'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'rode-wijn',
    label: 'Rode wijn (kookwijn)',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['rode wijn', 'witte wijn', 'droge rode wijn'],
    estimatedPackPrice: 4.0,
  },
  {
    id: 'chipotle-in-adobo',
    label: 'Chipotle in adobo / chipotle-pasta',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['chipotle in adobo', 'chipotle', 'chipotle-pasta'],
    estimatedPackPrice: 2.75,
  },
  {
    id: 'instant-gist',
    label: 'Instant gist (droge gist)',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['instant gist', 'droge gist', 'gist'],
    estimatedPackPrice: 1.0,
  },
  {
    id: 'kidneybonen',
    label: 'Kidneybonen',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['kidneybonen'],
    estimatedPackPrice: 1.35,
  },
  {
    id: 'mexicaanse-kruiden',
    label: 'Mexicaanse kruiden',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['mexicaanse kruiden', 'burritokruiden', 'fajita kruiden'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'pure-chocolade',
    label: 'Pure chocolade / chocolate chips',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['pure chocolade', 'chocolate chips'],
    estimatedPackPrice: 2.5,
  },
  {
    id: 'sesamzaad',
    label: 'Sesamzaad',
    afdeling: 'Kruidenierswaren',
    defaultInPantry: false,
    aliases: ['sesamzaad', 'sesamzaadjes'],
    estimatedPackPrice: 1.75,
  },

  // --- DIEPVRIES ---
  {
    id: 'doperwten-diepvries',
    label: 'Diepvries doperwten',
    afdeling: 'Diepvries',
    defaultInPantry: false,
    aliases: ['diepvries doperwten', 'doperwten'],
    estimatedPackPrice: 1.75,
  },
  {
    id: 'diepvries-mango',
    label: 'Diepvries mango',
    afdeling: 'Diepvries',
    defaultInPantry: false,
    aliases: ['diepvries mango', 'mango'],
    estimatedPackPrice: 2.5,
  },
  {
    id: 'diepvries-aardbeien',
    label: 'Aardbeien (diepvries / vers)',
    afdeling: 'Diepvries',
    defaultInPantry: false,
    aliases: ['aardbeien', 'diepvries aardbeien'],
    estimatedPackPrice: 2.5,
  },
  {
    id: 'spinazie-diepvries',
    label: 'Diepvries spinazie',
    afdeling: 'Diepvries',
    defaultInPantry: false,
    aliases: ['diepvries spinazie', 'spinazie'],
    estimatedPackPrice: 1.5,
  },
  {
    id: 'friet-diepvries',
    label: 'Ovenfriet / aardappelkroketjes',
    afdeling: 'Diepvries',
    defaultInPantry: false,
    aliases: ['ovenfriet', 'friet'],
    estimatedPackPrice: 2.5,
  },
];

export const DEFAULT_PANTRY_IDS: ReadonlySet<string> = new Set(
  BASE_PANTRY_CATALOG.filter((item) => item.defaultInPantry).map((item) => item.id)
);

export function normalizeIngredientName(raw: string): string {
  return raw.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function slugifyPantryLabel(label: string): string {
  const base = label
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'item';
}

function capitalizeFirst(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return trimmed;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * Raadt een logische supermarktafdeling op basis van veelvoorkomende Nederlandse trefwoorden
 * wanneer de gebruiker zelf een los ingrediënt toevoegt.
 */
function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchCatalogSection(
  norm: string,
  catalog?: PantryCatalogIndex
): SupermarketSection | null {
  if (!catalog || !norm) return null;

  const exactId = catalog.aliasToId.get(norm);
  if (exactId) {
    return catalog.byId.get(exactId)?.afdeling ?? null;
  }

  // Woordgrens-match tegen bekende producten in de eigen voorraad-/receptencatalogus
  // (langste match wint, zodat bijv. "kippenbouillon" niet wint op "kip").
  let bestSection: SupermarketSection | null = null;
  let bestLength = 0;

  for (const [alias, id] of catalog.aliasToId.entries()) {
    if (alias.length < 3 || alias.length <= bestLength) continue;
    const regex = new RegExp(`(?:^|[\\s,./(+-])${escapeRegex(alias)}(?:$|[\\s,./)+-])`, 'i');
    if (regex.test(norm)) {
      const entry = catalog.byId.get(id);
      if (entry) {
        bestSection = entry.afdeling;
        bestLength = alias.length;
      }
    }
  }

  return bestSection;
}

export function guessSupermarketSection(
  label: string,
  catalog?: PantryCatalogIndex
): SupermarketSection {
  const norm = normalizeIngredientName(label);

  const catalogHit = matchCatalogSection(norm, catalog);
  if (catalogHit) {
    return catalogHit;
  }

  if (/(diepvries|bevroren|\bijs\b|ijsje|roomijs|kroketten|bitterballen|friet)/.test(norm)) {
    return 'Diepvries';
  }
  if (
    /(bouillon|pindakaas|ketjap|sojasaus|kruiden|specerij|pasta|rijst|noedels|olie|azijn|saus|ketchup|mayonaise|mosterd|\bhoning\b|\bsuiker\b|\bbloem\b|meel|koffie|\bthee\b|cola|limonade|\bbier\b|\bwijn\b|appelsap|sinaasappelsap|\bsap\b|chips|nootjes|chocola)/.test(
      norm
    )
  ) {
    return 'Kruidenierswaren';
  }
  if (
    /(kip|gehakt|worst|spek|\bham\b|beenham|achterham|bief|varken|rund|kalf|\blam\b|lamsvlees|bacon|shoarma|chorizo|kalkoen|eend|salami|lever|slavink|hamburger|rosbief|kipfilet|filet americain)/.test(
      norm
    )
  ) {
    return 'Vleeswaren & Gevogelte';
  }
  if (/(zalm|\bvis\b|visstick|tonijn|garnaal|garnalen|kabeljauw|makreel|haring|mossel|tofu|tempeh|vega|falafel|hummus)/.test(norm)) {
    return 'Vis & Vega';
  }
  if (
    /(kaas|room|melk|yoghurt|kwark|boter|\b(ei|eieren)\b|deeg|crème|creme|mascarpone|ricotta|feta|mozzarella|cheddar|parmezaan|\bvla\b|kefir|zuivel|skyr|margarine)/.test(
      norm
    )
  ) {
    return 'Zuivel & Koeling';
  }
  if (/(brood|bollen|bolletje|pistolet|baguette|ciabatta|wrap|tortilla|naan|pita|croissant|afbak|beschuit|cracker|krentenbol|eierkoek)/.test(norm)) {
    return 'Bakkerij';
  }
  if (
    /(\b(ui|uien)\b|sjalot|knoflook|paprika|tomaat|tomaten|komkommer|\bsla\b|kropsla|ijsbergsla|rucola|veldsla|spinazie|broccoli|bloemkool|wortel|peen|prei|aardappel|krieltjes|champignon|paddenstoel|courgette|aubergine|avocado|citroen|limoen|sinaasappel|mandarijn|appel|peer|banaan|bananen|aardbei|druiven|framboos|bosbes|blauwe bes|mango|kiwi|meloen|fruit|gember|peterselie|koriander|basilicum|munt|dille|bieslook|selderij|boontjes|sperzie|spruitjes|witlof|andijvie|boerenkool|pompoen|pastinaak|radijs|spitskool|rode kool|witte kool)/.test(
      norm
    )
  ) {
    return 'Vers (Groente & Fruit)';
  }
  return 'Kruidenierswaren';
}

export function getDefaultPantryStorageState(): PantryStorageState {
  return {
    version: 1,
    addedIds: [],
    removedDefaultIds: [],
    customItems: [],
  };
}

function parseTimestampMap(raw: unknown): Record<string, string> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const entries = Object.entries(raw as Record<string, unknown>);
  const out: Record<string, string> = {};
  let count = 0;
  for (const [key, value] of entries) {
    if (
      typeof key === 'string' &&
      key.length > 0 &&
      typeof value === 'string' &&
      value.length > 0
    ) {
      out[key] = value;
      count++;
    }
  }
  return count > 0 ? out : undefined;
}

export function parsePantryStorageState(raw: unknown): PantryStorageState {
  const fallback = getDefaultPantryStorageState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return fallback;
  }

  const parsed = raw as Record<string, unknown>;

  const addedIds = Array.isArray(parsed.addedIds)
    ? parsed.addedIds.filter((x): x is string => typeof x === 'string' && x.length > 0)
    : [];
  const removedDefaultIds = Array.isArray(parsed.removedDefaultIds)
    ? parsed.removedDefaultIds.filter(
        (x): x is string => typeof x === 'string' && x.length > 0
      )
    : [];

  const validSections = new Set<string>(SUPERMARKET_SECTIONS);
  const customItems: CustomPantryItem[] = [];
  if (Array.isArray(parsed.customItems)) {
    const seenCustomIds = new Set<string>();
    for (const entry of parsed.customItems) {
      if (!entry || typeof entry !== 'object') continue;
      const rec = entry as Record<string, unknown>;
      if (
        typeof rec.id === 'string' &&
        rec.id.length > 0 &&
        !seenCustomIds.has(rec.id) &&
        typeof rec.label === 'string' &&
        rec.label.trim().length > 0 &&
        typeof rec.afdeling === 'string' &&
        validSections.has(rec.afdeling)
      ) {
        seenCustomIds.add(rec.id);
        customItems.push({
          id: rec.id,
          label: rec.label.trim(),
          afdeling: rec.afdeling as SupermarketSection,
        });
      }
    }
  }

  const state: PantryStorageState = {
    version: 1,
    addedIds: Array.from(new Set(addedIds)),
    removedDefaultIds: Array.from(new Set(removedDefaultIds)),
    customItems,
  };

  if (typeof parsed.updatedAt === 'string' && parsed.updatedAt.length > 0) {
    state.updatedAt = parsed.updatedAt;
  }

  const itemUpdatedAt = parseTimestampMap(parsed.itemUpdatedAt);
  if (itemUpdatedAt) {
    state.itemUpdatedAt = itemUpdatedAt;
  }

  const deletedCustomIds = parseTimestampMap(parsed.deletedCustomIds);
  if (deletedCustomIds) {
    state.deletedCustomIds = deletedCustomIds;
  }

  return state;
}

export function loadPantryStorageState(): PantryStorageState {
  const fallback = getDefaultPantryStorageState();
  try {
    const raw = window.localStorage.getItem(PANTRY_STORAGE_KEY);
    if (!raw) return fallback;
    return parsePantryStorageState(JSON.parse(raw));
  } catch {
    return fallback;
  }
}

export function savePantryStorageState(state: PantryStorageState): void {
  try {
    window.localStorage.setItem(PANTRY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Negeer opslagfouten (bijv. privémodus of quota)
  }
}

export interface PantryCatalogIndex {
  items: PantryCatalogItem[];
  byId: Map<string, PantryCatalogItem>;
  aliasToId: Map<string, string>;
}

/**
 * Bouwt de volledige voorraadcatalogus uit:
 * 1. De gecureerde BASE_PANTRY_CATALOG (22 standaardproducten + uitgebreide vlees/zuivel/vers/kruiden-lijst)
 * 2. Eventuele extra ingrediënten uit `recipes` die nog niet op een alias matchen (toekomstbestendig!)
 * 3. Zelf toegevoegde custom items van de gebruiker
 */
export function buildPantryCatalogIndex(
  recipes: Recipe[],
  customItems: CustomPantryItem[] = []
): PantryCatalogIndex {
  const items: PantryCatalogItem[] = [];
  const byId = new Map<string, PantryCatalogItem>();
  const aliasToId = new Map<string, string>();

  const registerItem = (entry: PantryCatalogItem) => {
    items.push(entry);
    byId.set(entry.id, entry);
    aliasToId.set(normalizeIngredientName(entry.label), entry.id);
    for (const alias of entry.aliases) {
      const norm = normalizeIngredientName(alias);
      if (norm && !aliasToId.has(norm)) {
        aliasToId.set(norm, entry.id);
      }
    }
  };

  for (const base of BASE_PANTRY_CATALOG) {
    registerItem(base);
  }

  // Verrijk automatisch met eventuele ongematchte ingrediënten uit recepten én hun varianten
  for (const recipe of recipes) {
    const grocerySources = [
      recipe.boodschappen,
      ...(recipe.varianten?.opties.map((opt) => opt.boodschappen) ?? []),
    ];
    for (const groups of grocerySources) {
      for (const group of groups) {
        for (const item of group.items) {
          const norm = normalizeIngredientName(item.name);
          if (
            !norm ||
            TAP_WATER_NAMES.has(norm) ||
            SALT_AND_PEPPER_NAMES.has(norm) ||
            Boolean(ANY_OF_PANTRY_RULES[norm])
          ) {
            continue;
          }
          if (aliasToId.has(norm)) continue;

          const dynamicId = `recipe:${slugifyPantryLabel(norm)}`;
          if (byId.has(dynamicId)) {
            aliasToId.set(norm, dynamicId);
            continue;
          }

          registerItem({
            id: dynamicId,
            label: capitalizeFirst(item.name),
            afdeling: group.afdeling,
            defaultInPantry: item.inVoorraad,
            aliases: [norm],
            estimatedPackPrice: SECTION_DEFAULT_PRICES[group.afdeling] ?? 1.75,
          });
        }
      }
    }
  }

  // Voeg zelf toegevoegde losse items toe
  for (const custom of customItems) {
    if (byId.has(custom.id)) continue;
    const norm = normalizeIngredientName(custom.label);
    registerItem({
      id: custom.id,
      label: custom.label,
      afdeling: custom.afdeling,
      defaultInPantry: false,
      aliases: norm ? [norm] : [],
      estimatedPackPrice: SECTION_DEFAULT_PRICES[custom.afdeling] ?? 1.75,
      isCustom: true,
    });
  }

  return { items, byId, aliasToId };
}

/**
 * Berekent de actuele verzameling van actieve voorraad-ID's op basis van catalogus + gebruikersdelta.
 */
export function computeActivePantryIds(
  catalog: PantryCatalogIndex,
  storage: PantryStorageState
): Set<string> {
  const removed = new Set(storage.removedDefaultIds);
  const active = new Set<string>();

  for (const item of catalog.items) {
    if (item.defaultInPantry && !removed.has(item.id)) {
      active.add(item.id);
    }
  }

  for (const addedId of storage.addedIds) {
    if (catalog.byId.has(addedId)) {
      active.add(addedId);
    }
  }

  return active;
}

export function isPantryAtDefaults(storage: PantryStorageState): boolean {
  return (
    storage.addedIds.length === 0 &&
    storage.removedDefaultIds.length === 0
  );
}

/**
 * Koppelt een los recept-ingrediënt aan de persoonlijke voorraadkast.
 */
export function resolveGroceryItemPantry(
  item: Pick<GroceryItem, 'name' | 'inVoorraad'>,
  afdeling: SupermarketSection,
  catalog: PantryCatalogIndex,
  activePantryIds: ReadonlySet<string>
): PantryItemResolution {
  const norm = normalizeIngredientName(item.name);

  if (TAP_WATER_NAMES.has(norm)) {
    return {
      isInPantry: true,
      pantryIds: [],
      alwaysAvailable: true,
      estimatedPackPrice: 0,
    };
  }

  if (SALT_AND_PEPPER_NAMES.has(norm)) {
    const hasSalt = activePantryIds.has('zout');
    const hasPepper = activePantryIds.has('zwarte-peper');
    return {
      isInPantry: hasSalt && hasPepper,
      pantryIds: ['zout', 'zwarte-peper'],
      alwaysAvailable: false,
      estimatedPackPrice:
        (!hasSalt ? catalog.byId.get('zout')?.estimatedPackPrice ?? 1.0 : 0) +
        (!hasPepper ? catalog.byId.get('zwarte-peper')?.estimatedPackPrice ?? 2.0 : 0) ||
        1.5,
    };
  }

  const anyOfIds = ANY_OF_PANTRY_RULES[norm];
  if (anyOfIds && anyOfIds.length > 0) {
    const isInPantry = anyOfIds.some((id) => activePantryIds.has(id));
    const prices = anyOfIds.map(
      (id) => catalog.byId.get(id)?.estimatedPackPrice ?? SECTION_DEFAULT_PRICES[afdeling] ?? 2.0
    );
    return {
      isInPantry,
      pantryIds: anyOfIds,
      alwaysAvailable: false,
      estimatedPackPrice: Math.min(...prices),
    };
  }

  const matchedId = catalog.aliasToId.get(norm);
  if (matchedId) {
    const entry = catalog.byId.get(matchedId)!;
    return {
      isInPantry: activePantryIds.has(matchedId),
      pantryIds: [matchedId],
      alwaysAvailable: false,
      estimatedPackPrice: entry.estimatedPackPrice,
    };
  }

  return {
    isInPantry: item.inVoorraad,
    pantryIds: [],
    alwaysAvailable: false,
    estimatedPackPrice: SECTION_DEFAULT_PRICES[afdeling] ?? 1.75,
  };
}

/**
 * Verzamelt alle unieke voorraad-ID's die voorkomen in één of meer recepten (voor "Dit recept" filterchip).
 */
export function getRecipePantryIds(
  recipes: Recipe[],
  catalog: PantryCatalogIndex,
  activePantryIds: ReadonlySet<string>
): string[] {
  const ids = new Set<string>();
  for (const recipe of recipes) {
    for (const group of recipe.boodschappen) {
      for (const item of group.items) {
        const res = resolveGroceryItemPantry(item, group.afdeling, catalog, activePantryIds);
        for (const id of res.pantryIds) {
          ids.add(id);
        }
      }
    }
  }
  return Array.from(ids);
}

function roundToQuarterEuro(value: number): number {
  if (value <= 0) return 0;
  return Math.max(0.25, Math.round(value * 4) / 4);
}

/**
 * Berekent eerlijke, gewogen dynamische extra kosten en te-halen tellers voor één of meer recepten.
 * - Bij standaard voorraad (22 items aan) en geen vinkjes -> 100% exact de recept `extraKostenSchatting`.
 * - Bij extra items in voorraad (of eenmalig afgevinkt op recept) -> proportionele daling op basis van NL-verpakkingsprijzen.
 * - Bij 0 nog te halen -> exact € 0,00.
 * - Bij uitgezet standaardproduct (bijv. eieren op) -> realistische winkelverpakking erbij (1x per uniek product).
 */
export function calculateDynamicMealCost(
  recipes: Recipe[],
  catalog: PantryCatalogIndex,
  activePantryIds: ReadonlySet<string>,
  checkedItemPredicate?: (
    afdeling: SupermarketSection,
    item: GroceryItem
  ) => boolean
): RecipePantrySummary {
  const baseCost =
    Math.round(
      recipes.reduce((sum, r) => sum + r.extraKostenSchatting, 0) * 100
    ) / 100;

  let totalCount = 0;
  let pantryCount = 0;
  let toBuyCount = 0;
  let checkedToBuyCount = 0;
  let remainingFromBaseSum = 0;
  let allBaseItemsStillUncovered = true;

  // Ontdubbel ontbrekende standaardproducten over het hele gerecht zodat bijv. eieren maar 1x worden bijgeteld
  const missingDefaultPrices = new Map<string, number>();

  for (const recipe of recipes) {
    let recipeBaseToBuyWeight = 0;
    let recipeRemainingWeight = 0;

    for (const group of recipe.boodschappen) {
      for (const item of group.items) {
        totalCount++;
        const resolved = resolveGroceryItemPantry(
          item,
          group.afdeling,
          catalog,
          activePantryIds
        );

        const isChecked = checkedItemPredicate
          ? checkedItemPredicate(group.afdeling, item)
          : false;

        if (resolved.isInPantry) {
          pantryCount++;
        } else if (isChecked) {
          checkedToBuyCount++;
        } else {
          toBuyCount++;
        }

        const isCovered = resolved.isInPantry || isChecked;

        if (!item.inVoorraad) {
          // Oorspronkelijk een te-kopen ingrediënt
          recipeBaseToBuyWeight += resolved.estimatedPackPrice;
          if (!isCovered) {
            recipeRemainingWeight += resolved.estimatedPackPrice;
          } else {
            allBaseItemsStillUncovered = false;
          }
        } else if (!isCovered && !resolved.alwaysAvailable) {
          // Oorspronkelijk standaard op voorraad, maar gebruiker heeft dit uitgezet én niet afgevinkt
          if (resolved.pantryIds.length > 0) {
            for (const pid of resolved.pantryIds) {
              if (!activePantryIds.has(pid) && !missingDefaultPrices.has(pid)) {
                const entry = catalog.byId.get(pid);
                missingDefaultPrices.set(
                  pid,
                  entry?.estimatedPackPrice ?? resolved.estimatedPackPrice
                );
              }
            }
          } else {
            const fallbackKey = `${group.afdeling}::${normalizeIngredientName(item.name)}`;
            if (!missingDefaultPrices.has(fallbackKey)) {
              missingDefaultPrices.set(fallbackKey, resolved.estimatedPackPrice);
            }
          }
        }
      }
    }

    if (recipeBaseToBuyWeight <= 0 || recipeRemainingWeight <= 0) {
      remainingFromBaseSum += 0;
    } else if (recipeRemainingWeight >= recipeBaseToBuyWeight) {
      remainingFromBaseSum += recipe.extraKostenSchatting;
    } else {
      remainingFromBaseSum +=
        recipe.extraKostenSchatting *
        (recipeRemainingWeight / recipeBaseToBuyWeight);
    }
  }

  let addedFromMissingDefaults = 0;
  for (const price of missingDefaultPrices.values()) {
    addedFromMissingDefaults += price;
  }

  let estimatedCost: number;
  if (toBuyCount === 0) {
    estimatedCost = 0;
  } else if (allBaseItemsStillUncovered && addedFromMissingDefaults === 0) {
    estimatedCost = baseCost;
  } else {
    estimatedCost = roundToQuarterEuro(
      remainingFromBaseSum + addedFromMissingDefaults
    );
  }

  return {
    totalCount,
    pantryCount,
    toBuyCount,
    checkedToBuyCount,
    baseCost,
    estimatedCost,
    isAdjusted: Math.abs(estimatedCost - baseCost) >= 0.01,
  };
}

/**
 * Normaliseert `inVoorraad` per ingrediënt naar de 22 vaste standaard-voorraadproducten
 * (zodat recepten die vanuit de Kookcoach of een actuele koelkastvoorraad zijn gemaakt
 * altijd consistent in `data/recepten/` en `pantry.test.ts` passen).
 * Past `extraKostenSchatting` alleen aan wanneer items van onterecht `inVoorraad: true`
 * naar `false` verhuizen (of naar `0` wanneer alle ingrediënten standaard op voorraad staan).
 */
export function normalizeRecipeStandardPantry(recipe: Recipe): Recipe {
  const catalog = buildPantryCatalogIndex([recipe], []);
  const defaultActive = new Set<string>(DEFAULT_PANTRY_IDS);

  const normalizeBlock = (
    boodschappen: GroceryGroup[],
    currentExtraCost: number
  ): {
    boodschappen: GroceryGroup[];
    extraKostenSchatting: number;
    changed: boolean;
  } => {
    let anyChanged = false;
    let toBuyCount = 0;
    const promotedPrices = new Map<string, number>();
    const allToBuyPrices = new Map<string, number>();

    const nextGroups: GroceryGroup[] = boodschappen.map((group) => ({
      ...group,
      items: group.items.map((item) => {
        const resolved = resolveGroceryItemPantry(
          item,
          group.afdeling,
          catalog,
          defaultActive
        );
        const canonicalInPantry = resolved.isInPantry;
        if (!canonicalInPantry) {
          toBuyCount++;
          const priceKey =
            resolved.pantryIds[0] ??
            `${group.afdeling}::${normalizeIngredientName(item.name)}`;
          if (!allToBuyPrices.has(priceKey)) {
            allToBuyPrices.set(priceKey, resolved.estimatedPackPrice);
          }
          if (item.inVoorraad && !promotedPrices.has(priceKey)) {
            promotedPrices.set(priceKey, resolved.estimatedPackPrice);
          }
        }
        if (item.inVoorraad !== canonicalInPantry) {
          anyChanged = true;
          return { ...item, inVoorraad: canonicalInPantry };
        }
        return item;
      }),
    }));

    let nextCost = currentExtraCost;
    if (toBuyCount === 0) {
      if (nextCost !== 0) {
        nextCost = 0;
        anyChanged = true;
      }
    } else if (promotedPrices.size > 0) {
      let added = 0;
      for (const p of promotedPrices.values()) added += p;
      nextCost = roundToQuarterEuro(Math.max(0, currentExtraCost) + added);
      anyChanged = true;
    } else if (nextCost <= 0 && allToBuyPrices.size > 0) {
      let total = 0;
      for (const p of allToBuyPrices.values()) total += p;
      nextCost = roundToQuarterEuro(total);
      anyChanged = true;
    }

    return {
      boodschappen: nextGroups,
      extraKostenSchatting: nextCost,
      changed: anyChanged,
    };
  };

  const mainNorm = normalizeBlock(recipe.boodschappen, recipe.extraKostenSchatting);
  let variantChanged = false;
  const nextVarianten = recipe.varianten
    ? {
        ...recipe.varianten,
        opties: recipe.varianten.opties.map((opt) => {
          const optNorm = normalizeBlock(opt.boodschappen, opt.extraKostenSchatting);
          if (!optNorm.changed) return opt;
          variantChanged = true;
          return {
            ...opt,
            boodschappen: optNorm.boodschappen,
            extraKostenSchatting: optNorm.extraKostenSchatting,
          };
        }),
      }
    : undefined;

  if (!mainNorm.changed && !variantChanged) {
    return recipe;
  }

  return {
    ...recipe,
    boodschappen: mainNorm.boodschappen,
    extraKostenSchatting: mainNorm.extraKostenSchatting,
    ...(nextVarianten ? { varianten: nextVarianten } : {}),
  };
}

// --- Batch-mutaties, Gist-sync-veilige undo en post-cook checklist ---

export interface PantryBatchUpdateInput {
  turnOnIds?: string[];
  turnOffIds?: string[];
  newCustomItems?: Array<{ label: string; afdeling: SupermarketSection }>;
}

export interface PantryBatchUpdateResult {
  state: PantryStorageState;
  changedOnIds: string[];
  changedOffIds: string[];
  addedCustomIds: string[];
  affectedIds: string[];
}

/**
 * Past meerdere aan/uit-wijzigingen en eventuele nieuwe eigen voorraaditems atomisch toe
 * met één gedeelde timestamp in `itemUpdatedAt` voor conflictloze GitHub Gist-sync.
 */
export function applyPantryBatchUpdateState(
  prev: PantryStorageState,
  catalog: PantryCatalogIndex,
  input: PantryBatchUpdateInput,
  nowIso: string = new Date().toISOString()
): PantryBatchUpdateResult {
  const addedSet = new Set(prev.addedIds);
  const removedSet = new Set(prev.removedDefaultIds);
  const nextCustomItems = [...prev.customItems];
  const existingCustomById = new Map(prev.customItems.map((c) => [c.id, c]));
  const nextItemUpdatedAt: Record<string, string> = { ...(prev.itemUpdatedAt ?? {}) };
  const nextDeletedCustomIds: Record<string, string> = {
    ...(prev.deletedCustomIds ?? {}),
  };

  const turnOnQueue = new Set<string>(input.turnOnIds ?? []);
  const turnOffSet = new Set<string>(input.turnOffIds ?? []);
  const changedOnIds: string[] = [];
  const changedOffIds: string[] = [];
  const addedCustomIds: string[] = [];
  const affectedSet = new Set<string>();

  // 1. Nieuwe eigen items verwerken (als ze al in catalogus zitten, zet dat bestaande item aan)
  for (const rawCustom of input.newCustomItems ?? []) {
    const trimmed = rawCustom.label.trim();
    if (!trimmed) continue;
    const norm = normalizeIngredientName(trimmed);
    const existingCatalogId = catalog.aliasToId.get(norm);
    if (existingCatalogId) {
      turnOffSet.delete(existingCatalogId);
      turnOnQueue.add(existingCatalogId);
      continue;
    }

    const customId = `custom:${slugifyPantryLabel(trimmed)}`;
    if (!existingCustomById.has(customId)) {
      const formattedLabel = capitalizeFirst(trimmed);
      const created: CustomPantryItem = {
        id: customId,
        label: formattedLabel,
        afdeling: rawCustom.afdeling,
      };
      nextCustomItems.push(created);
      existingCustomById.set(customId, created);
      addedCustomIds.push(customId);
    }

    if (!addedSet.has(customId)) {
      addedSet.add(customId);
      if (!changedOnIds.includes(customId)) {
        changedOnIds.push(customId);
      }
    }
    delete nextDeletedCustomIds[customId];
    nextItemUpdatedAt[customId] = nowIso;
    affectedSet.add(customId);
  }

  // 2. Bestaande items AAN zetten
  for (const itemId of turnOnQueue) {
    if (turnOffSet.has(itemId)) continue;
    const entry = catalog.byId.get(itemId);
    if (!entry) continue;

    if (entry.defaultInPantry) {
      if (removedSet.has(itemId)) {
        removedSet.delete(itemId);
        changedOnIds.push(itemId);
        nextItemUpdatedAt[itemId] = nowIso;
        affectedSet.add(itemId);
      }
    } else if (!addedSet.has(itemId)) {
      addedSet.add(itemId);
      changedOnIds.push(itemId);
      nextItemUpdatedAt[itemId] = nowIso;
      affectedSet.add(itemId);
    }
  }

  // 3. Bestaande items UIT zetten
  for (const itemId of turnOffSet) {
    const entry = catalog.byId.get(itemId);
    if (!entry) continue;

    if (entry.defaultInPantry) {
      if (!removedSet.has(itemId)) {
        removedSet.add(itemId);
        changedOffIds.push(itemId);
        nextItemUpdatedAt[itemId] = nowIso;
        affectedSet.add(itemId);
      }
    } else if (addedSet.has(itemId)) {
      addedSet.delete(itemId);
      changedOffIds.push(itemId);
      nextItemUpdatedAt[itemId] = nowIso;
      affectedSet.add(itemId);
    }
  }

  const affectedIds = Array.from(affectedSet);
  if (affectedIds.length === 0) {
    return {
      state: prev,
      changedOnIds: [],
      changedOffIds: [],
      addedCustomIds: [],
      affectedIds: [],
    };
  }

  const nextState: PantryStorageState = {
    version: 1,
    addedIds: Array.from(addedSet),
    removedDefaultIds: Array.from(removedSet),
    customItems: nextCustomItems,
    updatedAt: nowIso,
    itemUpdatedAt: nextItemUpdatedAt,
    ...(Object.keys(nextDeletedCustomIds).length > 0
      ? { deletedCustomIds: nextDeletedCustomIds }
      : {}),
  };

  return {
    state: nextState,
    changedOnIds,
    changedOffIds,
    addedCustomIds,
    affectedIds,
  };
}

/**
 * Herstelt de geraakte voorraad-ID's uit een eerdere snapshot met een verse timestamp
 * (incl. tombstones voor nieuw aangemaakte custom items) zodat GitHub Gist-sync de undo nooit overschrijft.
 */
export function restorePantrySnapshotState(
  current: PantryStorageState,
  snapshot: PantryStorageState,
  affectedIds: readonly string[],
  nowIso: string = new Date().toISOString()
): PantryStorageState {
  if (affectedIds.length === 0) return current;

  const snapshotAdded = new Set(snapshot.addedIds);
  const snapshotRemoved = new Set(snapshot.removedDefaultIds);
  const snapshotCustomById = new Map(snapshot.customItems.map((c) => [c.id, c]));

  const nextAdded = new Set(current.addedIds);
  const nextRemoved = new Set(current.removedDefaultIds);
  const nextCustomById = new Map(current.customItems.map((c) => [c.id, c]));
  const nextItemUpdatedAt: Record<string, string> = {
    ...(current.itemUpdatedAt ?? {}),
  };
  const nextDeletedCustomIds: Record<string, string> = {
    ...(current.deletedCustomIds ?? {}),
  };

  for (const id of affectedIds) {
    if (snapshotAdded.has(id)) {
      nextAdded.add(id);
    } else {
      nextAdded.delete(id);
    }

    if (snapshotRemoved.has(id)) {
      nextRemoved.add(id);
    } else {
      nextRemoved.delete(id);
    }

    const hadCustom = snapshotCustomById.get(id);
    if (hadCustom) {
      nextCustomById.set(id, hadCustom);
      delete nextDeletedCustomIds[id];
    } else if (nextCustomById.has(id)) {
      nextCustomById.delete(id);
      nextDeletedCustomIds[id] = nowIso;
    }

    nextItemUpdatedAt[id] = nowIso;
  }

  return {
    version: 1,
    addedIds: Array.from(nextAdded),
    removedDefaultIds: Array.from(nextRemoved),
    customItems: Array.from(nextCustomById.values()),
    updatedAt: nowIso,
    itemUpdatedAt: nextItemUpdatedAt,
    ...(Object.keys(nextDeletedCustomIds).length > 0
      ? { deletedCustomIds: nextDeletedCustomIds }
      : {}),
  };
}

/**
 * Verse/gekoelde basisproducten uit de 22 standaarditems die sneller op gaan bij het koken
 * dan houdbare kruiden, olie of bloem.
 */
const PERISHABLE_DEFAULT_PANTRY_IDS = new Set([
  'uien',
  'knoflook',
  'eieren',
  'melk',
  'roomboter',
]);

const POST_COOK_SECTION_PRIORITY: Record<SupermarketSection, number> = {
  'Vleeswaren & Gevogelte': 1,
  'Vis & Vega': 2,
  'Vers (Groente & Fruit)': 3,
  'Zuivel & Koeling': 4,
  Bakkerij: 5,
  Diepvries: 6,
  Kruidenierswaren: 7,
};

const POST_COOK_UNIT_ORDER: Record<string, number> = {
  gram: 1,
  ml: 2,
  stuks: 3,
  el: 4,
  tl: 5,
};

function normalizePostCookUnit(unit: string | null): string {
  const clean = (unit ?? '').trim().toLowerCase();
  if (!clean || clean === 'stuk' || clean === 'stuks') return 'stuks';
  if (clean === 'gr' || clean === 'g' || clean === 'gram') return 'gram';
  return clean;
}

function formatPostCookQuantity(unitSums: Map<string, number>): string | null {
  if (unitSums.size === 0) return null;
  const ordered = Array.from(unitSums.entries()).sort((a, b) => {
    const rankA = POST_COOK_UNIT_ORDER[a[0]] ?? 50;
    const rankB = POST_COOK_UNIT_ORDER[b[0]] ?? 50;
    if (rankA !== rankB) return rankA - rankB;
    return a[0].localeCompare(b[0]);
  });

  const parts: string[] = [];
  for (const [unitKey, rawSum] of ordered) {
    if (rawSum <= 0) continue;
    const rounded = roundCulinaryAmount(rawSum, unitKey);
    const numText = formatAmount(rounded);
    const unitLabel = formatUnitForAmount(unitKey, rounded);
    parts.push(unitLabel ? `${numText} ${unitLabel}` : numText);
  }
  return parts.length > 0 ? parts.join(' + ') : null;
}

export interface PostCookPantryItem {
  pantryId: string;
  label: string;
  afdeling: SupermarketSection;
  isDefaultPantry: boolean;
  isPerishablePriority: boolean;
  /** Geschaalde verbruikte hoeveelheid als geheugensteun (bijv. "2 stuks", "500 gram"), of null */
  usedQuantityText: string | null;
  /** True wanneer het product uit een OF-keuze komt (bijv. "Olie of boter") */
  isChoiceOption: boolean;
  isCurrentlyInPantry: boolean;
}

export interface PostCookPantryChecklist {
  /** Vers, vlees, zuivel & niet-basisproducten die nu op voorraad staan (snelst op) */
  perishableOrNonDefault: PostCookPantryItem[];
  /** Overige houdbare basisproducten (kruiden, olie, bloem, sauzen) die nu op voorraad staan */
  pantryStaples: PostCookPantryItem[];
  /** Alle gebruikte producten die nu in je voorraadkast staan */
  inPantryItems: PostCookPantryItem[];
  /** Gebruikte producten die nu NIET op voorraad staan ("iets van overgehouden?") */
  notInPantryItems: PostCookPantryItem[];
}

/**
 * Bouwt de post-cook checklist voor één recept of een samengestelde maaltijd (incl. variant & erbij).
 * Ontdubbelt per uniek voorraad-ID, schaalt gebruikte hoeveelheden op basis van `personen`,
 * sluit kraanwater uit en splitst OF-keuzes uit naar echte individuele voorraadproducten.
 */
export function buildPostCookPantryChecklist(
  recipes: Recipe[],
  personen: number,
  catalog: PantryCatalogIndex,
  activePantryIds: ReadonlySet<string>
): PostCookPantryChecklist {
  interface RawPostCookBucket {
    pantryId: string;
    unitSums: Map<string, number>;
    onlyChoice: boolean;
  }

  const buckets = new Map<string, RawPostCookBucket>();

  for (const recipe of recipes) {
    const scaleFactor =
      recipe.basisPersonen > 0 ? personen / recipe.basisPersonen : 1;

    for (const group of recipe.boodschappen) {
      for (const item of group.items) {
        const res = resolveGroceryItemPantry(
          item,
          group.afdeling,
          catalog,
          activePantryIds
        );
        if (res.alwaysAvailable || res.pantryIds.length === 0) continue;

        const norm = normalizeIngredientName(item.name);
        const isChoiceOption =
          res.pantryIds.length > 1 && !SALT_AND_PEPPER_NAMES.has(norm);

        for (const pid of res.pantryIds) {
          let bucket = buckets.get(pid);
          if (!bucket) {
            bucket = {
              pantryId: pid,
              unitSums: new Map<string, number>(),
              onlyChoice: isChoiceOption,
            };
            buckets.set(pid, bucket);
          } else if (!isChoiceOption) {
            bucket.onlyChoice = false;
          }

          if (!isChoiceOption && item.scalable && item.amount !== null) {
            const unitKey = normalizePostCookUnit(item.unit);
            const scaled = item.amount * scaleFactor;
            bucket.unitSums.set(
              unitKey,
              (bucket.unitSums.get(unitKey) ?? 0) + scaled
            );
          }
        }
      }
    }
  }

  const perishableOrNonDefault: PostCookPantryItem[] = [];
  const pantryStaples: PostCookPantryItem[] = [];
  const notInPantryItems: PostCookPantryItem[] = [];

  for (const bucket of buckets.values()) {
    const entry = catalog.byId.get(bucket.pantryId);
    if (!entry) continue;

    const isCurrentlyInPantry = activePantryIds.has(entry.id);
    const isPerishablePriority =
      !entry.defaultInPantry || PERISHABLE_DEFAULT_PANTRY_IDS.has(entry.id);

    const checklistItem: PostCookPantryItem = {
      pantryId: entry.id,
      label: entry.label,
      afdeling: entry.afdeling,
      isDefaultPantry: entry.defaultInPantry,
      isPerishablePriority,
      usedQuantityText: formatPostCookQuantity(bucket.unitSums),
      isChoiceOption: bucket.onlyChoice,
      isCurrentlyInPantry,
    };

    if (!isCurrentlyInPantry) {
      notInPantryItems.push(checklistItem);
    } else if (isPerishablePriority) {
      perishableOrNonDefault.push(checklistItem);
    } else {
      pantryStaples.push(checklistItem);
    }
  }

  const sortPostCook = (a: PostCookPantryItem, b: PostCookPantryItem) => {
    // Niet-basis eerst binnen Groep 1, dan vers/vlees/zuivel afdelingsvolgorde, dan alfabetisch
    if (a.isDefaultPantry !== b.isDefaultPantry) {
      return a.isDefaultPantry ? 1 : -1;
    }
    const secDiff =
      (POST_COOK_SECTION_PRIORITY[a.afdeling] ?? 99) -
      (POST_COOK_SECTION_PRIORITY[b.afdeling] ?? 99);
    if (secDiff !== 0) return secDiff;
    return a.label.localeCompare(b.label, 'nl');
  };

  perishableOrNonDefault.sort(sortPostCook);
  pantryStaples.sort(sortPostCook);
  notInPantryItems.sort(sortPostCook);

  return {
    perishableOrNonDefault,
    pantryStaples,
    inPantryItems: [...perishableOrNonDefault, ...pantryStaples],
    notInPantryItems,
  };
}
