import { describe, expect, it } from 'vitest';
import cases from './hostname.cases.json';
import { normalizeHostname } from './hostname';

// The same cases run on the server against its copy of the rules.
describe('normalizeHostname', () => {
  it.each(cases)('reads $input', ({ input, allowReserved = false, ...expected }) => {
    const result = normalizeHostname(input, { allowReserved });
    expect(result).toEqual(
      'reason' in expected
        ? { ok: false, reason: expected.reason }
        : { ok: true, hostname: expected.hostname, discarded: expected.discarded },
    );
  });
});
