// What one person may do with contacts, in the invite and access dialogs.
import { useId } from 'react';
import { contactPermissions, type ContactPermission } from '@/api/contracts/contracts';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { contactPermissionLabels, roleContactAccess } from '@/lib/permissions';

type InvitedRole = 'administrator' | 'member';

/** The choice to send: null while it is just what the role gives, so later role changes apply. */
export const accessToSend = (role: InvitedRole, chosen: readonly ContactPermission[]) => {
  const own = contactPermissions.filter((name) => chosen.includes(name));
  return own.join() === roleContactAccess(role).join() ? null : own;
};

/** One or two words for the Team table. */
export const accessSummary = (chosen: readonly ContactPermission[]) => {
  if (chosen.length === 0) return 'None';
  if (chosen.length === contactPermissions.length) return 'Full';
  return chosen.length === 1 && chosen[0] === 'contacts.read' ? 'View only' : 'Custom';
};

export const ContactAccessFields = ({
  value,
  onChange,
  grantable,
  disabled,
}: {
  value: readonly ContactPermission[];
  onChange: (value: ContactPermission[]) => void;
  /** Nobody can give access they don't have themselves; the server refuses it too. */
  grantable: (permission: ContactPermission) => boolean;
  disabled: boolean;
}) => {
  const groupId = useId();
  const change = (name: ContactPermission, checked: boolean) => {
    if (name === 'contacts.read' && !checked) return onChange([]);
    // Every other permission needs to see contacts first.
    const next = new Set<ContactPermission>(checked ? [...value, 'contacts.read', name] : value);
    if (!checked) next.delete(name);
    return onChange(contactPermissions.filter((item) => next.has(item)));
  };
  return (
    <fieldset className="space-y-2" aria-describedby={`${groupId}-hint`}>
      <legend className="text-sm font-semibold">Contact access</legend>
      <p id={`${groupId}-hint`} className="text-sm text-muted-foreground">
        Contacts are personal information. Give only what this person needs.
      </p>
      {contactPermissions.map((name) => (
        <div key={name} className="flex items-center gap-3">
          <Checkbox
            id={`${groupId}-${name}`}
            checked={value.includes(name)}
            disabled={disabled || !grantable(name)}
            onCheckedChange={(checked) => change(name, checked === true)}
          />
          <Label htmlFor={`${groupId}-${name}`} className="font-normal">
            {contactPermissionLabels[name]}
          </Label>
        </div>
      ))}
    </fieldset>
  );
};
