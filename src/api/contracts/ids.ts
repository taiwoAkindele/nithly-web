import { z } from 'zod';

/** Opaque identifiers are UUIDs generated on the client before encryption (SAD §03). */
export const opaqueId = z.uuid();

export const workspaceId = opaqueId.brand<'WorkspaceId'>();
export const vaultId = opaqueId.brand<'VaultId'>();
export const credentialId = opaqueId.brand<'CredentialId'>();

export type WorkspaceId = z.infer<typeof workspaceId>;
export type VaultId = z.infer<typeof vaultId>;
export type CredentialId = z.infer<typeof credentialId>;
