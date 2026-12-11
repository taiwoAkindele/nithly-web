import { credentialRef } from '@/records/model';
import type { RecordRef } from '@/records/model';
import type { VaultItem } from './item-service';
import type { Vault } from './vault-service';

export const ADVISORY_PASSWORD_LENGTH = 15;
export type PasswordFinding = 'short' | 'weak' | 'reused';
export type CredentialFinding = { ref: RecordRef; findings: PasswordFinding[] };

const commonPasswords = new Set([
  'password',
  'password123',
  'password1234',
  'admin123',
  'letmein',
  'qwerty123',
  '123456',
  '12345678',
  '123456789',
  '1234567890',
  'correcthorsebatterystaple',
]);

const obviouslyPredictable = (value: string) => {
  const folded = value.toLocaleLowerCase();
  return (
    commonPasswords.has(folded) ||
    /^(.)\1{3,}$/u.test(folded) ||
    /^(?:1234567890?|0123456789|qwerty|abcdef|password)[0-9!?.]*$/u.test(folded)
  );
};

/** One synchronous pass over the current unlocked data. Raw comparison keys stay inside this call. */
export const reviewPasswords = (vaults: readonly Vault[], items: readonly VaultItem[]) => {
  const authorized = new Set(vaults.map(({ id }) => id));
  const summaries = new Map<string, { ref: RecordRef; findings: Set<PasswordFinding> }>();
  const firstUse = new Map<string, string>();
  for (const item of items) {
    if (!authorized.has(item.vaultId) || item.template === 'secure-note') continue;
    const key = `${item.vaultId}/${item.id}`;
    const result = { ref: credentialRef(item), findings: new Set<PasswordFinding>() };
    for (const field of item.fields) {
      if (field.role !== 'password' || !field.value) continue;
      if ([...field.value].length < ADVISORY_PASSWORD_LENGTH) result.findings.add('short');
      if (obviouslyPredictable(field.value)) result.findings.add('weak');
      const previous = firstUse.get(field.value);
      if (previous === undefined) firstUse.set(field.value, key);
      else {
        result.findings.add('reused');
        summaries.get(previous)?.findings.add('reused');
      }
    }
    summaries.set(key, result);
  }
  return [...summaries.values()]
    .filter(({ findings }) => findings.size > 0)
    .map(({ ref, findings }): CredentialFinding => ({ ref, findings: [...findings] }));
};

export const findingLabels = {
  short: 'Short password',
  weak: 'Predictable password',
  reused: 'Reused password',
} satisfies Record<PasswordFinding, string>;
