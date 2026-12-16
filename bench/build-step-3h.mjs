import { mkdtemp, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, normalizePath } from 'vite';

const root = fileURLToPath(new URL('..', import.meta.url));
const benchmarkDirectory = await mkdtemp(join(await realpath(tmpdir()), 'nithly-step3h-build-'));
const seedPath = JSON.stringify(normalizePath(join(root, 'bench', 'step-3h-seed.ts')));
const dataPath = JSON.stringify(normalizePath(join(root, 'bench', 'step-3h-data.ts')));

const replaceOnce = (source, from, to) => {
  if (source.split(from).length !== 2)
    throw new Error(`Benchmark transform no longer matches: ${from}`);
  return source.replace(from, to);
};

await build({
  root,
  mode: 'production',
  configFile: join(root, 'vite.config.ts'),
  // STEP3H_READABLE=1 keeps function names for CPU-profile attribution only;
  // timings from that build are not comparable with the minified one.
  build: {
    outDir: benchmarkDirectory,
    emptyOutDir: false,
    ...(process.env.STEP3H_READABLE ? { minify: false } : {}),
  },
  plugins: [
    {
      name: 'nithly-step-3h-audit-build',
      enforce: 'pre',
      transform(source, path) {
        const id = normalizePath(path);
        if (id.endsWith('/src/accounts/workspaces.ts')) {
          return (
            `import { auditSeed } from ${dataPath};\n` +
            replaceOnce(
              source,
              'const seedFor = (accountId: AccountId): Seed => {',
              'const seedFor = (accountId: AccountId): Seed => {\n  const audit = auditSeed(accountId);\n  if (audit) return audit;',
            )
          );
        }
        // The demo caps each account at 200 contacts and 200 shares in effect.
        // The audit volume (1,000 contacts, 250 outgoing shares) needs a higher cap here only.
        // Step 3G kept the cap in the sharing service; Step 3H moved it to safeguards.ts.
        if (id.endsWith('/src/sharing/safeguards.ts'))
          return replaceOnce(
            source,
            'export const SHARING_LIMIT = 200;',
            'export const SHARING_LIMIT = 2_000;',
          );
        if (id.endsWith('/src/sharing/sharing-service.ts') && source.includes('const limit = 200;'))
          return replaceOnce(source, 'const limit = 200;', 'const limit = 2_000;');
        if (id.endsWith('/src/attachments/model.ts')) {
          // Seed files quickly. Interaction trials do not time the synthetic transfer delay.
          return replaceOnce(source, 'stepMs: 220,', 'stepMs: 0,');
        }
        if (id.endsWith('/src/main.tsx')) {
          return replaceOnce(
            source,
            'createRoot(root).render(',
            `void import(${seedPath}).then(({ prepareAudit }) => prepareAudit()).then(() => createRoot(root).render(`,
          )
            .trimEnd()
            .replace(/\);$/, '));');
        }
      },
    },
  ],
});

console.log(`Benchmark-only output: ${benchmarkDirectory}`);
