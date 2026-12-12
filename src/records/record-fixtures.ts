import { sampleVaults } from '@/sample/workspace';
import {
  calendarDate,
  toRecordRef,
  type DocumentDraft,
  type PropertyRecord,
  type RecordLink,
} from './model';

const dateFromNow = (days: number) => {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return calendarDate(date);
};

/** Fabricated records for the frontend prototype. */
export const sampleConnectedRecords = () => {
  const vaultId = sampleVaults[0]?.id ?? '';
  const seeds = [
    { kind: 'asset', name: 'Silver hatchback', category: 'Vehicle' },
    { kind: 'asset', name: 'Oak Street property', category: 'Property' },
    { kind: 'asset', name: 'Riverbank savings account', category: 'Financial account' },
    {
      kind: 'document',
      name: 'Vehicle registration',
      category: 'Transport',
      location: 'Blue folder in the hall cabinet',
      expiresOn: dateFromNow(18),
    },
    {
      kind: 'document',
      name: 'Household insurance schedule',
      category: 'Insurance',
      location: 'Insurance binder on the study shelf',
      expiresOn: dateFromNow(42),
    },
    {
      kind: 'document',
      name: 'Property purchase agreement',
      category: 'Property',
      location: 'Deeds folder in the study cabinet',
    },
    { kind: 'document', name: 'Savings account opening letter', category: 'Financial' },
    {
      kind: 'document',
      name: 'Travel passport',
      category: 'Identification',
      location: 'Travel pouch in the small safe',
      expiresOn: dateFromNow(-9),
    },
    { kind: 'document', name: 'University transcript', category: 'Education' },
    { kind: 'document', name: 'Appliance warranty', category: 'Receipts and warranties' },
  ] satisfies (
    | Omit<DocumentDraft, 'vaultId'>
    | Omit<Extract<PropertyRecord, { kind: 'asset' }>, 'id' | 'vaultId'>
  )[];

  const records: PropertyRecord[] = seeds.map((seed, index) => ({
    ...seed,
    id: `c4bf5c2c-58ea-467f-a212-${String(index + 1).padStart(12, '0')}`,
    vaultId,
  }));
  const links: RecordLink[] = [];
  for (const [source, target] of [
    [0, 3],
    [0, 4],
    [1, 4],
    [1, 5],
    [2, 6],
  ] as const) {
    const from = records[source];
    const to = records[target];
    if (from && to) links.push({ from: toRecordRef(from), to: toRecordRef(to) });
  }
  return { records, links };
};
