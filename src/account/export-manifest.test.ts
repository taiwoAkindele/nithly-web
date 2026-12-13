import { describe, expect, it } from 'vitest';
import type { LifeRecord } from '@/records/model';
import type { VaultItem } from '@/vault/item-service';
import { buildExportManifest } from './export-manifest';

const vaults = [
  { id: 'v1', name: 'Personal' },
  { id: 'v2', name: 'Secret family vault' },
];
const item = (vaultId: string, template?: VaultItem['template']): VaultItem => ({
  id: crypto.randomUUID(),
  vaultId,
  name: 'Sample bank login',
  kind: 'single',
  fields: [{ id: 'f', label: 'password', value: 'sample-not-a-secret', hidden: true }],
  notes: '',
  tags: [],
  updated: 'today',
  ...(template ? { template } : {}),
});
const records: LifeRecord[] = [
  { kind: 'document', id: 'd1', vaultId: 'v1', name: 'Travel passport' },
  { kind: 'asset', id: 'a1', vaultId: 'v2', name: 'Family car' },
];

describe('demo export manifest', () => {
  it('counts by vault and type, numbers vaults, and holds no titles or values', () => {
    const manifest = buildExportManifest(
      {
        vaults,
        items: [item('v1'), item('v1', 'secure-note'), item('v2')],
        records,
        attachmentsOf: (record) => (record.id === 'd1' ? 2 : 0),
      },
      new Set(['v1']),
      true,
      '2026-12-13',
    );

    expect(manifest).toMatchObject({ synthetic: true, encrypted: false, restorable: false });
    expect(manifest.vaults).toEqual([
      {
        vault: 'Vault 1',
        counts: {
          credentials: 1,
          secureNotes: 1,
          documents: 1,
          assets: 0,
          instructions: 0,
          emergencyPackets: 0,
          attachments: 2,
        },
      },
    ]);
    const text = JSON.stringify(manifest);
    for (const secret of ['Personal', 'Secret family', 'passport', 'bank', 'sample-not-a-secret']) {
      expect(text).not.toContain(secret);
    }
  });

  it('lists attachments as excluded when they are left out', () => {
    const manifest = buildExportManifest(
      { vaults, items: [], records, attachmentsOf: () => 1 },
      new Set(['v2']),
      false,
      '2026-12-13',
    );
    expect(manifest.vaults[0]?.vault).toBe('Vault 2');
    expect(manifest.vaults[0]?.counts).not.toHaveProperty('attachments');
    expect(manifest.excluded).toContain('Attachments');
  });
});
