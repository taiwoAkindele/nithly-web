import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

type HeaderPolicy = {
  headers: Record<string, string>;
  cache: { immutablePrefix: string; immutable: string; default: string };
};

/**
 * Serves the built dashboard (`vite preview`) with deploy/security-headers.json, the policy any
 * production host applies, so the browser tests run against the same headers. `/api` is the API's
 * own: its responses keep the headers the API sends.
 */
const securityHeaders = (): Plugin => ({
  name: 'nithly-security-headers',
  configurePreviewServer(server) {
    const policy = JSON.parse(
      readFileSync(new URL('./deploy/security-headers.json', import.meta.url), 'utf8'),
    ) as HeaderPolicy;
    server.middlewares.use((request, response, next) => {
      const path = request.url ?? '/';
      if (path === '/api' || path.startsWith('/api/')) return next();
      for (const [name, value] of Object.entries(policy.headers)) response.setHeader(name, value);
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

// The backend is a separate repository. In development, /api is forwarded to it
// so the browser stays on one origin, matching production (SAD §01).
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), tailwindcss(), securityHeaders()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': env['API_PROXY_TARGET'] ?? 'http://localhost:3000',
      },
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
    },
  };
});
