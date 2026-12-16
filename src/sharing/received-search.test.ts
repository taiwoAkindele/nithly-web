import { describe, expect, it } from 'vitest';
import { recordKey } from '@/records/model';
import { searchReceived, type ReceivedEntry } from './received-search';

const entry = (id: string, title: string, category = ''): ReceivedEntry => ({
  id,
  shareId: 'share-1',
  title,
  kind: 'document',
  category,
});

describe('searchReceived', () => {
  const index = [
    entry('category', 'Boat papers', 'Passport office'),
    entry('contains', 'Old passport copy'),
    entry('prefix', 'Passport renewal'),
    entry('exact', 'Passport'),
    entry('other', 'Car insurance'),
  ];

  it('ranks exact, prefix, contained title, then category or type matches', () => {
    const { records, total } = searchReceived(index, '  PASSPORT ', new Set(), 50);
    expect(records.map(({ ref }) => ref.id)).toEqual(['exact', 'prefix', 'contains', 'category']);
    expect(total).toBe(4);
    expect(
      records.every(({ received, vaultName }) => received && vaultName === 'Shared with me'),
    ).toBe(true);
  });

  it('counts every match but returns only the room left, and skips rejected results', () => {
    const rejected = new Set([recordKey({ id: 'exact', vaultId: 'share-1', kind: 'document' })]);
    const { records, total } = searchReceived(index, 'passport', rejected, 2);
    expect(records.map(({ ref }) => ref.id)).toEqual(['prefix', 'contains']);
    expect(total).toBe(3);
    expect(searchReceived(index, 'passport', new Set(), 0)).toEqual({ records: [], total: 4 });
    expect(searchReceived(index, '   ', new Set(), 50)).toEqual({ records: [], total: 0 });
  });

  it('matches the document type label', () => {
    expect(searchReceived(index, 'document', new Set(), 50).total).toBe(5);
  });
});
