// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import snapshot from '../../../contract/api-contract.json';
import * as web from './contracts';
import webAnswerCases from './answers.cases.json';
import webCases from './hostname.cases.json';
import { normalizeHostname } from './hostname';

/**
 * The browser mirrors the server's API contracts by hand (see contracts.ts). This test fails when
 * the two drift: every schema the browser exports must describe exactly the same input as the
 * server's schema of the same name. It reads the server's contract from contract/api-contract.json,
 * a copy of the file the server generates (`pnpm contract:export` in nithly-server), so this
 * repository builds and tests on its own. When the server's contract changes, copy its file here
 * and make the browser schemas match.
 */
const contract = z
  .object({
    apiBase: z.string(),
    permissions: z.array(z.string()),
    rolePermissions: z.record(z.string(), z.array(z.string())),
    hostnameCases: z.array(z.unknown()),
    answerCases: z.unknown(),
    schemas: z.record(z.string(), z.unknown()),
  })
  .parse(snapshot);

const isSchema = (value: unknown): value is z.ZodType =>
  typeof value === 'object' && value !== null && '_zod' in value;

/** What a client may send or receive, as the server's export describes it. */
const shape = (schema: z.ZodType) =>
  z.toJSONSchema(schema, { unrepresentable: 'any', io: 'input' });

describe('browser contracts', () => {
  it('match the server contracts they mirror', () => {
    const schemas = Object.entries(web).filter(([, value]) => isSchema(value));
    expect(schemas.length).toBeGreaterThan(0);

    const drift = schemas.flatMap(([name, schema]) => {
      if (!isSchema(schema)) return [];
      if (!Object.hasOwn(contract.schemas, name))
        return [`${name}: the server exports no schema of this name`];
      const ours = JSON.stringify(shape(schema));
      const theirs = JSON.stringify(contract.schemas[name]);
      return ours === theirs ? [] : [`${name}:\n  browser ${ours}\n  server  ${theirs}`];
    });
    expect(drift, 'browser schemas that no longer match the server').toEqual([]);
  });

  it('share the permission model and API base with the server', () => {
    expect(web.apiBase).toBe(contract.apiBase);
    expect(web.permissions).toEqual(contract.permissions);
    expect(web.rolePermissions).toEqual(contract.rolePermissions);
  });

  it('check answers by the same rules as the server', () => {
    expect(webAnswerCases, 'answers.cases.json differs from the server’s').toEqual(
      contract.answerCases,
    );
    const definition = web.formDefinition.parse(webAnswerCases.definition);
    for (const { answers, result } of webAnswerCases.cases) {
      expect(JSON.parse(JSON.stringify(web.checkAnswers(definition, answers)))).toEqual(result);
    }
  });

  it('read host names by the same rules as the server', () => {
    expect(webCases, 'hostname.cases.json differs from the server’s').toEqual(
      contract.hostnameCases,
    );
    for (const { input, allowReserved = false, ...expected } of webCases) {
      expect(normalizeHostname(input, { allowReserved }), input).toEqual(
        'reason' in expected
          ? { ok: false, reason: expected.reason }
          : { ok: true, hostname: expected.hostname, discarded: expected.discarded },
      );
    }
  });
});
