import { describe, expect, it } from 'vitest';
import { reviewPasswords } from './password-health';
import type { VaultItem } from './item-service';

const vaults = ['personal', 'work'].map((id) => ({ id, name: id, sharedWith: 0 }));
const item = (id: string, vaultId: string, value: string, classified = true): VaultItem => ({
  id,
  vaultId,
  name: id,
  kind: 'single',
  tags: [],
  notes: '',
  updated: '',
  fields: [
    {
      id: `${id}-field`,
      label: 'Password',
      hidden: true,
      value,
      ...(classified ? { role: 'password' as const } : {}),
    },
  ],
});

describe('local password review', () => {
  it('finds exact reuse across currently authorized personal vaults and returns only record references', () => {
    const first = item('first', 'personal', 'synthetic-sharing-value');
    const second = item('second', 'work', 'synthetic-sharing-value');
    const outside = item('private', 'outside', 'synthetic-sharing-value');
    const findings = reviewPasswords(vaults, [first, second, outside]);
    expect(findings.map(({ ref, findings: flags }) => [ref.id, flags])).toEqual([
      ['first', ['reused']],
      ['second', ['reused']],
    ]);
    expect(JSON.stringify(findings)).not.toContain('synthetic-sharing-value');
    expect(reviewPasswords(vaults.slice(0, 1), [first, second])).toEqual([]);
  });

  it('keeps advisory length and predictable results distinct and skips unclassified fields and secure-note bodies', () => {
    const entries = [
      item('short', 'personal', 'F8h4js'),
      item('predictable', 'personal', 'EEEEEEEEEEEEEEEEEEEE'),
      item('legacy', 'personal', '12345678', false),
      { ...item('api', 'personal', 'password123', false), template: 'api-key' as const },
      { ...item('code', 'personal', 'password123', false), template: 'recovery-code' as const },
      {
        ...item('note', 'personal', 'password123'),
        template: 'secure-note' as const,
        noteBody: 'password123',
      },
    ];
    expect(reviewPasswords(vaults, entries).map(({ ref, findings }) => [ref.id, findings])).toEqual(
      [
        ['short', ['short']],
        ['predictable', ['weak']],
      ],
    );
  });
});
