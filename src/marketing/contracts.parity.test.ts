// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import * as web from './contracts';
import webCases from './hostname.cases.json';
import { normalizeHostname } from './hostname';

/**
 * The browser mirrors the server's API contracts by hand (see contracts.ts). This test fails when
 * the two drift: every schema the browser exports must describe exactly the same input as the
 * server's schema of the same name. It reads the server's contracts from a sibling checkout of
 * nithly-server, or from NITHLY_SERVER_CONTRACTS where the checkout lives elsewhere.
 */
const serverContracts: unknown =
  import.meta.env.NITHLY_SERVER_CONTRACTS ??
  new URL('../../../nithly-server/packages/contracts/src/index.ts', import.meta.url).href;

const loadServer = async (): Promise<Record<string, unknown>> => {
  if (typeof serverContracts !== 'string') throw new Error('NITHLY_SERVER_CONTRACTS is not a path');
  try {
    return (await import(/* @vite-ignore */ serverContracts)) as Record<string, unknown>;
  } catch (error) {
    throw new Error(
      `Could not load the server contracts from ${serverContracts}. Check out nithly-server beside ` +
        'nithly-web, or set NITHLY_SERVER_CONTRACTS to its packages/contracts/src/index.ts.',
      { cause: error },
    );
  }
};

const isSchema = (value: unknown): value is z.ZodType =>
  typeof value === 'object' && value !== null && '_zod' in value;

/** What a client may send or receive, independent of which copy of zod built the schema. */
const shape = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { unrepresentable: 'any', io: 'input' });

describe('browser contracts', () => {
  it('match the server contracts they mirror', async () => {
    const server = await loadServer();
    const schemas = Object.entries(web).filter(([, value]) => isSchema(value));
    expect(schemas.length).toBeGreaterThan(0);

    const drift = schemas.flatMap(([name, schema]) => {
      const counterpart = server[name];
      if (!isSchema(counterpart)) return [`${name}: the server exports no schema of this name`];
      if (!isSchema(schema)) return [];
      const ours = JSON.stringify(shape(schema));
      const theirs = JSON.stringify(shape(counterpart));
      return ours === theirs ? [] : [`${name}:\n  browser ${ours}\n  server  ${theirs}`];
    });
    expect(drift, 'browser schemas that no longer match the server').toEqual([]);
  });

  it('share the permission model and API base with the server', async () => {
    const server = await loadServer();
    expect(web.apiBase).toBe(server.apiBase);
    expect(web.permissions).toEqual(server.permissions);
    expect(web.rolePermissions).toEqual(server.rolePermissions);
  });

  it('read host names by the same rules as the server', async () => {
    if (typeof serverContracts !== 'string')
      throw new Error('NITHLY_SERVER_CONTRACTS is not a path');
    // packages/contracts/src/index.ts → packages/contracts/hostname.cases.json, as a URL or a path.
    const casesPath = serverContracts.replace(/src[\\/]index\.ts$/, 'hostname.cases.json');
    const serverCases = ((await import(/* @vite-ignore */ casesPath)) as { default: unknown })
      .default;
    expect(webCases, 'hostname.cases.json differs between the repositories').toEqual(serverCases);
    for (const { input, allowReserved = false, ...expected } of webCases) {
      expect(normalizeHostname(input, { allowReserved }), input).toEqual(
        'reason' in expected
          ? { ok: false, reason: expected.reason }
          : { ok: true, hostname: expected.hostname, discarded: expected.discarded },
      );
    }
  });
});
