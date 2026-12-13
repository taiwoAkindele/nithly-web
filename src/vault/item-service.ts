import { sampleVaults } from '@/sample/workspace';

/**
 * PLACEHOLDER item service, until the backend and the approved encryption
 * (SEC §07, R0) exist. Each account has its own instance, created by that
 * account's workspace, keeping its synthetic items in memory for this page load.
 *
 * The real one will fetch encrypted records and decrypt them on this device;
 * the server only ever stores ciphertext. Nothing here is encrypted, stored or
 * sent, and nothing goes into browser storage.
 */

export type ItemKind = 'single' | 'group';
export type CredentialTemplate =
  'account' | 'wifi' | 'api-key' | 'token' | 'licence' | 'recovery-code' | 'secure-note';

export type ItemField = {
  id: string;
  /** The key of a single value, or the label of a field in a group. */
  label: string;
  value: string;
  /** Hidden values are masked until revealed (PRD P-04). */
  hidden: boolean;
  /** Explicit semantics used by password review. Visibility and labels are independent. */
  role?: 'password' | 'text';
};

export type VaultItem = {
  id: string;
  vaultId: string;
  name: string;
  /** A single key/value has exactly one field. */
  kind: ItemKind;
  fields: ItemField[];
  notes: string;
  tags: string[];
  category?: string;
  template?: CredentialTemplate;
  noteBody?: string;
  updated: string;
};

export type ItemDraft = Omit<VaultItem, 'id' | 'updated'> & { id?: string };

export type ItemError = 'not_found' | 'unavailable';
export type ItemResult<T = void> = { ok: true; value: T } | { ok: false; error: ItemError };

const [personal, family, work, travel] = sampleVaults.map((vault) => vault.id);

const field = (
  label: string,
  value: string,
  hidden = true,
  role?: ItemField['role'],
): ItemField => ({
  id: crypto.randomUUID(),
  label,
  value,
  hidden,
  ...(role ? { role } : {}),
});

/** SYNTHETIC sample items for the sample account Alex. Never real people or credentials. */
export const sampleItems = (): VaultItem[] => [
  {
    id: '5b1f0c7e-2a94-4d63-8e1b-0f3c9a7d2e51',
    vaultId: personal ?? '',
    name: 'Email account',
    kind: 'group',
    fields: [
      field('Email', 'alex@example.com', false),
      field('Password', 'sample-Tq7#vLm2!pR', true, 'password'),
    ],
    notes: '',
    tags: ['email'],
    updated: '2 days ago',
  },
  {
    id: 'c3e8a2d4-7f16-4b09-a5c2-8d1e6f0b3a72',
    vaultId: personal ?? '',
    name: 'Home Wi-Fi',
    kind: 'group',
    fields: [
      field('Network', 'HomeNetwork-5G', false),
      field('Password', 'sample-maple-river-42', true, 'password'),
    ],
    notes: 'Router is in the hall cupboard.',
    tags: ['home'],
    updated: 'Last week',
  },
  {
    id: '9a4d6e1b-3c58-4f27-b0e9-1d7a5c2f8b13',
    vaultId: personal ?? '',
    name: 'Streaming service',
    kind: 'group',
    fields: [
      field('Username', 'alex.morgan', false),
      field('Password', 'sample-Rz4!kW9@qN', true, 'password'),
    ],
    notes: '',
    tags: [],
    updated: '3 weeks ago',
  },
  {
    id: 'e7b2c9f0-4d31-4a86-9c5e-2b8f0d6a1e94',
    vaultId: family ?? '',
    name: 'Shared photo storage',
    kind: 'group',
    fields: [
      field('Email', 'family@example.com', false),
      field('Password', 'sample-sunny-harbour-19', true, 'password'),
    ],
    notes: '',
    tags: ['family', 'photos'],
    updated: 'Yesterday',
  },
  {
    id: '2f6a8d3c-1e47-4b95-8a0d-7c3e9b1f5d26',
    vaultId: family ?? '',
    name: 'Alarm code',
    kind: 'single',
    fields: [field('ALARM_CODE', '000000')],
    notes: 'Sample code. Change it after setup.',
    tags: ['home'],
    updated: 'Last month',
  },
  {
    id: '8c0e5a7b-6d29-4f13-a4b8-3e1d0c9f7a45',
    vaultId: work ?? '',
    name: 'Stripe test key',
    kind: 'single',
    fields: [field('STRIPE_SECRET_KEY', 'sk_test_SAMPLE0000000000000000')],
    notes: '',
    tags: ['payments', 'staging'],
    updated: 'Today',
  },
  {
    id: 'd4a1f8e2-9b36-4c70-b5d1-6a2e8f3c0b87',
    vaultId: work ?? '',
    name: 'Staging database',
    kind: 'group',
    fields: [
      field('Host', 'db.staging.example.com', false),
      field('Port', '5432', false),
      field('User', 'app_staging', false),
      field('Password', 'sample-Db8$hX2&mP', true, 'password'),
    ],
    notes: 'Read-only replica on port 5433.',
    tags: ['database', 'staging'],
    updated: '4 days ago',
  },
  {
    id: '1e9c3b5d-8a72-4e06-9f4a-0b6d2c8e5f19',
    vaultId: travel ?? '',
    name: 'Airline loyalty',
    kind: 'group',
    fields: [field('Member number', 'SAMPLE-123456', false), field('PIN', '0000')],
    notes: '',
    tags: ['travel'],
    updated: '2 months ago',
  },
];

const succeed = <T>(value: T): ItemResult<T> => ({ ok: true, value });
const fail = (error: ItemError): ItemResult<never> => ({ ok: false, error });

const copyOf = (item: VaultItem): VaultItem => ({
  ...item,
  fields: item.fields.map((itemField) => ({ ...itemField })),
  tags: [...item.tags],
});

/** One account's credentials and secure notes. */
export const createItemService = (seed: readonly VaultItem[]) => {
  let items = seed.map(copyOf);

  return {
    vaultForItem: (id: string) => items.find((item) => item.id === id)?.vaultId,

    listItems: async (): Promise<ItemResult<VaultItem[]>> => succeed(items.map(copyOf)),

    saveItem: async (draft: ItemDraft): Promise<ItemResult<VaultItem>> => {
      const saved: VaultItem = {
        ...draft,
        id: draft.id ?? crypto.randomUUID(),
        updated: 'Just now',
      };

      if (draft.id && !items.some((item) => item.id === draft.id)) return fail('not_found');

      items = draft.id
        ? items.map((item) => (item.id === draft.id ? saved : item))
        : [saved, ...items];
      return succeed(copyOf(saved));
    },

    deleteItem: async (id: string): Promise<ItemResult> => {
      if (!items.some((item) => item.id === id)) return fail('not_found');
      items = items.filter((item) => item.id !== id);
      return succeed(undefined);
    },

    /**
     * The real move re-encrypts the item under the destination vault's key and
     * the server swaps it in one step (PRD §03, SAD §05). Here it only relabels.
     */
    moveItem: async (id: string, vaultId: string): Promise<ItemResult<VaultItem>> => {
      const item = items.find((candidate) => candidate.id === id);
      if (!item) return fail('not_found');

      const moved: VaultItem = { ...item, vaultId, updated: 'Just now' };
      items = items.map((candidate) => (candidate.id === id ? moved : candidate));
      return succeed(copyOf(moved));
    },

    /** The placeholder server drops a deleted vault's items with it. */
    dropItemsInVault: (vaultId: string) => {
      items = items.filter((item) => item.vaultId !== vaultId);
    },
  };
};

export type ItemService = ReturnType<typeof createItemService>;
