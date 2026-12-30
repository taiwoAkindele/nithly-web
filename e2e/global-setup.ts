import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { serverDirectory, stackServices, statePath } from './stack';

/** Starts the isolated test stack and seeds it with synthetic data. */
const globalSetup = () => {
  const compose = (...args: string[]) =>
    execFileSync('docker', ['compose', '--profile', 'e2e', ...args], {
      cwd: serverDirectory,
      env: { ...process.env, COMPOSE_BAKE: 'false' },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    });
  compose('up', '--detach', '--build', '--wait', ...stackServices);
  const seed = compose('exec', '-T', 'api-e2e', 'node', 'scripts/e2e-seed.mjs');
  // The workspace is let into customer email as support does it, with the support command.
  const { orgId } = JSON.parse(seed.trim().split('\n').at(-1) ?? '{}') as { orgId: string };
  compose(
    ...['exec', '-T', 'api-e2e', 'node', 'dist/scripts/email-sending.js', '--workspace', orgId],
    ...['--action', 'allow', '--operator', 'e2e', '--reference', 'E2E-1'],
    ...['--apply', '--confirm', 'nithly_marketing_test'],
  );
  mkdirSync(fileURLToPath(new URL('.', statePath('seed.json'))), { recursive: true });
  writeFileSync(statePath('seed.json'), seed.trim().split('\n').at(-1) ?? '{}');
};

export default globalSetup;
