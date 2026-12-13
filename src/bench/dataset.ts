/**
 * The deterministic benchmark dataset (Step 3D protocol, Step 3F D9).
 *
 * SYNTHETIC ONLY. Two vaults, 1,250 credentials, 1,250 documents, 1,250 assets,
 * 1,000 instructions, 250 emergency packets and 2,000 reminders around a fixed
 * date. No randomness: every run measures the same data. The app never imports
 * this file; bench/run.mjs loads it into the page.
 */
import { toRecordRef, type LifeRecord, type Reminder } from '@/records/model';
import type { ReminderTiming } from '@/reminders/types';
import type { VaultItem } from '@/vault/item-service';
import type { Vault } from '@/vault/vault-service';

export const BENCH_WORDS = [
  'passport',
  'insurance',
  'bank',
  'vehicle',
  'pension',
  'tax',
  'property',
  'medical',
  'utility',
  'school',
] as const;

/** The queries the search benchmark cycles through. */
export const BENCH_QUERIES = [
  ...BENCH_WORDS,
  'document 12',
  'asset 3',
  'login 99',
  'instruction 7',
  'packet',
];

const word = (index: number) => BENCH_WORDS[index % BENCH_WORDS.length] ?? 'record';

/** A calendar date this many days from 15 March 2027. */
const day = (offset: number) => new Date(Date.UTC(2027, 2, 15 + offset)).toISOString().slice(0, 10);

export const benchDataset = () => {
  const vaults: Vault[] = [
    { id: 'bench-a', name: 'Household' },
    { id: 'bench-b', name: 'Estate' },
  ];
  const vaultOf = (index: number) => (index % 2 === 0 ? 'bench-a' : 'bench-b');

  const items: VaultItem[] = Array.from({ length: 1_250 }, (_, i) => ({
    id: `c${i}`,
    vaultId: vaultOf(i),
    name: `${word(i)} login ${i}`,
    kind: 'group',
    fields: [
      { id: `u${i}`, label: 'Username', value: `user${i}`, hidden: false },
      { id: `p${i}`, label: 'Password', value: `sample-${i % 97}`, hidden: true, role: 'password' },
    ],
    notes: '',
    tags: [word(i + 3)],
    category: 'Login',
    updated: 'Today',
  }));

  const records: LifeRecord[] = [];
  for (let i = 0; i < 1_250; i++) {
    records.push({
      kind: 'document',
      id: `d${i}`,
      vaultId: vaultOf(i),
      name: `${word(i)} document ${i}`,
      category: 'Identification',
      tags: [word(i + 1)],
      organization: 'Sample issuer',
      expiresOn: day((i % 120) - 30),
      issuedOn: '2020-01-01',
    });
  }
  for (let i = 0; i < 1_250; i++) {
    records.push({
      kind: 'asset',
      id: `a${i}`,
      vaultId: vaultOf(i),
      name: `${word(i)} asset ${i}`,
      category: 'Property',
      tags: [word(i + 2)],
      reviewOn: day((i % 90) - 20),
    });
  }
  for (let i = 0; i < 1_000; i++) {
    records.push({
      kind: 'instruction',
      id: `i${i}`,
      vaultId: vaultOf(i),
      name: `${word(i)} instruction ${i}`,
      content: `Synthetic guidance ${i}`,
      reviewOn: day((i % 60) - 10),
    });
  }
  for (let i = 0; i < 250; i++) {
    const vaultId = vaultOf(i);
    const member = i * 2 + (i % 2);
    records.push({
      kind: 'emergency-packet',
      id: `k${i}`,
      vaultId,
      name: `${word(i)} packet ${i}`,
      purpose: 'Synthetic purpose',
      members: [
        { id: `m1-${i}`, ref: { kind: 'document', id: `d${member}`, vaultId } },
        {
          id: `m2-${i}`,
          ref: { kind: 'asset', id: `a${member}`, vaultId },
          ...(i % 5 === 0 ? { unavailable: true as const } : {}),
        },
      ],
    });
  }

  const sources = records.filter((record) => record.kind !== 'emergency-packet');
  const timingFor = (i: number, source: LifeRecord): ReminderTiming => {
    if (i % 4 === 0) return { kind: 'fixed', repeat: { unit: 'weeks', count: 1 } };
    if (i % 4 === 1) return { kind: 'fixed', repeat: { unit: 'months', count: 1 } };
    if (i % 4 === 2 && source.kind === 'document') {
      return { kind: 'relative', field: 'expiry', unit: 'days', lead: 30 };
    }
    return { kind: 'fixed' };
  };
  const reminders: Reminder[] = [];
  for (let i = 0; i < 2_000; i++) {
    const source = sources[(i * 7) % sources.length];
    if (!source) continue;
    reminders.push({
      id: `r${i}`,
      record: toRecordRef(source),
      dueOn: day((i % 75) - 25),
      note: `Reminder ${i}`,
      completed: false,
      timing: timingFor(i, source),
      ...(i % 5 === 0
        ? {
            history: [
              { key: `h${i}`, dueOn: day(-40), actedOn: day(-39), outcome: 'completed' as const },
            ],
          }
        : {}),
    });
  }

  return { vaults, items, records, reminders, today: day(0) };
};
