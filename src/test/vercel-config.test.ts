import { describe, expect, it } from 'vitest';
import policy from '../../deploy/security-headers.json';
import vercel from '../../vercel.json';

/**
 * vercel.json is how Vercel applies the hosting contract (nithly-server/docs/deployment.md): the
 * header policy on the dashboard files, nothing added to /api, and /api forwarded to the API of the
 * same environment. These checks keep it in step with deploy/security-headers.json.
 */

type Rule = { source: string; headers: { key: string; value: string }[] };
const rules: Rule[] = vercel.headers;

/** Vercel sources here are plain path regular expressions (no named parameters). */
const matches = (source: string, path: string) => new RegExp(`^${source}$`).test(path);
const headersFor = (path: string) =>
  Object.fromEntries(
    rules
      .filter(({ source }) => matches(source, path))
      .flatMap(({ headers }) => headers.map(({ key, value }) => [key, value])),
  );

describe('vercel.json', () => {
  it('sends exactly the header policy, with its cache rule, on pages and assets', () => {
    expect(headersFor('/organizations')).toEqual({
      ...policy.headers,
      'Cache-Control': policy.cache.default,
    });
    expect(headersFor('/')).toEqual({ ...policy.headers, 'Cache-Control': policy.cache.default });
    expect(headersFor('/assets/index-abc123.js')).toEqual({
      ...policy.headers,
      'Cache-Control': policy.cache.immutable,
    });
    expect(policy.cache.immutablePrefix).toBe('/assets/');
  });

  it('adds no header to the API, which sends its own', () => {
    expect(headersFor('/api/v1/session')).toEqual({});
    expect(headersFor('/api/v1/auth/callback')).toEqual({});
  });

  it('forwards /api only for the two dashboard hosts, each to its own environment', () => {
    const external = vercel.rewrites.filter(({ destination }) => destination.startsWith('https:'));
    const hosts = external.map(({ has }) => has?.[0]?.value);
    expect(hosts).toEqual(['app.staging.nithly.com', 'app.nithly.com']);
    for (const { source, has, destination } of external) {
      expect(source).toBe('/api/:path*');
      expect(has).toHaveLength(1);
      expect(has?.[0]?.type).toBe('host');
      const target = new URL(destination);
      expect(target.pathname).toBe('/api/:path*');
      // The API's own custom domain or its Render address; never a dashboard host (a loop).
      expect(target.hostname).toMatch(
        /^(?:api\.(?:staging\.)?nithly\.com|[a-z0-9-]+\.onrender\.com)$/,
      );
      expect(hosts).not.toContain(target.hostname);
      // A staging dashboard must never reach the production API, nor the reverse.
      const staging = has?.[0]?.value.includes('.staging.') ?? false;
      expect(/[.-]staging[.-]/.test(target.hostname)).toBe(staging);
    }
  });

  it('serves the dashboard for its routes, but never for /api or a missing asset', () => {
    const fallback = vercel.rewrites.find(({ destination }) => destination === '/index.html');
    expect(fallback).toBeDefined();
    const source = fallback?.source ?? '';
    expect(matches(source, '/organizations/abc/forms')).toBe(true);
    expect(matches(source, '/')).toBe(true);
    expect(matches(source, '/api/v1/session')).toBe(false);
    expect(matches(source, '/assets/missing.js')).toBe(false);
  });
});
