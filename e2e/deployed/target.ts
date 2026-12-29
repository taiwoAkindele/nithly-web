import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { request, type APIRequestContext } from '@playwright/test';
import { previewHeaderCsp } from '../../src/api/api-origin.ts';
import { organization, session, websitePage } from '../../src/api/contracts/contracts';
import { headerPolicy } from '../headers';
import { accept, statePath } from '../stack';

/**
 * The deployed verification mode (E2E_TARGET=deployed; docs/deployed-testing.md). It reaches the
 * target only as a user would, through the dashboard, its API and the public forms host: it never starts
 * Docker, seeds, resets or reads a database, and it bypasses no security. Every record it creates
 * carries the run's ID and lives in the synthetic workspace the fixture tool made
 * (support:provision-synthetic), which the checks below confirm before anything signs in to the
 * browser.
 */
export const syntheticWorkspaceName = 'Nithly verification (synthetic)';
const synthetic = /@([a-z0-9-]+\.)*(test|example|invalid|example\.(com|net|org))$/i;

const isLoopback = (hostname: string) =>
  hostname === 'localhost' ||
  hostname.endsWith('.localhost') ||
  /^127\.\d+\.\d+\.\d+$/.test(hostname) ||
  hostname === '[::1]';

const required = (name: string) => {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Set ${name} for the deployed verification run.`);
  return value;
};

export const deployedTarget = () => {
  const baseUrl = new URL(required('E2E_BASE_URL'));
  const apiOrigin = new URL(required('E2E_API_ORIGIN'));
  const formsOrigin = new URL(required('E2E_FORMS_ORIGIN'));
  const target = {
    baseUrl: baseUrl.origin,
    /** The API the dashboard calls (its VITE_API_ORIGIN). */
    apiOrigin: apiOrigin.origin,
    formsOrigin: formsOrigin.origin,
    workspaceId: required('E2E_WORKSPACE_ID'),
    owner: required('E2E_OWNER_EMAIL').toLowerCase(),
    member: required('E2E_MEMBER_EMAIL').toLowerCase(),
    password: required('E2E_PASSWORD'),
  };
  // Plain HTTP only for a stack on this machine (both hosts loopback names), and only when asked
  // for: a way to try this mode against the local compose stack, never a deployment.
  const origins = [baseUrl, apiOrigin, formsOrigin];
  const loopback = origins.every(({ hostname }) => isLoopback(hostname));
  const insecureAllowed = loopback && process.env['E2E_ALLOW_LOOPBACK_HTTP'] === '1';
  if (origins.some(({ protocol }) => protocol !== 'https:') && !insecureAllowed) {
    throw new Error(
      'A deployed run needs HTTPS for E2E_BASE_URL, E2E_API_ORIGIN and E2E_FORMS_ORIGIN.',
    );
  }
  if (baseUrl.hostname === formsOrigin.hostname || apiOrigin.hostname === formsOrigin.hostname) {
    throw new Error('The forms host must have a host name of its own.');
  }
  if (!synthetic.test(target.owner) || !synthetic.test(target.member)) {
    throw new Error(
      'The run signs in only to synthetic accounts, on domains reserved for testing.',
    );
  }
  return target;
};
export type DeployedTarget = ReturnType<typeof deployedTarget>;

export type DeployedState = {
  runId: string;
  orgId: string;
  websiteId: string;
  websiteName: string;
  hostname: string;
};
const stateFile = statePath('deployed.json');
export const readDeployedState = () => JSON.parse(readFileSync(stateFile, 'utf8')) as DeployedState;
export const writeDeployedState = (state: DeployedState) => {
  mkdirSync(fileURLToPath(new URL('.', stateFile)), { recursive: true });
  writeFileSync(stateFile, JSON.stringify(state));
};

/** The run's records are named with this, and clean-up touches nothing else. */
export const runPrefix = (runId: string) => `e2e-${runId}`;
/** The person who answers this run's form. */
export const runRespondent = (runId: string) => `${runPrefix(runId)}@verify.example.test`;

/**
 * The header policy this target must send, exactly. Only `vite preview` on this machine differs:
 * it also names the local stack's plain-HTTP API.
 */
export const expectedHeaders = ({ apiOrigin }: Pick<DeployedTarget, 'apiOrigin'>) =>
  Object.entries(headerPolicy.headers).map(
    ([name, value]) =>
      [
        name,
        name === 'Content-Security-Policy' ? previewHeaderCsp(value, apiOrigin) : value,
      ] as const,
  );

/** An API client for one person, signed in through the product's own sign-in. */
export const signedIn = async (target: DeployedTarget, email: string) => {
  // The API, as the dashboard calls it: on its own origin, with the dashboard's Origin.
  const api = await request.newContext({
    baseURL: target.apiOrigin,
    extraHTTPHeaders: { ...accept, Origin: target.baseUrl },
  });
  const signIn = await api.post('/api/v1/auth/password/sign-in', {
    data: { email, password: target.password },
  });
  if (!signIn.ok())
    throw new Error(`Sign-in for the synthetic account failed (${signIn.status()}).`);
  const current = session.parse(await (await api.get('/api/v1/session')).json());
  if (current.user.email.toLowerCase() !== email) {
    throw new Error('The session belongs to someone other than the synthetic account.');
  }
  return api;
};

const expectOk = async (api: APIRequestContext, path: string) => {
  const response = await api.get(path);
  if (!response.ok()) throw new Error(`${path}: HTTP ${response.status()}`);
  return response;
};

/**
 * Confirms the run reaches the deployment it was pointed at, and only the synthetic workspace:
 * the API is ready, the dashboard sends its header policy, both synthetic people sign in, and the
 * workspace has the synthetic name with the owner and member in their roles. Refuses otherwise.
 */
export const verifyTarget = async (target: DeployedTarget) => {
  const anonymous = await request.newContext();
  await expectOk(anonymous, `${target.apiOrigin}/api/v1/health/ready`);
  const page = await expectOk(anonymous, `${target.baseUrl}/organizations`);
  for (const [name, value] of expectedHeaders(target)) {
    if (page.headers()[name.toLowerCase()] !== value) {
      throw new Error(`The dashboard does not send the header policy's ${name}.`);
    }
  }
  await anonymous.dispose();

  const workspaceFor = async (email: string, role: 'owner' | 'member') => {
    const api = await signedIn(target, email);
    const response = await expectOk(api, `/api/v1/organizations/${target.workspaceId}`);
    const workspace = organization.parse(await response.json());
    if (workspace.name !== syntheticWorkspaceName || workspace.role !== role) {
      throw new Error(
        `E2E_WORKSPACE_ID is not the synthetic verification workspace with this ${role}.`,
      );
    }
    return api;
  };
  await (await workspaceFor(target.member, 'member')).dispose();
  const owner = await workspaceFor(target.owner, 'owner');
  const websites = websitePage.parse(
    await (
      await expectOk(owner, `/api/v1/organizations/${target.workspaceId}/websites?pageSize=100`)
    ).json(),
  );
  await owner.dispose();
  const website = websites.items.find(
    ({ productionEligible, hostname }) => productionEligible && hostname,
  );
  if (!website?.hostname) {
    throw new Error(
      'The synthetic workspace has no verified website yet. Add one by hand (docs/deployed-testing.md).',
    );
  }
  return { websiteId: website.id, websiteName: website.name, hostname: website.hostname };
};
