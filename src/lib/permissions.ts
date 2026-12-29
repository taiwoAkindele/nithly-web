import {
  contactPermissions,
  rolePermissions,
  type ContactPermission,
  type Permission,
  type Role,
} from '@/api/contracts/contracts';

/**
 * Whether the signed-in user may do something in a workspace, from the permissions the server
 * sent with it. This only shapes the interface: the server checks every request itself.
 */
export const can = (workspace: { permissions: readonly Permission[] }, permission: Permission) =>
  workspace.permissions.includes(permission);

export const roleLabels: Record<Role, string> = {
  owner: 'Owner',
  administrator: 'Administrator',
  member: 'Member',
};

/** What a role may do before anyone changes a person's own contact access. */
export const granted = (role: Role, permission: Permission) =>
  (rolePermissions[role] as readonly Permission[]).includes(permission);
export const roleContactAccess = (role: Role) =>
  contactPermissions.filter((name) => granted(role, name));

export const contactPermissionLabels: Record<ContactPermission, string> = {
  'contacts.read': 'View contacts',
  'contacts.create': 'Add contacts',
  'contacts.edit': 'Edit contacts, notes and tags on them',
  'contacts.assign': 'Choose who owns a contact',
  'contacts.import': 'Import contacts from a file',
  'contacts.export': 'Export contacts',
  'contacts.delete': 'Delete and restore contacts',
  'contacts.settings': 'Manage tags and shared views',
};
