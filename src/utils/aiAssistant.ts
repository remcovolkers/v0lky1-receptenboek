import {
  EFFORT_LEVELS,
  EffortLevel,
  GroceryGroup,
  GroceryItem,
  LEGACY_CATEGORY_MAP,
  MAX_CUISINES_PER_RECIPE,
  PrepMoment,
  PreparationStep,
  RECIPE_CATEGORIES,
  RECIPE_CUISINES,
  Recipe,
  RecipeCategory,
  RecipeCuisine,
  RecipeRole,
  SUPERMARKET_SECTIONS,
  SupermarketSection,
} from '../types/recipe';
import { CookingAssistantContext } from './cookingContext';
import { slugifyRecipeTitle } from './customRecipes';
import { normalizeRecipeStandardPantry } from './pantry';
import {
  normalizeKeukens,
  RecipePatchOperation,
  RecipeProposal,
} from './recipeOverrides';

export const AI_CONFIG_STORAGE_KEY = 'receptenboek:v1:ai-config';
export const GEMINI_INTERACTIONS_URL =
  'https://generativelanguage.googleapis.com/v1/interactions';
export const GEMINI_AI_STUDIO_KEYS_URL = 'https://aistudio.google.com/api-keys';
export const GOOGLE_CLOUD_CREDENTIALS_URL =
  'https://console.cloud.google.com/apis/credentials';

export const DEFAULT_AI_MODEL = 'gemini-helium';
export const FALLBACK_AI_MODEL = 'gemini-3.5-flash-lite';
export const AI_MODEL_OPTIONS = [
  { id: 'gemini-helium', label: 'Gemini Helium (standaard · snel)' },
  { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite (extra snel)' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen' },
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon (uitgebreid · Paid)' },
] as const;

/** Maximaal aantal berichten dat lokaal in sessionStorage per gesprek wordt bewaard (geen harde blokkade meer). */
export const MAX_CHAT_TURNS = 60;
/** Sliding window van recente berichten dat naar Gemini wordt gestuurd (altijd startend met user_input). */
export const MAX_GEMINI_CONTEXT_MESSAGES = 20;
/** Automatische schone sessie na 12 uur inactiviteit. */
export const CHAT_SESSION_MAX_AGE_MS = 12 * 60 * 60 * 1000;
export const MAX_USER_MESSAGE_LEN = 600;
export const MAX_REPLY_LEN = 1800;
export const MAX_QUICK_REPLIES = 3;
export const MAX_QUICK_REPLY_LEN = 60;
export const AI_TIMEOUT_MS = 22_000;
export const AI_FALLBACK_TIMEOUT_MS = 14_000;
export const AI_COACH_TIMEOUT_MS = 32_000;
export const AI_COACH_FALLBACK_TIMEOUT_MS = 20_000;

const MODEL_RE = /^[a-z0-9][a-z0-9._-]{1,63}$/i;
const VALID_SECTIONS = new Set<string>(SUPERMARKET_SECTIONS);
const VALID_EFFORTS = new Set<string>(EFFORT_LEVELS);
const VALID_CATEGORIES = new Set<string>(RECIPE_CATEGORIES);
const VALID_CUISINES = new Set<string>(RECIPE_CUISINES);

export interface AiAssistantConfig {
  version: 1;
  geminiApiKey: string;
  model: string;
  /** Optioneel Fine-Grained GitHub PAT met uitsluitend Contents: Write op remcovolkers/v0lky1-receptenboek. */
  repoWriteToken?: string;
}

export interface AssistantChatMessage {
  role: 'user' | 'model';
  text: string;
}

export type AiAssistantErrorCode =
  | 'not_configured'
  | 'unauthorized'
  | 'forbidden'
  | 'rate_limited'
  | 'timeout'
  | 'offline'
  | 'aborted'
  | 'unavailable';

export interface AskCookingAssistantResult {
  ok: true;
  model: string;
  reply: string;
  quickReplies: string[];
  recipeProposal: RecipeProposal | null;
}

export interface RecipeCoachContext {
  kitchenName: string;
  inPantryLabels: string[];
  existingRecipeTitles: string[];
  preferredCategory?: RecipeCategory | null;
  preferredCuisine?: RecipeCuisine | null;
  seedSearchQuery?: string | null;
}

export interface AskRecipeCoachResult {
  ok: true;
  model: string;
  reply: string;
  quickReplies: string[];
  newRecipe: Recipe | null;
}

export interface AskCookingAssistantFailure {
  ok: false;
  code: AiAssistantErrorCode;
  message: string;
  retryable: boolean;
}

/**
 * Sliding context window voor Gemini: stuurt de laatste N berichten mee en garandeert
 * dat de geschiedenis altijd met een gebruikersbericht (`user`) start.
 */
export function sliceMessagesForGemini(
  messages: AssistantChatMessage[],
  maxMessages: number = MAX_GEMINI_CONTEXT_MESSAGES
): AssistantChatMessage[] {
  if (messages.length <= maxMessages) {
    const firstUser = messages.findIndex((m) => m.role === 'user');
    return firstUser > 0 ? messages.slice(firstUser) : messages;
  }
  const sliced = messages.slice(-maxMessages);
  const firstUser = sliced.findIndex((m) => m.role === 'user');
  if (firstUser > 0) {
    return sliced.slice(firstUser);
  }
  return firstUser === 0 ? sliced : messages.slice(-1);
}

export function sanitizeModelName(raw: string | undefined | null): string {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return DEFAULT_AI_MODEL;
  }
  return MODEL_RE.test(trimmed) ? trimmed : DEFAULT_AI_MODEL;
}

export function loadAiConfig(): AiAssistantConfig | null {
  try {
    const raw = window.localStorage.getItem(AI_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const geminiApiKey =
      typeof parsed.geminiApiKey === 'string' ? parsed.geminiApiKey.trim() : '';
    const repoWriteToken =
      typeof parsed.repoWriteToken === 'string' && parsed.repoWriteToken.trim().length > 0
        ? parsed.repoWriteToken.trim()
        : undefined;
    if (!geminiApiKey && !repoWriteToken) return null;
    return {
      version: 1,
      geminiApiKey,
      model: sanitizeModelName(
        typeof parsed.model === 'string' ? parsed.model : DEFAULT_AI_MODEL
      ),
      ...(repoWriteToken ? { repoWriteToken } : {}),
    };
  } catch {
    return null;
  }
}

export function saveAiConfig(config: AiAssistantConfig): void {
  try {
    const cleanKey = config.geminiApiKey.trim();
    const cleanRepoToken = config.repoWriteToken?.trim() || undefined;
    if (!cleanKey && !cleanRepoToken) {
      window.localStorage.removeItem(AI_CONFIG_STORAGE_KEY);
      return;
    }
    const payload: AiAssistantConfig = {
      version: 1,
      geminiApiKey: cleanKey,
      model: sanitizeModelName(config.model),
      ...(cleanRepoToken ? { repoWriteToken: cleanRepoToken } : {}),
    };
    window.localStorage.setItem(AI_CONFIG_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Negeer opslagfouten in privémodus/quota
  }
}

export function clearAiConfig(): void {
  try {
    window.localStorage.removeItem(AI_CONFIG_STORAGE_KEY);
  } catch {
    // Negeer opslagfouten
  }
}

/**
 * Vlakke JSON-schema structuur voor Gemini `response_format` zodat elke response voorspelbaar blijft.
 */
export const COOKING_ASSISTANT_RESPONSE_SCHEMA = Object.freeze({
  type: 'object',
  properties: {
    reply: { type: 'string' },
    quickReplies: {
      type: 'array',
      items: { type: 'string' },
    },
    recipeProposal: {
      type: ['object', 'null'],
      properties: {
        targetRecipeId: { type: 'string' },
        targetVariantId: { type: ['string', 'null'] },
        summary: { type: 'string' },
        operations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: {
                type: 'string',
                enum: [
                  'update_ingredient',
                  'add_ingredient',
                  'remove_ingredient',
                  'update_mise',
                  'add_mise',
                  'remove_mise',
                  'update_step',
                  'add_step',
                  'remove_step',
                  'add_utensil',
                  'remove_utensil',
                  'update_meta',
                  'add_note',
                ],
              },
              matchName: { type: ['string', 'null'] },
              afdeling: { type: ['string', 'null'] },
              amount: { type: ['number', 'null'] },
              unit: { type: ['string', 'null'] },
              name: { type: ['string', 'null'] },
              note: { type: ['string', 'null'] },
              scalable: { type: ['boolean', 'null'] },
              inVoorraad: { type: ['boolean', 'null'] },
              itemNumber: { type: ['integer', 'null'] },
              text: { type: ['string', 'null'] },
              stap: { type: ['integer', 'null'] },
              titel: { type: ['string', 'null'] },
              tekst: { type: ['string', 'null'] },
              afterStap: { type: ['integer', 'null'] },
              minutenVoorServeren: { type: ['integer', 'null'] },
              matchText: { type: ['string', 'null'] },
              bereidingstijd: { type: ['string', 'null'] },
              effort: { type: ['string', 'null'] },
              extraKostenSchatting: { type: ['number', 'null'] },
              categorie: { type: ['string', 'null'] },
              keukens: {
                type: ['array', 'null'],
                items: { type: 'string' },
              },
            },
            required: ['type'],
          },
        },
      },
      required: ['targetRecipeId', 'targetVariantId', 'summary', 'operations'],
    },
  },
  required: ['reply', 'quickReplies', 'recipeProposal'],
});

export function buildCookingSystemInstruction(
  context: CookingAssistantContext
): string {
  const lines = [
    'Je bent een praktische, directe Nederlandse kookassistent in het Persoonlijk Digitaal Receptenboek.',
    'Je helpt iemand midden in de keuken op basis van het huidige recept, het gekozen aantal personen, wat al is afgevinkt en wat er in de voorraadkast ligt.',
    '',
    'STIJL & KEUKENREGELS:',
    '1. Antwoord kort en praktisch voor een telefoonscherm tijdens het koken: meestal 2 tot 5 korte zinnen, metrische eenheden (gram, ml, el, tl, °C), geen poespas.',
    '2. Gebruik de live voortgang (welke mise-en-place en stappen al afgevinkt zijn) zodat de gebruiker nooit hoeft uit te leggen waar hij is.',
    `3. Vraagt de gebruiker om een vervanger of mist hij een ingrediënt? Kijk EERST in \`inPantryLabels\` (wat nu echt op voorraad ligt in keuken "${context.kitchenName}") en noem een concrete verhouding voor het actuele aantal \`personen\`.`,
    '4. Geef altijd 2 tot 3 korte, direct bruikbare `quickReplies` (max. 45 tekens elk) voor het logische vervolg met één duim.',
    '',
    'REGELS VOOR BLIJVENDE RECEPTAANPASSINGEN (`recipeProposal`):',
    '5. Vul `recipeProposal` ALLEEN wanneer de gebruiker vraagt om iets voortaan/blijvend aan te passen in het recept of een kooktip op te slaan (anders altijd `null`).',
    '6. `targetRecipeId` moet exact overeenkomen met het `id` van een recept in `recipes[]`. `targetVariantId` is `null` voor de basisversie of het exacte `activeVariantId` van de actieve variant.',
    '7. HARDE SCHAALREGEL: Alle numerieke `amount`-waarden in `update_ingredient` en `add_ingredient` MOETEN altijd worden uitgedrukt voor `basisPersonen` van dat doelrecept (reken dus terug als `personen !== basisPersonen`).',
    '8. HARDE TEKSTREGEL: Noem NOOIT vaste ingrediënt-hoeveelheden (zoals "500 gram", "2 el", "1 ui", "3 teentjes") in `miseEnPlace` of `bereidingswijze` (temperaturen zoals "180 °C" en tijden zoals "10 minuten" mogen wel). Zo blijft dynamisch schalen 100% kloppen.',
    '9. HARDE PRODUCTREGEL: Combineer NOOIT peper en zout op één regel (gebruik los "Zout" en bijv. "Zwarte peper") en schrijf nooit vaag "peper" zonder soort.',
    `10. Gebruik bij 'afdeling' uitsluitend een van deze 7 namen: ${SUPERMARKET_SECTIONS.join(', ')}.`,
    `10b. Gebruik bij 'update_meta.categorie' uitsluitend een van deze ${RECIPE_CATEGORIES.length} vaste categorieën: ${RECIPE_CATEGORIES.join(', ')}.`,
    `10c. Gebruik bij 'update_meta.keukens' optioneel 0 tot ${MAX_CUISINES_PER_RECIPE} wereldkeukens uit deze ${RECIPE_CUISINES.length} waarden (of null om te wissen): ${RECIPE_CUISINES.join(', ')}.`,
    '11. Niet-schaalbare ingrediënten (bijv. naar smaak / om te bakken) hebben `scalable: false`, `amount: null`, `unit: null`. Schaalbare ingrediënten hebben `scalable: true` en een positief getal voor `amount`.',
    '11b. TIJDLIJNREGEL (`minutenVoorServeren`): Elke bereidingsstap heeft een geheel getal `minutenVoorServeren` (0–1440 = hoeveel minuten vóór het serveermoment deze stap start; 0 = klaar om te serveren). Tijden moeten per recept aflopend zijn (`stap[i] <= stap[i-1]`). Geef bij `add_step` altijd een realistische `minutenVoorServeren` mee die past tussen de omliggende stappen, en pas bij `update_step` `minutenVoorServeren` aan wanneer de kooktijd verandert.',
    '12. Houd zinnen compact zodat het recept op 1 A4-printkaart blijft passen. Gebruik eventuele `targetServeTime` en `prepMode` uit de kookcontext bij timingvragen.',
    '',
    'Antwoord UITSLUITEND als geldig JSON-object volgens het opgegeven schema met velden: reply, quickReplies, recipeProposal.',
    '',
    'ACTUELE KOOKCONTEXT (JSON):',
    JSON.stringify(context),
  ];
  return lines.join('\n');
}

const stepOf = (type: 'user_input' | 'model_output', text: string) => ({
  type,
  content: [{ type: 'text', text }],
});

const thinkingLevelFor = (model: string) =>
  /-flash-lite\b/i.test(model) ? 'minimal' : 'low';

export function buildGeminiCookingRequest({
  model = DEFAULT_AI_MODEL,
  context,
  messages,
}: {
  model?: string;
  context: CookingAssistantContext;
  messages: AssistantChatMessage[];
}) {
  const safeModel = sanitizeModelName(model);
  const windowed = sliceMessagesForGemini(messages);
  const input = windowed.map((m) =>
    stepOf(m.role === 'model' ? 'model_output' : 'user_input', m.text)
  );

  return {
    model: safeModel,
    store: false,
    system_instruction: buildCookingSystemInstruction(context),
    input,
    generation_config: {
      thinking_level: thinkingLevelFor(safeModel),
      max_output_tokens: 2048,
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: COOKING_ASSISTANT_RESPONSE_SCHEMA,
    },
  };
}

function extractModelText(data: unknown): string {
  const record = data as { steps?: Array<{ type?: string; content?: unknown }> } | null;
  if (!Array.isArray(record?.steps)) return '';
  const trailing: string[] = [];
  for (let i = record.steps.length - 1; i >= 0; i--) {
    const step = record.steps[i];
    if (step?.type !== 'model_output') {
      if (trailing.length > 0) break;
      continue;
    }
    const text =
      typeof step.content === 'string'
        ? step.content
        : Array.isArray(step.content)
        ? step.content
            .filter(
              (item): item is { type: string; text: string } =>
                Boolean(item) &&
                typeof item === 'object' &&
                (item as { type?: unknown }).type === 'text' &&
                typeof (item as { text?: unknown }).text === 'string'
            )
            .map((item) => item.text)
            .join('')
        : '';
    if (text) trailing.unshift(text);
  }
  return trailing.join('').trim();
}

function trimMax(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const cleaned = value.trim();
  return cleaned.length > 0 ? cleaned.slice(0, max) : null;
}

function sanitizePatchOperation(raw: unknown): RecipePatchOperation | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const op = raw as Record<string, unknown>;
  const type = typeof op.type === 'string' ? op.type : '';

  const optStr = (v: unknown) =>
    typeof v === 'string' && v.trim().length > 0 ? v.trim() : undefined;
  const nullableStr = (v: unknown): string | null | undefined => {
    if (v === null) return null;
    if (typeof v === 'string') return v.trim().length > 0 ? v.trim() : null;
    return undefined;
  };
  const optNum = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) ? v : undefined;
  const nullableNum = (v: unknown): number | null | undefined => {
    if (v === null) return null;
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    return undefined;
  };
  const optBool = (v: unknown) => (typeof v === 'boolean' ? v : undefined);
  const optSection = (v: unknown): SupermarketSection | undefined =>
    typeof v === 'string' && VALID_SECTIONS.has(v)
      ? (v as SupermarketSection)
      : undefined;

  switch (type) {
    case 'update_ingredient': {
      const matchName = optStr(op.matchName);
      if (!matchName) return null;
      return {
        type: 'update_ingredient',
        matchName,
        ...(optSection(op.afdeling) ? { afdeling: optSection(op.afdeling) } : {}),
        ...(nullableNum(op.amount) !== undefined
          ? { amount: nullableNum(op.amount) }
          : {}),
        ...(nullableStr(op.unit) !== undefined ? { unit: nullableStr(op.unit) } : {}),
        ...(optStr(op.name) ? { name: optStr(op.name) } : {}),
        ...(nullableStr(op.note) !== undefined ? { note: nullableStr(op.note) } : {}),
        ...(optBool(op.scalable) !== undefined ? { scalable: optBool(op.scalable) } : {}),
        ...(optBool(op.inVoorraad) !== undefined
          ? { inVoorraad: optBool(op.inVoorraad) }
          : {}),
      };
    }
    case 'add_ingredient': {
      const afdeling = optSection(op.afdeling);
      const name = optStr(op.name);
      const scalable = optBool(op.scalable);
      if (!afdeling || !name || scalable === undefined) return null;
      return {
        type: 'add_ingredient',
        afdeling,
        name,
        scalable,
        amount: scalable ? nullableNum(op.amount) ?? null : null,
        unit: scalable ? nullableStr(op.unit) ?? null : null,
        note: nullableStr(op.note) ?? null,
        inVoorraad: optBool(op.inVoorraad) ?? false,
      };
    }
    case 'remove_ingredient': {
      const matchName = optStr(op.matchName);
      return matchName ? { type: 'remove_ingredient', matchName } : null;
    }
    case 'update_mise': {
      const itemNumber = optNum(op.itemNumber);
      const text = optStr(op.text);
      if (!itemNumber || !Number.isInteger(itemNumber) || !text) return null;
      return { type: 'update_mise', itemNumber, text };
    }
    case 'add_mise': {
      const text = optStr(op.text);
      return text ? { type: 'add_mise', text } : null;
    }
    case 'remove_mise': {
      const itemNumber = optNum(op.itemNumber);
      return itemNumber && Number.isInteger(itemNumber)
        ? { type: 'remove_mise', itemNumber }
        : null;
    }
    case 'update_step': {
      const stap = optNum(op.stap);
      const tekst = optStr(op.tekst);
      if (!stap || !Number.isInteger(stap) || !tekst) return null;
      const mins = optNum(op.minutenVoorServeren);
      return {
        type: 'update_step',
        stap,
        ...(optStr(op.titel) ? { titel: optStr(op.titel) } : {}),
        tekst,
        ...(mins !== undefined && Number.isInteger(mins) && mins >= 0 && mins <= 1440
          ? { minutenVoorServeren: mins }
          : {}),
      };
    }
    case 'add_step': {
      const titel = optStr(op.titel);
      const tekst = optStr(op.tekst);
      if (!titel || !tekst) return null;
      const afterStap = optNum(op.afterStap);
      const mins = optNum(op.minutenVoorServeren);
      return {
        type: 'add_step',
        titel,
        tekst,
        ...(afterStap !== undefined && Number.isInteger(afterStap)
          ? { afterStap }
          : {}),
        ...(mins !== undefined && Number.isInteger(mins) && mins >= 0 && mins <= 1440
          ? { minutenVoorServeren: mins }
          : {}),
      };
    }
    case 'remove_step': {
      const stap = optNum(op.stap);
      return stap && Number.isInteger(stap) ? { type: 'remove_step', stap } : null;
    }
    case 'add_utensil': {
      const text = optStr(op.text);
      return text ? { type: 'add_utensil', text } : null;
    }
    case 'remove_utensil': {
      const matchText = optStr(op.matchText);
      return matchText ? { type: 'remove_utensil', matchText } : null;
    }
    case 'update_meta': {
      const bereidingstijd = optStr(op.bereidingstijd);
      const effort =
        typeof op.effort === 'string' && VALID_EFFORTS.has(op.effort)
          ? (op.effort as EffortLevel)
          : undefined;
      const extraKostenSchatting = optNum(op.extraKostenSchatting);
      const categorie =
        typeof op.categorie === 'string' && VALID_CATEGORIES.has(op.categorie)
          ? (op.categorie as RecipeCategory)
          : undefined;
      let keukens: RecipeCuisine[] | null | undefined;
      if (op.keukens === null) {
        keukens = null;
      } else if (Array.isArray(op.keukens)) {
        const cleaned: RecipeCuisine[] = [];
        for (const item of op.keukens) {
          if (
            typeof item === 'string' &&
            VALID_CUISINES.has(item) &&
            !cleaned.includes(item as RecipeCuisine)
          ) {
            cleaned.push(item as RecipeCuisine);
            if (cleaned.length >= MAX_CUISINES_PER_RECIPE) break;
          }
        }
        keukens = cleaned.length > 0 ? cleaned : null;
      }
      if (
        !bereidingstijd &&
        !effort &&
        extraKostenSchatting === undefined &&
        !categorie &&
        keukens === undefined
      ) {
        return null;
      }
      return {
        type: 'update_meta',
        ...(bereidingstijd ? { bereidingstijd } : {}),
        ...(effort ? { effort } : {}),
        ...(extraKostenSchatting !== undefined ? { extraKostenSchatting } : {}),
        ...(categorie ? { categorie } : {}),
        ...(keukens !== undefined ? { keukens } : {}),
      };
    }
    case 'add_note': {
      const text = optStr(op.text);
      return text ? { type: 'add_note', text } : null;
    }
    default:
      return null;
  }
}

function sanitizeProposal(raw: unknown): RecipeProposal | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const targetRecipeId = trimMax(obj.targetRecipeId, 120);
  const summary = trimMax(obj.summary, 240);
  if (!targetRecipeId || !summary || !Array.isArray(obj.operations)) return null;
  const operations = obj.operations
    .map(sanitizePatchOperation)
    .filter((op): op is RecipePatchOperation => op !== null);
  if (operations.length === 0) return null;

  const targetVariantId = trimMax(obj.targetVariantId, 80);
  return {
    targetRecipeId,
    targetVariantId,
    summary,
    operations,
  };
}

export function parseGeminiCookingReply(data: unknown): {
  reply: string;
  quickReplies: string[];
  recipeProposal: RecipeProposal | null;
} | null {
  const rawText = extractModelText(data);
  if (!rawText) return null;

  const unwrapped = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(unwrapped) as Record<string, unknown>;
    const reply = trimMax(parsed?.reply, MAX_REPLY_LEN);
    if (!reply) return null;
    const quickReplies = Array.isArray(parsed?.quickReplies)
      ? parsed.quickReplies
          .map((q) => trimMax(q, MAX_QUICK_REPLY_LEN))
          .filter((q): q is string => Boolean(q))
          .slice(0, MAX_QUICK_REPLIES)
      : [];
    const recipeProposal = sanitizeProposal(parsed?.recipeProposal);
    return { reply, quickReplies, recipeProposal };
  } catch {
    const fallback = trimMax(unwrapped, MAX_REPLY_LEN);
    return fallback
      ? { reply: fallback, quickReplies: [], recipeProposal: null }
      : null;
  }
}

async function callSingleGeminiInteraction({
  apiKey,
  requestBody,
  fetchImpl,
  timeoutMs,
  externalSignal,
}: {
  apiKey: string;
  requestBody: Record<string, unknown>;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  externalSignal?: AbortSignal;
}): Promise<
  | {
      ok: true;
      reply: string;
      quickReplies: string[];
      recipeProposal: RecipeProposal | null;
    }
  | AskCookingAssistantFailure
> {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      return {
        ok: false,
        code: 'aborted',
        message: 'Verzoek geannuleerd.',
        retryable: false,
      };
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetchImpl(GEMINI_INTERACTIONS_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey.trim(),
      },
      body: JSON.stringify(requestBody),
    });

    if (response.status === 401) {
      return {
        ok: false,
        code: 'unauthorized',
        message:
          'Je Gemini API-sleutel wordt niet geaccepteerd. Controleer of je de juiste Auth Key hebt geplakt.',
        retryable: false,
      };
    }
    if (response.status === 403) {
      return {
        ok: false,
        code: 'forbidden',
        message:
          'Geen toegang met deze Gemini API-sleutel (controleer eventueel je website-/referrer-restrictie in Google Cloud).',
        retryable: false,
      };
    }
    if (response.status === 429) {
      return {
        ok: false,
        code: 'rate_limited',
        message:
          'Gemini is tijdelijk druk of je limiet is bereikt. Probeer het over een moment opnieuw.',
        retryable: true,
      };
    }
    if (!response.ok) {
      const errBody = (await response.json().catch(() => null)) as {
        error?: { status?: unknown; message?: unknown };
      } | null;
      const errStatus =
        typeof errBody?.error?.status === 'string' ? errBody.error.status : null;
      const statusDetail =
        response.status === 503 || errStatus === 'UNAVAILABLE'
          ? 'Het gekozen Gemini-model is tijdelijk overbelast (HTTP 503). Probeer het over een moment opnieuw of schakel over naar Gemini Helium / Gemini 3.5 Flash-Lite.'
          : `De kookassistent reageerde niet goed (HTTP ${response.status}${
              errStatus ? ` · ${errStatus}` : ''
            }). Probeer het zo opnieuw.`;
      return {
        ok: false,
        code: 'unavailable',
        message: statusDetail,
        retryable: response.status >= 500 || response.status === 404,
      };
    }

    const data = (await response.json().catch(() => null)) as unknown;
    const parsed = parseGeminiCookingReply(data);
    if (!parsed) {
      return {
        ok: false,
        code: 'unavailable',
        message: 'De kookassistent gaf een leeg antwoord terug. Probeer het nog een keer.',
        retryable: true,
      };
    }
    return { ok: true, ...parsed };
  } catch (error) {
    if (externalSignal?.aborted) {
      return {
        ok: false,
        code: 'aborted',
        message: 'Verzoek geannuleerd.',
        retryable: false,
      };
    }
    if (timedOut || (error instanceof Error && error.name === 'AbortError')) {
      return {
        ok: false,
        code: 'timeout',
        message: 'De kookassistent deed er te lang over. Probeer het opnieuw.',
        retryable: true,
      };
    }
    return {
      ok: false,
      code: 'offline',
      message:
        'Geen verbinding met Google Gemini. Controleer je internetverbinding.',
      retryable: true,
    };
  } finally {
    globalThis.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function askCookingAssistant({
  config,
  context,
  messages,
  fetchImpl = fetch,
  signal,
  timeoutMs = AI_TIMEOUT_MS,
  fallbackTimeoutMs = AI_FALLBACK_TIMEOUT_MS,
}: {
  config: AiAssistantConfig | null;
  context: CookingAssistantContext;
  messages: AssistantChatMessage[];
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
  fallbackTimeoutMs?: number;
}): Promise<AskCookingAssistantResult | AskCookingAssistantFailure> {
  if (!config?.geminiApiKey?.trim()) {
    return {
      ok: false,
      code: 'not_configured',
      message: 'Koppel eerst je Gemini API-sleutel in de instellingen.',
      retryable: false,
    };
  }

  const primaryModel = sanitizeModelName(config.model);
  let usedModel = primaryModel;
  let outcome = await callSingleGeminiInteraction({
    apiKey: config.geminiApiKey,
    requestBody: buildGeminiCookingRequest({
      model: primaryModel,
      context,
      messages,
    }),
    fetchImpl,
    timeoutMs,
    externalSignal: signal,
  });

  if (!outcome.ok && outcome.retryable && primaryModel !== FALLBACK_AI_MODEL) {
    usedModel = FALLBACK_AI_MODEL;
    outcome = await callSingleGeminiInteraction({
      apiKey: config.geminiApiKey,
      requestBody: buildGeminiCookingRequest({
        model: FALLBACK_AI_MODEL,
        context,
        messages,
      }),
      fetchImpl,
      timeoutMs: fallbackTimeoutMs,
      externalSignal: signal,
    });
  }

  if (!outcome.ok) {
    return outcome;
  }

  return {
    ok: true,
    model: usedModel,
    reply: outcome.reply,
    quickReplies: outcome.quickReplies,
    recipeProposal: outcome.recipeProposal,
  };
}

export const COOKING_COACH_RESPONSE_SCHEMA = Object.freeze({
  type: 'object',
  properties: {
    reply: { type: 'string' },
    quickReplies: {
      type: 'array',
      items: { type: 'string' },
    },
    newRecipe: {
      type: ['object', 'null'],
      properties: {
        id: { type: 'string' },
        titel: { type: 'string' },
        categorie: { type: 'string' },
        keukens: {
          type: ['array', 'null'],
          items: { type: 'string' },
        },
        effort: { type: 'string', enum: ['Laag', 'Gemiddeld', 'Hoog'] },
        rol: { type: ['string', 'null'], enum: ['hoofdgerecht', 'bijgerecht', 'basis', null] },
        bereidingsMoment: { type: ['string', 'null'], enum: ['direct', 'vooraf', null] },
        basisPersonen: { type: 'integer' },
        bereidingstijd: { type: 'string' },
        extraKostenSchatting: { type: 'number' },
        boodschappen: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              afdeling: { type: 'string' },
              items: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    amount: { type: ['number', 'null'] },
                    unit: { type: ['string', 'null'] },
                    name: { type: 'string' },
                    note: { type: ['string', 'null'] },
                    scalable: { type: 'boolean' },
                    inVoorraad: { type: 'boolean' },
                  },
                  required: ['amount', 'unit', 'name', 'note', 'scalable', 'inVoorraad'],
                },
              },
            },
            required: ['afdeling', 'items'],
          },
        },
        keukengerei: {
          type: 'array',
          items: { type: 'string' },
        },
        miseEnPlace: {
          type: 'array',
          items: { type: 'string' },
        },
        bereidingswijze: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              stap: { type: 'integer' },
              titel: { type: 'string' },
              tekst: { type: 'string' },
              minutenVoorServeren: { type: 'integer' },
            },
            required: ['stap', 'titel', 'tekst', 'minutenVoorServeren'],
          },
        },
      },
      required: [
        'id',
        'titel',
        'categorie',
        'effort',
        'basisPersonen',
        'bereidingstijd',
        'extraKostenSchatting',
        'boodschappen',
        'keukengerei',
        'miseEnPlace',
        'bereidingswijze',
      ],
    },
  },
  required: ['reply', 'quickReplies', 'newRecipe'],
});

export function buildCoachSystemInstruction(context: RecipeCoachContext): string {
  const lines = [
    'Je bent een praktische, directe Nederlandse kook-sparringpartner (Kookcoach) in het Persoonlijk Digitaal Receptenboek.',
    'Je kookt smaakvol vanaf de basis, werkt altijd in metrische eenheden (gram, ml, el, tl, stuks, °C) en rekent met Nederlandse supermarktprijzen (AH/Jumbo/Lidl).',
    '',
    'TWEE MODI:',
    '1. MODUS 1 — SPARREN (standaard zolang de gebruiker nog geen definitieve keuze maakte):',
    '   - Laat `newRecipe` altijd `null`.',
    `   - Geef 3 concrete, verschillende gerechtvoorstellen (elk kort en scanbaar: naam, categorie & effort, 1 zin waarom lekker, en geschatte extra kosten o.b.v. wat al in \`inPantryLabels\` ligt voor keuken "${context.kitchenName}").`,
    '   - Vermijd duplicaten van gerechten in `existingRecipeTitles`.',
    '   - Geef in `quickReplies` 3 korte 1-tik vervolgopties (bijv. "Kies nr. 1", "Kies nr. 2", "Iets snellers").',
    '2. MODUS 2 — RECEPT UITSCHRIJVEN (zodra de gebruiker een keuze maakt, zegt "schrijf uit" / "voeg toe" / "doe maar die", of direct om één concreet recept vraagt):',
    '   - Vul `newRecipe` volledig in als geldig recept-object en houd `reply` kort (2-3 zinnen).',
    '',
    'HARDE RECEPTREGELS VOOR `newRecipe` (wordt strikt client-side gevalideerd):',
    `3. \`categorie\`: kies exact 1 waarde uit deze ${RECIPE_CATEGORIES.length} categorieën: ${RECIPE_CATEGORIES.join(', ')}.`,
    `4. \`keukens\`: optioneel 0 tot ${MAX_CUISINES_PER_RECIPE} waarden uit deze ${RECIPE_CUISINES.length} wereldkeukens (of null bij neutrale gerechten): ${RECIPE_CUISINES.join(', ')}.`,
    '5. `effort`: "Laag" (<= 25-30 min), "Gemiddeld" (30-60 min of rustig oven/pruttelen), of "Hoog" (60+ min uitgebreid).',
    `6. \`boodschappen[].afdeling\`: uitsluitend deze 7 namen: ${SUPERMARKET_SECTIONS.join(', ')}. Laat lege afdelingen weg.`,
    '7. SCHAALREGEL: Splits elk schaalbaar ingrediënt numeriek (`amount > 0`, `unit`, `name`, `scalable: true`). Niet-schaalbare items ("naar smaak", "om te bakken"): `amount: null, unit: null, scalable: false`.',
    '8. HARDE TEKSTREGEL: Noem NOOIT harde ingrediënt-hoeveelheden (zoals "500 gram", "2 el", "1 ui", "3 teentjes") in `miseEnPlace` of `bereidingswijze`! (Temperaturen zoals "180 °C" en tijden zoals "15 minuten" mogen wel.)',
    '9. HARDE PRODUCTREGEL: Combineer NOOIT peper en zout op één regel! Gebruik los `Zout` en de specifieke pepersoort (`Zwarte peper`, `Witte peper`, `Cayennepeper`, enz.). Schrijf nooit vaag alleen "peper".',
    '10. 1-A4 INVARIANT: Houd zinnen kort en praktisch. Maximaal 4-5 `miseEnPlace`-punten en 4-6 overzichtelijke `bereidingswijze`-stappen.',
    '11. TIJDLIJNREGEL (`minutenVoorServeren` & `bereidingsMoment`): Geef ELKE stap in `bereidingswijze` een realistisch geheel getal `minutenVoorServeren` (0–1440): hoeveel minuten vóór het serveermoment (0 = klaar om te serveren) je met die stap begint, aflopend van stap 1 naar de laatste stap (`stap[i] <= stap[i-1]`, bijv. 40 → 30 → 15 → 0). Zet `bereidingsMoment: "vooraf"` alleen bij taarten, desserts, gebak of koude bijgerechten die je vooraf maakt; laat anders weg of zet `"direct"`.',
    '12. Zet in `newRecipe` alleen `inVoorraad: true` voor de vaste standaard voorraadkast (bakolie/olijfolie/roomboter, zout, zwarte peper, basiskruiden, sojasaus, azijn, mosterd, honing, bloem, suiker, bouillonblokjes, tomatenpuree, eieren, melk, uien, knoflook) en `false` voor verse/tijdelijke producten zoals vlees, vis, room, groente of verse kruiden. Bereken `extraKostenSchatting` op basis van realistische winkelverpakkingen van die `inVoorraad: false` items (de app trekt live extra voorraad uit `inPantryLabels` er automatisch vanaf!).',
    '',
    'Antwoord UITSLUITEND als geldig JSON-object volgens het opgegeven schema met velden: reply, quickReplies, newRecipe.',
    '',
    'KOOKCOACH CONTEXT (JSON):',
    JSON.stringify({
      kitchenName: context.kitchenName,
      preferredCategory: context.preferredCategory ?? null,
      preferredCuisine: context.preferredCuisine ?? null,
      seedSearchQuery: context.seedSearchQuery ?? null,
      inPantryLabels: context.inPantryLabels,
      existingRecipeTitles: context.existingRecipeTitles,
    }),
  ];
  return lines.join('\n');
}

export function buildGeminiCoachRequest({
  model = DEFAULT_AI_MODEL,
  context,
  messages,
}: {
  model?: string;
  context: RecipeCoachContext;
  messages: AssistantChatMessage[];
}) {
  const safeModel = sanitizeModelName(model);
  const windowed = sliceMessagesForGemini(messages);
  const input = windowed.map((m) =>
    stepOf(m.role === 'model' ? 'model_output' : 'user_input', m.text)
  );

  return {
    model: safeModel,
    store: false,
    system_instruction: buildCoachSystemInstruction(context),
    input,
    generation_config: {
      thinking_level: thinkingLevelFor(safeModel),
      max_output_tokens: 4096,
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: COOKING_COACH_RESPONSE_SCHEMA,
    },
  };
}

function sanitizeCoachRecipe(raw: unknown): Recipe | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const titel = trimMax(obj.titel, 120);
  if (!titel) return null;

  const rawId = typeof obj.id === 'string' && obj.id.trim().length > 0 ? obj.id : titel;
  const id = slugifyRecipeTitle(rawId);

  let categorie: RecipeCategory = 'Eenpansgerechten';
  if (typeof obj.categorie === 'string') {
    if (VALID_CATEGORIES.has(obj.categorie)) {
      categorie = obj.categorie as RecipeCategory;
    } else if (obj.categorie in LEGACY_CATEGORY_MAP) {
      categorie = LEGACY_CATEGORY_MAP[obj.categorie] ?? 'Eenpansgerechten';
    }
  }

  const keukens = Array.isArray(obj.keukens)
    ? normalizeKeukens(obj.keukens.filter((k): k is string => typeof k === 'string'))
    : [];

  const effort: EffortLevel =
    typeof obj.effort === 'string' && VALID_EFFORTS.has(obj.effort)
      ? (obj.effort as EffortLevel)
      : 'Gemiddeld';

  const rol: RecipeRole =
    obj.rol === 'bijgerecht' || obj.rol === 'basis' ? obj.rol : 'hoofdgerecht';

  const bereidingsMoment: PrepMoment | undefined =
    obj.bereidingsMoment === 'vooraf' ? 'vooraf' : undefined;

  const basisPersonen =
    typeof obj.basisPersonen === 'number' &&
    Number.isInteger(obj.basisPersonen) &&
    obj.basisPersonen >= 1 &&
    obj.basisPersonen <= 16
      ? obj.basisPersonen
      : 4;

  const bereidingstijd = trimMax(obj.bereidingstijd, 80) ?? 'ca. 30 minuten';
  const extraKostenSchatting =
    typeof obj.extraKostenSchatting === 'number' &&
    Number.isFinite(obj.extraKostenSchatting) &&
    obj.extraKostenSchatting >= 0
      ? Math.round(obj.extraKostenSchatting * 100) / 100
      : 8.5;

  const boodschappen: GroceryGroup[] = [];
  if (Array.isArray(obj.boodschappen)) {
    const bySection = new Map<SupermarketSection, GroceryItem[]>();
    for (const groupRaw of obj.boodschappen) {
      if (!groupRaw || typeof groupRaw !== 'object' || Array.isArray(groupRaw)) continue;
      const gRec = groupRaw as Record<string, unknown>;
      const afdeling: SupermarketSection =
        typeof gRec.afdeling === 'string' && VALID_SECTIONS.has(gRec.afdeling)
          ? (gRec.afdeling as SupermarketSection)
          : 'Kruidenierswaren';
      if (!Array.isArray(gRec.items)) continue;
      const bucket = bySection.get(afdeling) ?? [];
      for (const itemRaw of gRec.items) {
        if (!itemRaw || typeof itemRaw !== 'object' || Array.isArray(itemRaw)) continue;
        const iRec = itemRaw as Record<string, unknown>;
        const name = trimMax(iRec.name, 120);
        if (!name) continue;
        const rawAmount =
          typeof iRec.amount === 'number' && Number.isFinite(iRec.amount) && iRec.amount > 0
            ? Math.round(iRec.amount * 100) / 100
            : null;
        const scalable =
          typeof iRec.scalable === 'boolean' ? iRec.scalable : rawAmount !== null;
        const unit =
          scalable && typeof iRec.unit === 'string' && iRec.unit.trim().length > 0
            ? iRec.unit.trim().slice(0, 30)
            : null;
        const note =
          typeof iRec.note === 'string' && iRec.note.trim().length > 0
            ? iRec.note.trim().slice(0, 120)
            : null;
        bucket.push({
          amount: scalable ? rawAmount : null,
          unit: scalable ? unit : null,
          name,
          note,
          scalable,
          inVoorraad: Boolean(iRec.inVoorraad),
        });
      }
      if (bucket.length > 0) {
        bySection.set(afdeling, bucket);
      }
    }
    for (const section of SUPERMARKET_SECTIONS) {
      const items = bySection.get(section);
      if (items && items.length > 0) {
        boodschappen.push({ afdeling: section, items });
      }
    }
  }

  const keukengerei = Array.isArray(obj.keukengerei)
    ? obj.keukengerei
        .map((t) => trimMax(t, 120))
        .filter((t): t is string => Boolean(t))
        .slice(0, 10)
    : [];

  const miseEnPlace = Array.isArray(obj.miseEnPlace)
    ? obj.miseEnPlace
        .map((m) => trimMax(m, 240))
        .filter((m): m is string => Boolean(m))
        .slice(0, 8)
    : [];

  const bereidingswijze: PreparationStep[] = [];
  if (Array.isArray(obj.bereidingswijze)) {
    for (const stepRaw of obj.bereidingswijze) {
      if (!stepRaw || typeof stepRaw !== 'object' || Array.isArray(stepRaw)) continue;
      const sRec = stepRaw as Record<string, unknown>;
      const sTitel = trimMax(sRec.titel, 90);
      const sTekst = trimMax(sRec.tekst, 500);
      if (!sTitel || !sTekst) continue;
      const rawMin = sRec.minutenVoorServeren;
      const parsedMin =
        typeof rawMin === 'number' && Number.isFinite(rawMin)
          ? Math.max(0, Math.min(1440, Math.round(rawMin)))
          : undefined;
      bereidingswijze.push({
        stap: bereidingswijze.length + 1,
        titel: sTitel,
        tekst: sTekst,
        ...(parsedMin !== undefined ? { minutenVoorServeren: parsedMin } : {}),
      } as PreparationStep);
    }
  }

  return normalizeRecipeStandardPantry({
    id,
    titel,
    categorie,
    ...(keukens.length > 0 ? { keukens } : {}),
    effort,
    rol,
    ...(bereidingsMoment ? { bereidingsMoment } : {}),
    basisPersonen,
    bereidingstijd,
    extraKostenSchatting,
    boodschappen,
    keukengerei: keukengerei.length > 0 ? keukengerei : ['Ruime pan', 'Snijplank en koksmes'],
    miseEnPlace,
    bereidingswijze,
  });
}

export function parseGeminiCoachReply(data: unknown): {
  reply: string;
  quickReplies: string[];
  newRecipe: Recipe | null;
} | null {
  const rawText = extractModelText(data);
  if (!rawText) return null;

  const unwrapped = rawText
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(unwrapped) as Record<string, unknown>;
    const reply = trimMax(parsed?.reply, MAX_REPLY_LEN);
    if (!reply) return null;
    const quickReplies = Array.isArray(parsed?.quickReplies)
      ? parsed.quickReplies
          .map((q) => trimMax(q, MAX_QUICK_REPLY_LEN))
          .filter((q): q is string => Boolean(q))
          .slice(0, MAX_QUICK_REPLIES)
      : [];
    const newRecipe = sanitizeCoachRecipe(parsed?.newRecipe);
    return { reply, quickReplies, newRecipe };
  } catch {
    const fallback = trimMax(unwrapped, MAX_REPLY_LEN);
    return fallback
      ? { reply: fallback, quickReplies: [], newRecipe: null }
      : null;
  }
}

async function callSingleGeminiCoachInteraction({
  apiKey,
  requestBody,
  fetchImpl,
  timeoutMs,
  externalSignal,
}: {
  apiKey: string;
  requestBody: Record<string, unknown>;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  externalSignal?: AbortSignal;
}): Promise<
  | {
      ok: true;
      reply: string;
      quickReplies: string[];
      newRecipe: Recipe | null;
    }
  | AskCookingAssistantFailure
> {
  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      return {
        ok: false,
        code: 'aborted',
        message: 'Verzoek geannuleerd.',
        retryable: false,
      };
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetchImpl(GEMINI_INTERACTIONS_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey.trim(),
      },
      body: JSON.stringify(requestBody),
    });

    if (response.status === 401) {
      return {
        ok: false,
        code: 'unauthorized',
        message:
          'Je Gemini API-sleutel wordt niet geaccepteerd. Controleer of je de juiste Auth Key hebt geplakt.',
        retryable: false,
      };
    }
    if (response.status === 403) {
      return {
        ok: false,
        code: 'forbidden',
        message:
          'Geen toegang met deze Gemini API-sleutel (controleer eventueel je website-/referrer-restrictie in Google Cloud).',
        retryable: false,
      };
    }
    if (response.status === 429) {
      return {
        ok: false,
        code: 'rate_limited',
        message:
          'Gemini is tijdelijk druk of je limiet is bereikt. Probeer het over een moment opnieuw.',
        retryable: true,
      };
    }
    if (!response.ok) {
      const errBody = (await response.json().catch(() => null)) as {
        error?: { status?: unknown };
      } | null;
      const errStatus =
        typeof errBody?.error?.status === 'string' ? errBody.error.status : null;
      const statusDetail =
        response.status === 503 || errStatus === 'UNAVAILABLE'
          ? 'Het gekozen Gemini-model is tijdelijk overbelast (HTTP 503). Probeer het over een moment opnieuw of schakel over naar Gemini Helium / Gemini 3.5 Flash-Lite.'
          : `De Kookcoach reageerde niet goed (HTTP ${response.status}${
              errStatus ? ` · ${errStatus}` : ''
            }). Probeer het zo opnieuw.`;
      return {
        ok: false,
        code: 'unavailable',
        message: statusDetail,
        retryable: response.status >= 500 || response.status === 404,
      };
    }

    const data = (await response.json().catch(() => null)) as unknown;
    const parsed = parseGeminiCoachReply(data);
    if (!parsed) {
      return {
        ok: false,
        code: 'unavailable',
        message: 'De Kookcoach gaf een leeg antwoord terug. Probeer het nog een keer.',
        retryable: true,
      };
    }
    return { ok: true, ...parsed };
  } catch (error) {
    if (externalSignal?.aborted) {
      return {
        ok: false,
        code: 'aborted',
        message: 'Verzoek geannuleerd.',
        retryable: false,
      };
    }
    if (timedOut || (error instanceof Error && error.name === 'AbortError')) {
      return {
        ok: false,
        code: 'timeout',
        message: 'De Kookcoach deed er te lang over. Probeer het opnieuw.',
        retryable: true,
      };
    }
    return {
      ok: false,
      code: 'offline',
      message:
        'Geen verbinding met Google Gemini. Controleer je internetverbinding.',
      retryable: true,
    };
  } finally {
    globalThis.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function askRecipeCoach({
  config,
  context,
  messages,
  fetchImpl = fetch,
  signal,
  timeoutMs = AI_COACH_TIMEOUT_MS,
  fallbackTimeoutMs = AI_COACH_FALLBACK_TIMEOUT_MS,
}: {
  config: AiAssistantConfig | null;
  context: RecipeCoachContext;
  messages: AssistantChatMessage[];
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  timeoutMs?: number;
  fallbackTimeoutMs?: number;
}): Promise<AskRecipeCoachResult | AskCookingAssistantFailure> {
  if (!config?.geminiApiKey?.trim()) {
    return {
      ok: false,
      code: 'not_configured',
      message: 'Koppel eerst je Gemini API-sleutel in de instellingen.',
      retryable: false,
    };
  }

  const primaryModel = sanitizeModelName(config.model);
  let usedModel = primaryModel;
  let outcome = await callSingleGeminiCoachInteraction({
    apiKey: config.geminiApiKey,
    requestBody: buildGeminiCoachRequest({
      model: primaryModel,
      context,
      messages,
    }),
    fetchImpl,
    timeoutMs,
    externalSignal: signal,
  });

  if (!outcome.ok && outcome.retryable && primaryModel !== FALLBACK_AI_MODEL) {
    usedModel = FALLBACK_AI_MODEL;
    outcome = await callSingleGeminiCoachInteraction({
      apiKey: config.geminiApiKey,
      requestBody: buildGeminiCoachRequest({
        model: FALLBACK_AI_MODEL,
        context,
        messages,
      }),
      fetchImpl,
      timeoutMs: fallbackTimeoutMs,
      externalSignal: signal,
    });
  }

  if (!outcome.ok) {
    return outcome;
  }

  return {
    ok: true,
    model: usedModel,
    reply: outcome.reply,
    quickReplies: outcome.quickReplies,
    newRecipe: outcome.newRecipe,
  };
}

export async function testGeminiConnection(
  apiKey: string,
  model: string = DEFAULT_AI_MODEL,
  fetchImpl: typeof fetch = fetch
): Promise<
  | { ok: true; model: string; fellBackFrom?: string }
  | { ok: false; message: string }
> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    return { ok: false, message: 'Vul eerst een Gemini API-sleutel in.' };
  }
  const safeModel = sanitizeModelName(model);
  const buildPingBody = (targetModel: string) => ({
    model: targetModel,
    store: false,
    input: [
      stepOf(
        'user_input',
        'Antwoord met JSON: {"reply":"OK","quickReplies":[],"recipeProposal":null}'
      ),
    ],
    generation_config: {
      thinking_level: thinkingLevelFor(targetModel),
      max_output_tokens: 256,
    },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: COOKING_ASSISTANT_RESPONSE_SCHEMA,
    },
  });

  let usedModel = safeModel;
  let res = await callSingleGeminiInteraction({
    apiKey: cleanKey,
    requestBody: buildPingBody(safeModel),
    fetchImpl,
    timeoutMs: 12_000,
  });

  if (!res.ok && res.retryable && safeModel !== FALLBACK_AI_MODEL) {
    usedModel = FALLBACK_AI_MODEL;
    res = await callSingleGeminiInteraction({
      apiKey: cleanKey,
      requestBody: buildPingBody(FALLBACK_AI_MODEL),
      fetchImpl,
      timeoutMs: 10_000,
    });
  }

  if (!res.ok) {
    return { ok: false, message: res.message };
  }
  return usedModel !== safeModel
    ? { ok: true, model: usedModel, fellBackFrom: safeModel }
    : { ok: true, model: usedModel };
}
