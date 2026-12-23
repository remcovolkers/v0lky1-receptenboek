import { Recipe, RecipeIndex, RecipeIndexEntry } from '../types/recipe';
import { normalizeRecipeStandardPantry } from './pantry';
import {
  keukensEqual,
  normalizeKeukens,
  serializeCanonicalRecipeJson,
} from './recipeOverrides';
import { validateFullRecipe } from './recipeValidation';

// Strikt vastgezet op persoonlijk GitHub-account remcovolkers (nooit /topicusonderwijs).
export const GITHUB_REPO_OWNER = 'remcovolkers';
export const GITHUB_REPO_NAME = 'v0lky1-receptenboek';
export const GITHUB_REPO_BRANCH = 'main';
export const GITHUB_FINE_GRAINED_TOKEN_URL =
  'https://github.com/settings/personal-access-tokens/new';

const GITHUB_API_BASE = `https://api.github.com/repos/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`;

export type GitHubPublishErrorCode =
  | 'validation'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'network'
  | 'unknown';

export class GitHubPublishError extends Error {
  readonly code: GitHubPublishErrorCode;
  readonly httpStatus?: number;

  constructor(
    code: GitHubPublishErrorCode,
    message: string,
    httpStatus?: number
  ) {
    super(message);
    this.name = 'GitHubPublishError';
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export interface PublishRecipeResult {
  commitSha: string;
  commitUrl: string;
  updatedIndex: boolean;
}

function buildHeaders(token: string, extra?: Record<string, string>): HeadersInit {
  return {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token.trim()}`,
    'X-GitHub-Api-Version': '2022-11-28',
    ...extra,
  };
}

function encodeUtf8Base64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function decodeUtf8Base64(encoded: string): string {
  const clean = encoded.replace(/\s+/g, '');
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

async function mapPublishHttpError(response: Response): Promise<GitHubPublishError> {
  let apiMessage = '';
  try {
    const body = (await response.json()) as { message?: unknown };
    if (typeof body?.message === 'string') {
      apiMessage = body.message.trim();
    }
  } catch {
    // Negeer niet-JSON error body
  }

  if (response.status === 401) {
    return new GitHubPublishError(
      'unauthorized',
      'Je GitHub recept-token is ongeldig of verlopen. Vernieuw hem in Sync & AI.',
      401
    );
  }
  if (response.status === 403) {
    return new GitHubPublishError(
      'forbidden',
      `Je GitHub-token mist schrijfrechten ("Contents: Read and write") op ${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}.`,
      403
    );
  }
  if (response.status === 404) {
    return new GitHubPublishError(
      'not_found',
      'Receptbestand of repository niet gevonden op GitHub. Controleer of je token toegang heeft tot deze repo.',
      404
    );
  }
  if (response.status === 409) {
    return new GitHubPublishError(
      'conflict',
      'Dit recept werd net op een ander moment op GitHub gewijzigd. Probeer het nog een keer.',
      409
    );
  }
  if (response.status === 422) {
    const lower = apiMessage.toLowerCase();
    if (
      lower.includes('fast forward') ||
      lower.includes('fast-forward') ||
      lower.includes('sha')
    ) {
      return new GitHubPublishError(
        'conflict',
        'GitHub was net bijgewerkt met een eerdere wijziging. Probeer het nog een keer.',
        422
      );
    }
    return new GitHubPublishError(
      'unknown',
      apiMessage
        ? `GitHub weigerde de wijziging (HTTP 422: ${apiMessage}). Probeer het nog een keer.`
        : 'GitHub weigerde de wijziging (HTTP 422). Probeer het nog een keer.',
      422
    );
  }
  return new GitHubPublishError(
    'unknown',
    `Definitief opslaan op GitHub mislukte (HTTP ${response.status}). Probeer het zo opnieuw.`,
    response.status
  );
}

async function safeFetch(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit
): Promise<Response> {
  try {
    return await fetchImpl(url, { cache: 'no-store', ...init });
  } catch {
    throw new GitHubPublishError(
      'network',
      'Geen verbinding met GitHub — controleer je internetverbinding.'
    );
  }
}

function buildIndexEntryForRecipe(
  recipe: Recipe,
  existing?: RecipeIndexEntry
): RecipeIndexEntry {
  const recipeKeukens = normalizeKeukens(recipe.keukens);
  return {
    id: existing?.id ?? recipe.id,
    bestand: existing?.bestand ?? `${recipe.id}.json`,
    titel: recipe.titel,
    categorie: recipe.categorie,
    ...(recipeKeukens.length > 0 ? { keukens: recipeKeukens } : {}),
    effort: recipe.effort,
    ...(existing?.rol !== undefined || recipe.rol !== undefined
      ? { rol: recipe.rol }
      : {}),
    basisPersonen: recipe.basisPersonen,
    bereidingstijd: recipe.bereidingstijd,
    extraKostenSchatting: recipe.extraKostenSchatting,
  };
}

function indexEntryNeedsUpdate(
  index: RecipeIndex,
  recipe: Recipe,
  allowInsert = false
): { needsUpdate: boolean; updatedIndexJson: string | null } {
  const idx = index.recepten.findIndex((e) => e.id === recipe.id);
  if (idx < 0) {
    if (!allowInsert) {
      return { needsUpdate: false, updatedIndexJson: null };
    }
    const nextEntry = buildIndexEntryForRecipe(recipe);
    const nextIndex: RecipeIndex = {
      ...index,
      recepten: [...index.recepten, nextEntry],
    };
    return {
      needsUpdate: true,
      updatedIndexJson: `${JSON.stringify(nextIndex, null, 2)}\n`,
    };
  }
  const current = index.recepten[idx];
  const recipeKeukens = normalizeKeukens(recipe.keukens);
  const currentKeukens = normalizeKeukens(current.keukens);
  const same =
    current.titel === recipe.titel &&
    current.categorie === recipe.categorie &&
    keukensEqual(currentKeukens, recipeKeukens) &&
    current.effort === recipe.effort &&
    current.basisPersonen === recipe.basisPersonen &&
    current.bereidingstijd === recipe.bereidingstijd &&
    current.extraKostenSchatting === recipe.extraKostenSchatting &&
    (current.rol === undefined || current.rol === recipe.rol);

  if (same) {
    return { needsUpdate: false, updatedIndexJson: null };
  }

  const nextEntry = buildIndexEntryForRecipe(recipe, current);
  const nextIndex: RecipeIndex = {
    ...index,
    recepten: index.recepten.map((entry, i) => (i === idx ? nextEntry : entry)),
  };
  return {
    needsUpdate: true,
    updatedIndexJson: `${JSON.stringify(nextIndex, null, 2)}\n`,
  };
}

/**
 * Schrijft een volledig gevalideerd recept definitief weg naar data/recepten/<slug>.json
 * (en indien metadata wijzigde atomair samen met data/recepten/index.json in één commit) op main.
 */
export async function publishRecipeToGitHub({
  token,
  recipe,
  commitMessage,
  isNewRecipe = false,
  fetchImpl = fetch,
}: {
  token: string;
  recipe: Recipe;
  commitMessage?: string;
  isNewRecipe?: boolean;
  fetchImpl?: typeof fetch;
}): Promise<PublishRecipeResult> {
  const cleanToken = token.trim();
  if (!cleanToken) {
    throw new GitHubPublishError(
      'unauthorized',
      'Koppel eerst een GitHub recept-token in Sync & AI om recepten definitief op te slaan.'
    );
  }

  const normalizedRecipe = normalizeRecipeStandardPantry(recipe);
  const validation = validateFullRecipe(normalizedRecipe);
  if (!validation.valid) {
    throw new GitHubPublishError(
      'validation',
      `Recept kan nog niet definitief opgeslagen worden: ${validation.errors[0]}`
    );
  }

  const recipePath = `data/recepten/${normalizedRecipe.id}.json`;
  const indexPath = 'data/recepten/index.json';
  const serializedRecipe = serializeCanonicalRecipeJson(normalizedRecipe);

  async function publishOnce(): Promise<PublishRecipeResult> {
    // 1. Haal altijd eerst de actuele HEAD-commit van main op (cache: 'no-store' voorkomt
    // de 60s browser-cache van GitHub API wanneer je meerdere recepten kort na elkaar opslaat).
    const refRes = await safeFetch(
      fetchImpl,
      `${GITHUB_API_BASE}/git/ref/heads/${GITHUB_REPO_BRANCH}`,
      { method: 'GET', headers: buildHeaders(cleanToken) }
    );
    if (!refRes.ok) throw await mapPublishHttpError(refRes);
    const refData = (await refRes.json()) as { object?: { sha?: string } };
    const headCommitSha = refData?.object?.sha;
    if (!headCommitSha) {
      throw new GitHubPublishError('unknown', 'Kon HEAD-commit van main niet bepalen.');
    }

    let existingRecipeSha: string | null = null;
    let creatingNewFile = isNewRecipe;

    // 2. Voor bestaande recepten halen we de file-sha op vanaf exact dezelfde headCommitSha;
    // voor nieuwe eigen recepten slaan we de onnodige 404-lookup over.
    if (!isNewRecipe) {
      const recipeRes = await safeFetch(
        fetchImpl,
        `${GITHUB_API_BASE}/contents/${encodeURIComponent(recipePath).replace(/%2F/g, '/')}?ref=${headCommitSha}`,
        { method: 'GET', headers: buildHeaders(cleanToken) }
      );

      if (recipeRes.status === 404) {
        creatingNewFile = true;
      } else if (!recipeRes.ok) {
        throw await mapPublishHttpError(recipeRes);
      } else {
        const recipeFile = (await recipeRes.json()) as { sha?: string };
        if (!recipeFile?.sha) {
          throw new GitHubPublishError(
            'unknown',
            'Kon de huidige versie van dit recept op GitHub niet uitlezen.'
          );
        }
        existingRecipeSha = recipeFile.sha;
      }
    }

    const message =
      commitMessage?.trim() ||
      (creatingNewFile
        ? `recept(${normalizedRecipe.id}): nieuw recept toegevoegd uit Kookcoach`
        : `recept(${normalizedRecipe.id}): blijvende aanpassing uit kookassistent`);

    // 3. Lees index.json gepind op exact dezelfde headCommitSha, zodat een eerdere commit
    // (zoals een 1e recept van enkele seconden geleden) nooit door stale cache wordt overschreven.
    const indexRes = await safeFetch(
      fetchImpl,
      `${GITHUB_API_BASE}/contents/${indexPath}?ref=${headCommitSha}`,
      { method: 'GET', headers: buildHeaders(cleanToken) }
    );
    if (!indexRes.ok && creatingNewFile) {
      throw await mapPublishHttpError(indexRes);
    }
    let updatedIndexJson: string | null = null;
    if (indexRes.ok) {
      const indexFile = (await indexRes.json()) as { content?: string };
      if (typeof indexFile?.content === 'string') {
        try {
          const parsedIndex = JSON.parse(
            decodeUtf8Base64(indexFile.content)
          ) as RecipeIndex;
          const check = indexEntryNeedsUpdate(
            parsedIndex,
            normalizedRecipe,
            creatingNewFile
          );
          if (check.needsUpdate) {
            updatedIndexJson = check.updatedIndexJson;
          }
        } catch {
          if (creatingNewFile) {
            throw new GitHubPublishError(
              'unknown',
              'Kon data/recepten/index.json op GitHub niet uitlezen om het nieuwe recept toe te voegen.'
            );
          }
        }
      }
    }

    // 4a. Alleen bestaand receptbestand gewijzigd → 1 schone PUT /contents
    if (!updatedIndexJson && existingRecipeSha) {
      const putRes = await safeFetch(
        fetchImpl,
        `${GITHUB_API_BASE}/contents/${encodeURIComponent(recipePath).replace(/%2F/g, '/')}`,
        {
          method: 'PUT',
          headers: buildHeaders(cleanToken, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            message,
            content: encodeUtf8Base64(serializedRecipe),
            sha: existingRecipeSha,
            branch: GITHUB_REPO_BRANCH,
          }),
        }
      );
      if (!putRes.ok) throw await mapPublishHttpError(putRes);
      const putData = (await putRes.json()) as {
        commit?: { sha?: string; html_url?: string };
      };
      const commitSha = putData?.commit?.sha ?? '';
      return {
        commitSha,
        commitUrl:
          putData?.commit?.html_url ??
          `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/commit/${commitSha}`,
        updatedIndex: false,
      };
    }

    // 4b. Zowel recept als index.json gewijzigd → 1 atomaire commit via Git Data API zodat CI altijd groen blijft
    const commitRes = await safeFetch(
      fetchImpl,
      `${GITHUB_API_BASE}/git/commits/${headCommitSha}`,
      { method: 'GET', headers: buildHeaders(cleanToken) }
    );
    if (!commitRes.ok) throw await mapPublishHttpError(commitRes);
    const commitData = (await commitRes.json()) as { tree?: { sha?: string } };
    const baseTreeSha = commitData?.tree?.sha;
    if (!baseTreeSha) {
      throw new GitHubPublishError('unknown', 'Kon Git-tree van main niet bepalen.');
    }

    const treeItems = [
      {
        path: recipePath,
        mode: '100644',
        type: 'blob',
        content: serializedRecipe,
      },
      ...(updatedIndexJson
        ? [
            {
              path: indexPath,
              mode: '100644',
              type: 'blob',
              content: updatedIndexJson,
            },
          ]
        : []),
    ];

    const treeRes = await safeFetch(fetchImpl, `${GITHUB_API_BASE}/git/trees`, {
      method: 'POST',
      headers: buildHeaders(cleanToken, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        base_tree: baseTreeSha,
        tree: treeItems,
      }),
    });
    if (!treeRes.ok) throw await mapPublishHttpError(treeRes);
    const treeData = (await treeRes.json()) as { sha?: string };
    if (!treeData?.sha) {
      throw new GitHubPublishError('unknown', 'Kon nieuwe Git-tree niet aanmaken.');
    }

    const newCommitRes = await safeFetch(
      fetchImpl,
      `${GITHUB_API_BASE}/git/commits`,
      {
        method: 'POST',
        headers: buildHeaders(cleanToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          message,
          tree: treeData.sha,
          parents: [headCommitSha],
        }),
      }
    );
    if (!newCommitRes.ok) throw await mapPublishHttpError(newCommitRes);
    const newCommitData = (await newCommitRes.json()) as {
      sha?: string;
      html_url?: string;
    };
    const newCommitSha = newCommitData?.sha;
    if (!newCommitSha) {
      throw new GitHubPublishError('unknown', 'Kon commit niet aanmaken op GitHub.');
    }

    const patchRefRes = await safeFetch(
      fetchImpl,
      `${GITHUB_API_BASE}/git/refs/heads/${GITHUB_REPO_BRANCH}`,
      {
        method: 'PATCH',
        headers: buildHeaders(cleanToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ sha: newCommitSha, force: false }),
      }
    );
    if (!patchRefRes.ok) throw await mapPublishHttpError(patchRefRes);

    return {
      commitSha: newCommitSha,
      commitUrl:
        newCommitData?.html_url ??
        `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/commit/${newCommitSha}`,
      updatedIndex: Boolean(updatedIndexJson),
    };
  }

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await publishOnce();
    } catch (err) {
      if (
        attempt === 0 &&
        err instanceof GitHubPublishError &&
        err.code === 'conflict'
      ) {
        continue;
      }
      throw err;
    }
  }

  throw new GitHubPublishError(
    'conflict',
    'GitHub was net bijgewerkt met een eerdere wijziging. Probeer het nog een keer.'
  );
}
