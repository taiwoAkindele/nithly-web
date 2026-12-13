/**
 * PLACEHOLDER vault service, until the backend and the approved encryption
 * (SEC §07, R0) exist. Each account has its own instance, created by that
 * account's workspace (src/accounts/workspaces.ts), holding its vaults in
 * memory for this page load.
 *
 * Vault names are encrypted on this device (PRD P-03), so the server can't
 * compare them: checks on names, such as "already used", happen in the browser.
 */

export type Vault = {
  /** Opaque ID, as the API will use (src/api/contracts/ids.ts). Names never go in URLs. */
  id: string;
  name: string;
};

export type VaultError = 'not_found' | 'last_vault' | 'unavailable';
export type VaultResult<T = void> = { ok: true; value: T } | { ok: false; error: VaultError };

export const MAX_VAULT_NAME_LENGTH = 50;

const succeed = <T>(value: T): VaultResult<T> => ({ ok: true, value });
const fail = (error: VaultError): VaultResult<never> => ({ ok: false, error });

/** One account's vaults. `dropItems` removes a deleted vault's items with it. */
export const createVaultService = (
  seed: readonly Vault[],
  dropItems: (vaultId: string) => void,
) => {
  let vaults = seed.map((vault) => ({ ...vault }));

  return {
    hasVault: (id: string) => vaults.some((vault) => vault.id === id),

    listVaults: async (): Promise<VaultResult<Vault[]>> =>
      succeed(vaults.map((vault) => ({ ...vault }))),

    createVault: async (name: string): Promise<VaultResult<Vault>> => {
      const vault: Vault = { id: crypto.randomUUID(), name };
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
      dropItems(id);
      return succeed(undefined);
    },
  };
};

export type VaultService = ReturnType<typeof createVaultService>;
