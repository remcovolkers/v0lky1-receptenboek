/**
 * Zorgt dat een Vite `BASE_URL` altijd zowel met `/` begint als eindigt
 * (bijv. `/` voor lokaal, `/v0lky1-receptenboek/` voor GitHub Pages).
 *
 * Belangrijk voor geïnstalleerde PWA's (Chrome/Edge desktop & Android):
 * het manifest gebruikt `"scope": "./"`, wat op GitHub Pages oplost naar
 * `https://<user>.github.io/<repo>/` (MET afsluitende slash).
 * Als React Router een `basename` zonder afsluitende slash krijgt, navigeert
 * `<Link to="/">` naar `/<repo>` (zonder slash), wat buiten de PWA-scope valt
 * en direct de grijze out-of-scope URL-balk opent.
 */
export function getRouterBasename(baseUrl?: string): string {
  const trimmed = (baseUrl ?? '/').trim();
  if (!trimmed || trimmed === '/') {
    return '/';
  }
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

/**
 * Controleert of `pathname` precies het subpath zonder afsluitende slash is
 * (bijv. `/v0lky1-receptenboek` bij basename `/v0lky1-receptenboek/`).
 * Retourneert dan het genormaliseerde pad met afsluitende slash, anders `null`.
 */
export function normalizeBaseUrlPath(
  pathname: string,
  basename: string
): string | null {
  if (basename === '/' || !basename.endsWith('/')) {
    return null;
  }
  const withoutTrailingSlash = basename.slice(0, -1);
  if (pathname.toLowerCase() === withoutTrailingSlash.toLowerCase()) {
    return basename;
  }
  return null;
}

/**
 * Normaliseert de actuele URL (en eventuele oude browser-history `popstate`-entries)
 * naar het pad met afsluitende slash voordat `<BrowserRouter>` de locatie uitleest.
 */
export function installBasePathTrailingSlashGuard(baseUrl?: string): void {
  if (typeof window === 'undefined') return;
  const basename = getRouterBasename(baseUrl);
  if (basename === '/') return;

  const ensureTrailingSlash = () => {
    const normalized = normalizeBaseUrlPath(window.location.pathname, basename);
    if (normalized) {
      window.history.replaceState(
        window.history.state,
        '',
        `${normalized}${window.location.search}${window.location.hash}`
      );
    }
  };

  ensureTrailingSlash();
  window.addEventListener('popstate', ensureTrailingSlash, { capture: true });
}
