import type { Permission } from '@/api/contracts/contracts';

/**
 * Whether the signed-in user may do something in a workspace, from the permissions the server
 * sent with it. This only shapes the interface: the server checks every request itself.
 */
export const can = (workspace: { permissions: readonly Permission[] }, permission: Permission) =>
  workspace.permissions.includes(permission);
