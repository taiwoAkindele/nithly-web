/**
 * PLACEHOLDER export (Step 3F D2).
 *
 * The real export format is encrypted and still under security review, so the
 * demo prepares a manifest only: counts by vault and type, labelled synthetic
 * and unencrypted. It holds no record contents and no titles, not even vault
 * names (vaults are numbered), and it can't be restored.
 */
import type { LifeRecord } from '@/records/model';
import type { VaultItem } from '@/vault/item-service';
import type { Vault } from '@/vault/vault-service';

export type ExportCounts = {
  credentials: number;
  secureNotes: number;
  documents: number;
  assets: number;
  instructions: number;
  emergencyPackets: number;
  attachments?: number;
};

export type ExportManifest = {
  format: 'nithly-demo-export-manifest';
  notice: string;
  synthetic: true;
  encrypted: false;
  restorable: false;
  preparedOn: string;
  vaults: { vault: string; counts: ExportCounts }[];
  excluded: string[];
};

export type ExportSource = {
  vaults: readonly Vault[];
  items: readonly VaultItem[];
  records: readonly LifeRecord[];
  /** How many attachments a document has. */
  attachmentsOf: (record: LifeRecord) => number;
};

const EXCLUDED = [
  'Information others shared with you',
  'Security activity',
  'Recovery kit, recovery codes and passkeys',
];

const countsFor = (
  vaultId: string,
  { items, records, attachmentsOf }: ExportSource,
  includeAttachments: boolean,
): ExportCounts => {
  const vaultItems = items.filter((item) => item.vaultId === vaultId);
  const vaultRecords = records.filter((record) => record.vaultId === vaultId);
  const countKind = (kind: LifeRecord['kind']) =>
    vaultRecords.filter((record) => record.kind === kind).length;
  const notes = vaultItems.filter((item) => item.template === 'secure-note').length;

  return {
    credentials: vaultItems.length - notes,
    secureNotes: notes,
    documents: countKind('document'),
    assets: countKind('asset'),
    instructions: countKind('instruction'),
    emergencyPackets: countKind('emergency-packet'),
    ...(includeAttachments
      ? { attachments: vaultRecords.reduce((sum, record) => sum + attachmentsOf(record), 0) }
      : {}),
  };
};

/** The manifest for the chosen vaults, in the account's vault order. */
export const buildExportManifest = (
  source: ExportSource,
  chosen: ReadonlySet<string>,
  includeAttachments: boolean,
  today: string,
): ExportManifest => ({
  format: 'nithly-demo-export-manifest',
  notice: 'SYNTHETIC DEMO. Not encrypted, contains no record contents and cannot be restored.',
  synthetic: true,
  encrypted: false,
  restorable: false,
  preparedOn: today,
  vaults: source.vaults
    .map((vault, index) => ({ vault, label: `Vault ${index + 1}` }))
    .filter(({ vault }) => chosen.has(vault.id))
    .map(({ vault, label }) => ({
      vault: label,
      counts: countsFor(vault.id, source, includeAttachments),
    })),
  excluded: includeAttachments ? EXCLUDED : ['Attachments', ...EXCLUDED],
});
