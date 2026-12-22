import { Recipe, RecipeIndex, RecipeIndexEntry } from '../types/recipe';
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

function mapPublishHttpError(response: Response): GitHubPublishError {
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
    return await fetchImpl(url, init);
  } catch {
    throw new GitHubPublishError(
      'network',
      'Geen verbinding met GitHub — controleer je internetverbinding.'
    );
  }
}

function indexEntryNeedsUpdate(
  index: RecipeIndex,
  recipe: Recipe
): { needsUpdate: boolean; updatedIndexJson: string | null } {
  const idx = index.recepten.findIndex((e) => e.id === recipe.id);
  if (idx < 0) {
    return { needsUpdate: false, updatedIndexJson: null };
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

  const nextEntry: RecipeIndexEntry = {
    id: current.id,
    bestand: current.bestand,
    titel: recipe.titel,
    categorie: recipe.categorie,
    ...(recipeKeukens.length > 0 ? { keukens: recipeKeukens } : {}),
    effort: recipe.effort,
    ...(current.rol !== undefined || recipe.rol !== undefined
      ? { rol: recipe.rol }
      : {}),
    basisPersonen: recipe.basisPersonen,
    bereidingstijd: recipe.bereidingstijd,
    extraKostenSchatting: recipe.extraKostenSchatting,
  };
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
  fetchImpl = fetch,
}: {
  token: string;
  recipe: Recipe;
  commitMessage?: string;
  fetchImpl?: typeof fetch;
}): Promise<PublishRecipeResult> {
  const cleanToken = token.trim();
  if (!cleanToken) {
    throw new GitHubPublishError(
      'unauthorized',
      'Koppel eerst een GitHub recept-token in Sync & AI om recepten definitief op te slaan.'
    );
  }

  const validation = validateFullRecipe(recipe);
  if (!validation.valid) {
    throw new GitHubPublishError(
      'validation',
      `Recept kan nog niet definitief opgeslagen worden: ${validation.errors[0]}`
    );
  }

  const recipePath = `data/recepten/${recipe.id}.json`;
  const indexPath = 'data/recepten/index.json';
  const serializedRecipe = serializeCanonicalRecipeJson(recipe);
  const message =
    commitMessage?.trim() || `recept(${recipe.id}): blijvende aanpassing uit kookassistent`;

  // 1. Haal actuele file-sha van recept + index op
  const recipeRes = await safeFetch(
    fetchImpl,
    `${GITHUB_API_BASE}/contents/${encodeURIComponent(recipePath).replace(/%2F/g, '/')}?ref=${GITHUB_REPO_BRANCH}`,
    { method: 'GET', headers: buildHeaders(cleanToken) }
  );
  if (!recipeRes.ok) throw mapPublishHttpError(recipeRes);
  const recipeFile = (await recipeRes.json()) as { sha?: string };
  if (!recipeFile?.sha) {
    throw new GitHubPublishError(
      'unknown',
      'Kon de huidige versie van dit recept op GitHub niet uitlezen.'
    );
  }

  const indexRes = await safeFetch(
    fetchImpl,
    `${GITHUB_API_BASE}/contents/${indexPath}?ref=${GITHUB_REPO_BRANCH}`,
    { method: 'GET', headers: buildHeaders(cleanToken) }
  );
  let updatedIndexJson: string | null = null;
  if (indexRes.ok) {
    const indexFile = (await indexRes.json()) as { content?: string };
    if (typeof indexFile?.content === 'string') {
      try {
        const parsedIndex = JSON.parse(
          decodeUtf8Base64(indexFile.content)
        ) as RecipeIndex;
        const check = indexEntryNeedsUpdate(parsedIndex, recipe);
        if (check.needsUpdate) {
          updatedIndexJson = check.updatedIndexJson;
        }
      } catch {
        // Als index niet parsebaar is, val terug op alleen het receptbestand
      }
    }
  }

  // 2a. Alleen receptbestand gewijzigd → 1 schone PUT /contents
  if (!updatedIndexJson) {
    const putRes = await safeFetch(
      fetchImpl,
      `${GITHUB_API_BASE}/contents/${encodeURIComponent(recipePath).replace(/%2F/g, '/')}`,
      {
        method: 'PUT',
        headers: buildHeaders(cleanToken, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          message,
          content: encodeUtf8Base64(serializedRecipe),
          sha: recipeFile.sha,
          branch: GITHUB_REPO_BRANCH,
        }),
      }
    );
    if (!putRes.ok) throw mapPublishHttpError(putRes);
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

  // 2b. Zowel recept als index.json gewijzigd → 1 atomaire commit via Git Data API zodat CI altijd groen blijft
  const refRes = await safeFetch(
    fetchImpl,
    `${GITHUB_API_BASE}/git/ref/heads/${GITHUB_REPO_BRANCH}`,
    { method: 'GET', headers: buildHeaders(cleanToken) }
  );
  if (!refRes.ok) throw mapPublishHttpError(refRes);
  const refData = (await refRes.json()) as { object?: { sha?: string } };
  const headCommitSha = refData?.object?.sha;
  if (!headCommitSha) {
    throw new GitHubPublishError('unknown', 'Kon HEAD-commit van main niet bepalen.');
  }

  const commitRes = await safeFetch(
    fetchImpl,
    `${GITHUB_API_BASE}/git/commits/${headCommitSha}`,
    { method: 'GET', headers: buildHeaders(cleanToken) }
  );
  if (!commitRes.ok) throw mapPublishHttpError(commitRes);
  const commitData = (await commitRes.json()) as { tree?: { sha?: string } };
  const baseTreeSha = commitData?.tree?.sha;
  if (!baseTreeSha) {
    throw new GitHubPublishError('unknown', 'Kon Git-tree van main niet bepalen.');
  }

  const treeRes = await safeFetch(fetchImpl, `${GITHUB_API_BASE}/git/trees`, {
    method: 'POST',
    headers: buildHeaders(cleanToken, { 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      base_tree: baseTreeSha,
      tree: [
        {
          path: recipePath,
          mode: '100644',
          type: 'blob',
          content: serializedRecipe,
        },
        {
          path: indexPath,
          mode: '100644',
          type: 'blob',
          content: updatedIndexJson,
        },
      ],
    }),
  });
  if (!treeRes.ok) throw mapPublishHttpError(treeRes);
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
  if (!newCommitRes.ok) throw mapPublishHttpError(newCommitRes);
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
  if (!patchRefRes.ok) throw mapPublishHttpError(patchRefRes);

  return {
    commitSha: newCommitSha,
    commitUrl:
      newCommitData?.html_url ??
      `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/commit/${newCommitSha}`,
    updatedIndex: true,
  };
}
