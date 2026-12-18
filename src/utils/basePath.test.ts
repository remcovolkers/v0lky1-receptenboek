import { describe, expect, it } from 'vitest';
import { getRouterBasename, normalizeBaseUrlPath } from './basePath';

describe('basePath helpers voor PWA manifest scope', () => {
  it('behoudt afsluitende slash op subpath-deployments zoals GitHub Pages', () => {
    expect(getRouterBasename('/v0lky1-receptenboek/')).toBe('/v0lky1-receptenboek/');
    expect(getRouterBasename('/v0lky1-receptenboek')).toBe('/v0lky1-receptenboek/');
    expect(getRouterBasename('v0lky1-receptenboek')).toBe('/v0lky1-receptenboek/');
    expect(getRouterBasename('/')).toBe('/');
    expect(getRouterBasename('')).toBe('/');
    expect(getRouterBasename(undefined)).toBe('/');
  });

  it('normaliseert exact het subpath zonder trailing slash naar binnen de PWA-scope', () => {
    const base = '/v0lky1-receptenboek/';

    expect(normalizeBaseUrlPath('/v0lky1-receptenboek', base)).toBe(
      '/v0lky1-receptenboek/'
    );
    expect(normalizeBaseUrlPath('/V0LKY1-Receptenboek', base)).toBe(
      '/v0lky1-receptenboek/'
    );

    // Al binnen scope of andere route -> ongemoeid laten
    expect(normalizeBaseUrlPath('/v0lky1-receptenboek/', base)).toBeNull();
    expect(normalizeBaseUrlPath('/v0lky1-receptenboek/boodschappen', base)).toBeNull();
    expect(normalizeBaseUrlPath('/v0lky1-receptenboek/recept/hutspot', base)).toBeNull();
    expect(normalizeBaseUrlPath('/v0lky1-receptenboek-ander', base)).toBeNull();
    expect(normalizeBaseUrlPath('/', '/')).toBeNull();
  });
});
