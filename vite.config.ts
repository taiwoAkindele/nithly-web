import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import {
  checkPreviewTarget,
  connectSources,
  previewHeaderCsp,
  readApiOrigin,
} from './src/api/api-origin.ts';

type HeaderPolicy = {
  headers: Record<string, string>;
  cache: { immutablePrefix: string; immutable: string; default: string };
};

/**
 * Serves the built dashboard (`vite preview`) with deploy/security-headers.json, the policy any
 * production host applies, so the browser tests run against the same headers. The one difference:
 * a plain-HTTP API on this machine (the test stack's) is added to connect-src, which deployed
 * hosts limit to HTTPS.
 */
const securityHeaders = (apiOrigin: string | undefined): Plugin => ({
  name: 'nithly-security-headers',
  configurePreviewServer(server) {
    const policy = JSON.parse(
      readFileSync(new URL('./deploy/security-headers.json', import.meta.url), 'utf8'),
    ) as HeaderPolicy;
    const headers = { ...policy.headers };
    const csp = headers['Content-Security-Policy'];
    if (apiOrigin && csp) headers['Content-Security-Policy'] = previewHeaderCsp(csp, apiOrigin);
    server.middlewares.use((request, response, next) => {
      const path = request.url ?? '/';
      for (const [name, value] of Object.entries(headers)) response.setHeader(name, value);
      response.setHeader(
        'Cache-Control',
        path.startsWith(policy.cache.immutablePrefix)
          ? policy.cache.immutable
          : policy.cache.default,
      );
      next();
    });
  },
});

/**
 * Puts the API's origin in a Content Security Policy at the top of the built index.html, before
 * any script, so the page may connect to its own origin and that API only. Built files are the
 * same on every host; the header policy (`connect-src 'self' https:`) can't name the API, and the
 * browser enforces both. Development serves no policy, as before.
 */
const apiConnectPolicy = (apiOrigin: string): Plugin => ({
  name: 'nithly-api-connect-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content: `connect-src ${connectSources(apiOrigin)}`,
      },
      injectTo: 'head-prepend',
    },
  ],
});

/**
 * The backend is a separate repository. The dashboard calls it on its own origin,
 * VITE_API_ORIGIN, which must be set for the development server and every build (in .env.local
 * locally, in each Vercel environment when deployed). Vitest sets a synthetic one.
 */
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const testing = mode === 'test';
  const apiOrigin = testing ? undefined : readApiOrigin(env['VITE_API_ORIGIN']);
  if (apiOrigin) {
    checkPreviewTarget(apiOrigin, {
      environment: env['VERCEL_ENV'],
      productionHost: env['VERCEL_PROJECT_PRODUCTION_URL'],
    });
  }
  return {
    plugins: [
      react(),
      tailwindcss(),
      securityHeaders(apiOrigin),
      ...(apiOrigin ? [apiConnectPolicy(apiOrigin)] : []),
    ],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      port: 5173,
      strictPort: true,
    },
    build: {
      sourcemap: false,
      // Keep SVG logos as separate files, never inlined as data: URLs (strict CSP).
      assetsInlineLimit: 0,
    },
    test: {
      environment: 'jsdom',
      setupFiles: ['./src/test/setup.ts'],
      css: false,
      // Synthetic, on a reserved domain: the tests never reach an API.
      env: { VITE_API_ORIGIN: 'https://api.example.test' },
    },
  };
});
