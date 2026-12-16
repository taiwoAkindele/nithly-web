import { describe, expect, it } from 'vitest';
import {
  atLimit,
  countsAgainstIssuer,
  receiptToEvict,
  RECEIPTS_PER_ACCOUNT,
  SHARING_LIMIT,
} from './safeguards';

describe('sharing safeguards', () => {
  it('counts only matching values against the limit', () => {
    const values = Array.from({ length: SHARING_LIMIT * 2 }, (_, index) => index);
    expect(atLimit(values, (value) => value % 2 === 0)).toBe(true);
    expect(atLimit(values.slice(0, SHARING_LIMIT * 2 - 2), (value) => value % 2 === 0)).toBe(false);
  });

  it('counts shares in effect, never history', () => {
    expect(
      ['active', 'partial', 'verification required'].every((status) =>
        countsAgainstIssuer(status as Parameters<typeof countsAgainstIssuer>[0]),
      ),
    ).toBe(true);
    expect(
      ['expired', 'revoked', 'moved', 'deleted'].some((status) =>
        countsAgainstIssuer(status as Parameters<typeof countsAgainstIssuer>[0]),
      ),
    ).toBe(false);
  });

  it('evicts only the oldest receipt of the account that is full', () => {
    const keys = [
      'acct-b/share/first',
      ...Array.from({ length: RECEIPTS_PER_ACCOUNT }, (_, index) => `acct-a/share/${index}`),
    ];
    expect(receiptToEvict(keys, 'acct-a')).toBe('acct-a/share/0');
    expect(receiptToEvict(keys, 'acct-b')).toBeUndefined();
  });
});
