import { describe, expect, it } from 'vitest';
import policy from '../../deploy/security-headers.json';
import vercel from '../../vercel.json';
import vercelText from '../../vercel.json?raw';

/**
 * vercel.json is how Vercel applies the hosting contract (nithly-server/docs/deployment.md): the
 * header policy on every response, and the dashboard's routes served from index.html. The
 * dashboard calls the API on its own origin (VITE_API_ORIGIN), so Vercel forwards nothing and
 * names no API. These checks keep it in step with deploy/security-headers.json.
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
  it('sends exactly the header policy, with its cache rule, on every path', () => {
    for (const path of ['/', '/organizations', '/api/v1/session']) {
      expect(headersFor(path), path).toEqual({
        ...policy.headers,
        'Cache-Control': policy.cache.default,
      });
    }
    expect(headersFor('/assets/index-abc123.js')).toEqual({
      ...policy.headers,
      'Cache-Control': policy.cache.immutable,
    });
    expect(policy.cache.immutablePrefix).toBe('/assets/');
  });

  it('forwards nothing to another host and names no API', () => {
    expect(vercel.rewrites.every(({ destination }) => destination.startsWith('/'))).toBe(true);
    expect('routes' in vercel || 'redirects' in vercel).toBe(false);
    const addresses = vercelText.match(/[a-z]+:\/\/[^\s"']+/gi) ?? [];
    expect(addresses).toEqual(['https://openapi.vercel.sh/vercel.json']);
  });

  it('serves the dashboard for its routes, but never for /api or a missing asset', () => {
    expect(vercel.rewrites).toHaveLength(1);
    const [fallback] = vercel.rewrites;
    expect(fallback?.destination).toBe('/index.html');
    const source = fallback?.source ?? '';
    expect(matches(source, '/organizations/abc/forms')).toBe(true);
    expect(matches(source, '/')).toBe(true);
    // The dashboard host has no API: a stale /api call gets a 404, not the page.
    expect(matches(source, '/api/v1/session')).toBe(false);
    expect(matches(source, '/assets/missing.js')).toBe(false);
  });

  it('allows connections over HTTPS only; the build narrows them to the configured API', () => {
    const csp = policy.headers['Content-Security-Policy'];
    expect(/connect-src ([^;]*)/.exec(csp)?.[1]).toBe("'self' https:");
  });
});
