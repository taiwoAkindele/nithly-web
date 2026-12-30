// What one person may do with contacts, in the invite and access dialogs.
import { contactPermissions, type ContactPermission } from '@/api/contracts/contracts';
import { contactPermissionLabels } from '@/lib/permissions';
import type { AccessArea } from './area-access';

export const contactArea: AccessArea<ContactPermission> = {
  title: 'Contact access',
  hint: 'Contacts are personal information. Give only what this person needs.',
  names: contactPermissions,
  labels: contactPermissionLabels,
  // Every other permission needs to see contacts first.
  needs: (name) => (name === 'contacts.read' ? [] : ['contacts.read']),
};

/** One or two words for the Team table. */
export const accessSummary = (chosen: readonly ContactPermission[]) => {
  if (chosen.length === 0) return 'None';
  if (chosen.length === contactPermissions.length) return 'Full';
  return chosen.length === 1 && chosen[0] === 'contacts.read' ? 'View only' : 'Custom';
};
