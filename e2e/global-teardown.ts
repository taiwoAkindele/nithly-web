import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { serverDirectory, stackServices } from './stack';

const state = resolve(import.meta.dirname, '.state');
const failures = resolve(state, 'failures');
/** How many failed runs are kept, the latest. */
const runsKept = 10;

/**
 * The next run clears its own results, and with them why this one failed. So what failed is copied
 * first: a test that fails now and then can be looked into afterwards. Nothing of it is committed.
 */
const keepFailures = () => {
  const results = resolve(state, 'results');
  const failed = existsSync(results)
    ? readdirSync(results).filter((name) => existsSync(resolve(results, name, 'trace.zip')))
    : [];
  if (failed.length === 0) {
    return;
  }
  const run = new Date().toISOString().replace(/[:.]/gu, '-');
  for (const name of failed) {
    cpSync(resolve(results, name), resolve(failures, run, name), { recursive: true });
  }
  for (const old of readdirSync(failures).sort().slice(0, -runsKept)) {
    rmSync(resolve(failures, old), { recursive: true });
  }
  process.stdout.write(`Kept what failed in e2e/.state/failures/${run}\n`);
};

/** Stops and removes only the test stack's containers; its database lived in memory. */
const globalTeardown = () => {
  try {
    keepFailures();
  } catch (error) {
    process.stderr.write(`What failed couldn’t be kept: ${String(error)}\n`);
  }
  if (process.env['E2E_KEEP_STACK'] === '1') {
    return;
  }
  execFileSync(
    'docker',
    ['compose', '--profile', 'e2e', 'rm', '--stop', '--force', '--volumes', ...stackServices],
    { cwd: serverDirectory, stdio: 'inherit' },
  );
};

export default globalTeardown;
