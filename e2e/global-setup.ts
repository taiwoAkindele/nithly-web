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
  // Customer email is set up as support does it, with the support command.
  const { orgId } = JSON.parse(seed.trim().split('\n').at(-1) ?? '{}') as { orgId: string };
  const support = (...options: string[]) =>
    compose(
      ...['exec', '-T', 'api-e2e', 'node', 'dist/scripts/email-sending.js', ...options],
      ...['--operator', 'e2e', '--reference', 'E2E-1'],
      ...['--apply', '--confirm', 'nithly_marketing_test'],
    );
  // Seeding empties the database under a running server, which is what a restored backup looks
  // like: the server would send nothing until someone says that it wasn't one.
  support('--action', 'not-restored');
  support('--workspace', orgId, '--action', 'allow');
  mkdirSync(fileURLToPath(new URL('.', statePath('seed.json'))), { recursive: true });
  writeFileSync(statePath('seed.json'), seed.trim().split('\n').at(-1) ?? '{}');
};

export default globalSetup;
