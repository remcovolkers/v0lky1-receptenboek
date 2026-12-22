import {
  EFFORT_LEVELS,
  EffortLevel,
  MAX_CUISINES_PER_RECIPE,
  RECIPE_CATEGORIES,
  RECIPE_CUISINES,
  RecipeCategory,
  RecipeCuisine,
  SUPERMARKET_SECTIONS,
  SupermarketSection,
} from '../types/recipe';
import { CookingAssistantContext } from './cookingContext';
import { RecipePatchOperation, RecipeProposal } from './recipeOverrides';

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

export const MAX_CHAT_TURNS = 16;
export const MAX_USER_MESSAGE_LEN = 600;
export const MAX_REPLY_LEN = 1200;
export const MAX_QUICK_REPLIES = 3;
export const MAX_QUICK_REPLY_LEN = 60;
export const AI_TIMEOUT_MS = 22_000;
export const AI_FALLBACK_TIMEOUT_MS = 14_000;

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

export interface AskCookingAssistantFailure {
  ok: false;
  code: AiAssistantErrorCode;
  message: string;
  retryable: boolean;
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
    '12. Houd zinnen compact zodat het recept op 1 A4-printkaart blijft passen.',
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
  const input = messages.map((m) =>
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
      return {
        type: 'update_step',
        stap,
        ...(optStr(op.titel) ? { titel: optStr(op.titel) } : {}),
        tekst,
      };
    }
    case 'add_step': {
      const titel = optStr(op.titel);
      const tekst = optStr(op.tekst);
      if (!titel || !tekst) return null;
      const afterStap = optNum(op.afterStap);
      return {
        type: 'add_step',
        titel,
        tekst,
        ...(afterStap !== undefined && Number.isInteger(afterStap)
          ? { afterStap }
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
