import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The isolated test stack: compose services in nithly-server, profile e2e. */
export const serverDirectory = fileURLToPath(new URL('../../nithly-server/', import.meta.url));
export const stackServices = ['api-e2e', 'mongo-e2e', 'mongo-e2e-init', 'mailpit-e2e'];
/** The stack's API, which the built dashboard calls directly (VITE_API_ORIGIN), as deployed. */
export const apiOrigin = 'http://localhost:3100';
export const formsOrigin = 'http://forms.localhost:3100';
/** Asks for the contract the dashboard reads (src/api/transport.ts). */
export const accept = { Accept: 'application/json;v=3' };
export const mailpit = 'http://127.0.0.1:8026';

/** Files the run keeps for itself: the seed, signed-in sessions, results. Never committed. */
export const statePath = (name: string) => new URL(`./.state/${name}`, import.meta.url);

export type Seed = {
  orgId: string;
  websiteId: string;
  hostname: string;
  owner: { id: string; email: string };
  member: { id: string; email: string };
  password: string;
};

export const readSeed = (): Seed =>
  JSON.parse(readFileSync(statePath('seed.json'), 'utf8')) as Seed;

export const ownerState = fileURLToPath(statePath('owner.json'));
export const memberState = fileURLToPath(statePath('member.json'));
