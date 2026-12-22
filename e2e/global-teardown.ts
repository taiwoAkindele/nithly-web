import { execFileSync } from 'node:child_process';
import { serverDirectory, stackServices } from './stack';

/** Stops and removes only the test stack's containers; its database lived in memory. */
const globalTeardown = () => {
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
