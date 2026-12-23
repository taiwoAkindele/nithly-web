/**
 * Where the dashboard calls the API: `VITE_API_ORIGIN`, set for each deployment (local
 * development, staging, production) and built into the bundle. Nothing here names a domain or
 * derives the address from the dashboard's own host name. The build, the development server and
 * the bundle all read it through `readApiOrigin`, so a missing or malformed value stops the build
 * with a message that says which variable to fix.
 *
 * No imports: vite.config.ts and the browser tests load this file too.
 */

export class ApiOriginError extends Error {
  override name = 'ApiOriginError';
}

const isLoopback = (hostname: string) =>
  hostname === 'localhost' || hostname === '[::1]' || /^127(?:\.\d{1,3}){3}$/.test(hostname);

/**
 * An origin and nothing more (`https://api.example.com`: no path, query or trailing slash),
 * over HTTPS, or plain HTTP on this machine only. The value is never echoed in the message.
 */
export const readApiOrigin = (value: unknown): string => {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ApiOriginError(
      'VITE_API_ORIGIN is not set. Set it to the API’s origin, for example http://localhost:3000 in .env.local.',
    );
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ApiOriginError('VITE_API_ORIGIN is not a valid URL.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== value) {
    throw new ApiOriginError(
      'VITE_API_ORIGIN must be an origin only, such as https://api.example.com, with no path or trailing slash.',
    );
  }
  if (url.protocol === 'http:' && !isLoopback(url.hostname)) {
    throw new ApiOriginError('VITE_API_ORIGIN must use HTTPS outside this machine (localhost).');
  }
  return url.origin;
};

/** A host name's parent domain: `app.example.com` → `example.com`. */
const parentOf = (hostname: string) => hostname.split('.').slice(1).join('.');

/**
 * Refuses a preview build aimed at the production API. On Vercel, `VERCEL_ENV` says which kind
 * of deployment is being built and `VERCEL_PROJECT_PRODUCTION_URL` names the production
 * dashboard's host (both set by Vercel, not by us). The production API sits beside the
 * production dashboard (`api.example.com` beside `app.example.com`), so a preview's API must not
 * be the production dashboard itself or share its parent domain. Staging, one level down
 * (`api.staging.example.com`), passes. Outside Vercel there's nothing to compare, so it passes.
 *
 * This is one layer: the production API also answers only its own dashboard's origin (CORS and
 * the Origin check), and its cookie is never sent to another site.
 */
export const checkPreviewTarget = (
  apiOrigin: string,
  vercel: { environment?: string | undefined; productionHost?: string | undefined },
) => {
  const { environment, productionHost } = vercel;
  if (environment !== 'preview' || !productionHost) {
    return;
  }
  const production = productionHost.toLowerCase();
  const api = new URL(apiOrigin).hostname;
  const parent = parentOf(production);
  if (api === production || (parent.includes('.') && parentOf(api) === parent)) {
    throw new ApiOriginError(
      'This preview build’s VITE_API_ORIGIN is the production API. Set Preview’s VITE_API_ORIGIN to the staging API in Vercel.',
    );
  }
};

/**
 * The dashboard's connect-src, fixed when the bundle is built: its own origin and the API's. It
 * goes in a <meta> policy at the top of index.html, which narrows the header policy's
 * `connect-src 'self' https:` to exactly this API (a browser enforces both policies).
 */
export const connectSources = (apiOrigin: string) => `'self' ${apiOrigin}`;

/**
 * The header policy as `vite preview` serves it for the browser tests: identical, except that a
 * plain-HTTP API on this machine is added to connect-src, which otherwise allows HTTPS only.
 */
export const previewHeaderCsp = (policyCsp: string, apiOrigin: string) =>
  new URL(apiOrigin).protocol === 'http:'
    ? policyCsp.replace(/(connect-src [^;]*)/, `$1 ${apiOrigin}`)
    : policyCsp;
