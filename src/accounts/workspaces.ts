import { createAttachmentService } from '@/attachments/attachment-service';
import { commercialStore } from '@/billing/commercial-store';
import type { LifeRecord, RecordLink } from '@/records/model';
import { sampleConnectedRecords } from '@/records/record-fixtures';
import { createRecordService, type RecordSeed } from '@/records/record-service';
import { matchesSharingImpact, sharingImpact, type SharingTarget } from '@/sharing/impact';
import { sampleVaults } from '@/sample/workspace';
import { createItemService, sampleItems, type VaultItem } from '@/vault/item-service';
import { createVaultService, type Vault } from '@/vault/vault-service';
import { ALEX_ACCOUNT_ID, CASEY_ACCOUNT_ID, directory, type AccountId } from './directory';

/**
 * One account's private workspace: what the account decrypts after unlocking.
 * Vaults, credentials and notes, documents and their attachment versions,
 * assets, instructions, packets, reminders and dismissed suggestions.
 *
 * The registry keeps one workspace per account, created lazily. Only two
 * things may ask it for a workspace: WorkspaceProvider, for the signed-in
 * account, and the sharing service, inside its own grant-checked operations.
 * Registering an account adds a workspace; it never resets another one.
 */

type Seed = { vaults: readonly Vault[]; items: readonly VaultItem[]; records: RecordSeed };

const createDismissals = () => {
  let dismissed: ReadonlySet<string> = new Set();
  const listeners = new Set<() => void>();
  return {
    snapshot: () => dismissed,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dismiss: (id: string) => {
      if (dismissed.has(id)) return;
      dismissed = new Set([...dismissed, id]);
      for (const listener of listeners) listener();
    },
  };
};

const createWorkspace = (accountId: AccountId, seed: Seed) => {
  const matchesImpact = (targets: readonly SharingTarget[], expected?: string) =>
    matchesSharingImpact(accountId, targets, expected);
  const items = createItemService(seed.items);
  const vaults = createVaultService(seed.vaults, items.dropItemsInVault);
  const records = createRecordService({ vaults, items, seed: seed.records, matchesImpact });
  const attachments = createAttachmentService({
    records,
    vaults,
    matchesImpact,
    storage: {
      allowance: () => commercialStore.resolve(accountId).storageBytes,
      subscribe: (listener) => commercialStore.subscribe(accountId, listener),
    },
  });

  return {
    accountId,
    vaults,
    items,
    records,
    attachments,
    dismissals: createDismissals(),
    /** The shares this account issued that a change to these targets would affect. */
    impact: (targets: readonly SharingTarget[]) => sharingImpact(accountId, targets),
    matchesImpact,
  };
};

export type Workspace = ReturnType<typeof createWorkspace>;

const CASEY_VAULT = { id: '5e1a9c3d-2b7f-4e60-9d14-8c3f6a2b7e55', name: 'Personal' };

/** Casey's smaller SYNTHETIC workspace. Never real people or records. */
const caseySeed = (): Seed => {
  const vaultId = CASEY_VAULT.id;
  const records: LifeRecord[] = [
    {
      kind: 'document',
      id: '9d2f4b61-1c8e-4a37-b5d0-3e7a6c9f1a01',
      vaultId,
      name: 'Driving licence',
      category: 'Identification',
      location: 'Wallet, left pocket',
    },
    {
      kind: 'asset',
      id: '9d2f4b61-1c8e-4a37-b5d0-3e7a6c9f1a02',
      vaultId,
      name: 'Road bike',
      category: 'Vehicle',
    },
    {
      kind: 'instruction',
      id: '9d2f4b61-1c8e-4a37-b5d0-3e7a6c9f1a03',
      vaultId,
      name: 'Plant watering',
      content: 'Water the fern on Sundays. The cactus needs water once a month.',
    },
  ];
  const links: RecordLink[] = [];
  return {
    vaults: [CASEY_VAULT],
    items: [
      {
        id: '9d2f4b61-1c8e-4a37-b5d0-3e7a6c9f1a04',
        vaultId,
        name: 'Library card',
        kind: 'single',
        fields: [{ id: crypto.randomUUID(), label: 'PIN', value: 'sample-4821', hidden: true }],
        notes: '',
        tags: [],
        updated: 'Last month',
      },
    ],
    records: { records, links },
  };
};

const seedFor = (accountId: AccountId): Seed => {
  if (accountId === ALEX_ACCOUNT_ID) {
    return { vaults: sampleVaults, items: sampleItems(), records: sampleConnectedRecords() };
  }
  if (accountId === CASEY_ACCOUNT_ID) return caseySeed();
  // A newly registered account starts with one empty Personal vault.
  return {
    vaults: [{ id: crypto.randomUUID(), name: 'Personal' }],
    items: [],
    records: { records: [], links: [] },
  };
};

const createRegistry = () => {
  const registry = new Map<AccountId, Workspace>();
  const created = new Set<(workspace: Workspace) => void>();

  return {
    /** The account's workspace, or undefined for an unknown or closed account. */
    of: (accountId: AccountId | undefined): Workspace | undefined => {
      if (!accountId || !directory.isActive(accountId)) return;
      let workspace = registry.get(accountId);
      if (!workspace) {
        workspace = createWorkspace(accountId, seedFor(accountId));
        registry.set(accountId, workspace);
        for (const listener of created) listener(workspace);
      }
      return workspace;
    },
    /** Workspaces that exist now, without creating any. */
    existing: () => [...registry.values()],
    onCreate: (listener: (workspace: Workspace) => void) => {
      created.add(listener);
      return () => {
        created.delete(listener);
      };
    },
    /** Deletes one closed account's workspace. */
    remove: (accountId: AccountId) => {
      const workspace = registry.get(accountId);
      workspace?.attachments.dispose();
      registry.delete(accountId);
    },
    /** For tests only: every workspace is rebuilt from its seed when next used. */
    reset: () => {
      for (const workspace of registry.values()) workspace.attachments.dispose();
      registry.clear();
    },
  };
};

export const workspaces = createRegistry();
