import { sampleVaults } from '@/sample/workspace';
import { dropItemsInVault } from './item-service';

/**
 * PLACEHOLDER vault service, until the backend and the approved encryption
 * (SEC §07, R0) exist. It keeps the sample vaults in memory for this page load.
 *
 * Vault names are encrypted on this device (PRD P-03), so the server can't
 * compare them: checks on names, such as "already used", happen in the browser.
 */

export type Vault = {
  /** Opaque ID, as the API will use (src/api/contracts/ids.ts). Names never go in URLs. */
  id: string;
  name: string;
  /** How many other people can open it. Sharing itself is P-09. */
  sharedWith: number;
};

export type VaultError = 'not_found' | 'last_vault' | 'unavailable';
export type VaultResult<T = void> = { ok: true; value: T } | { ok: false; error: VaultError };

export const MAX_VAULT_NAME_LENGTH = 50;

const initialVaults = (): Vault[] => sampleVaults.map((vault) => ({ ...vault }));

let vaults = initialVaults();

const succeed = <T>(value: T): VaultResult<T> => ({ ok: true, value });
const fail = (error: VaultError): VaultResult<never> => ({ ok: false, error });

export const vaultService = {
  hasVault: (id: string) => vaults.some((vault) => vault.id === id),

  listVaults: async (): Promise<VaultResult<Vault[]>> =>
    succeed(vaults.map((vault) => ({ ...vault }))),

  createVault: async (name: string): Promise<VaultResult<Vault>> => {
    const vault: Vault = { id: crypto.randomUUID(), name, sharedWith: 0 };
    vaults = [...vaults, vault];
    return succeed({ ...vault });
  },

  renameVault: async (id: string, name: string): Promise<VaultResult<Vault>> => {
    const vault = vaults.find((candidate) => candidate.id === id);
    if (!vault) return fail('not_found');

    const renamed = { ...vault, name };
    vaults = vaults.map((candidate) => (candidate.id === id ? renamed : candidate));
    return succeed({ ...renamed });
  },

  /** Deletes the vault and everything in it. You always keep at least one vault. */
  deleteVault: async (id: string): Promise<VaultResult> => {
    if (!vaults.some((vault) => vault.id === id)) return fail('not_found');
    if (vaults.length === 1) return fail('last_vault');

    vaults = vaults.filter((vault) => vault.id !== id);
    dropItemsInVault(id);
    return succeed(undefined);
  },
};

/** Puts the sample vaults back. For tests. */
export const resetVaultsPlaceholder = () => {
  vaults = initialVaults();
};
