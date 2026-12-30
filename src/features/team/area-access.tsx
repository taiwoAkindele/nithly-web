// What one person may do in one area of a workspace, such as contacts or campaigns.
import { useId } from 'react';
import type { Permission } from '@/api/contracts/contracts';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { granted } from '@/lib/permissions';

export type InvitedRole = 'administrator' | 'member';

/** One area whose access is set person by person. */
export type AccessArea<Name extends Permission> = {
  title: string;
  hint: string;
  names: readonly Name[];
  labels: Readonly<Record<Name, string>>;
  /** What each permission is of no use without. */
  needs: (name: Name) => readonly Name[];
};

/** The choice to send: null while it is just what the role gives, so later role changes apply. */
export const areaAccessToSend = <Name extends Permission>(
  { names }: AccessArea<Name>,
  role: InvitedRole,
  chosen: readonly Name[],
) => {
  const own = names.filter((name) => chosen.includes(name));
  return own.join() === names.filter((name) => granted(role, name)).join() ? null : own;
};

export const AreaAccessFields = <Name extends Permission>({
  area,
  value,
  onChange,
  grantable,
  disabled,
}: {
  area: AccessArea<Name>;
  value: readonly Name[];
  onChange: (value: Name[]) => void;
  /** Nobody can give access they don't have themselves; the server refuses it too. */
  grantable: (permission: Name) => boolean;
  disabled: boolean;
}) => {
  const groupId = useId();
  const { names, needs } = area;
  const change = (name: Name, checked: boolean) =>
    onChange(
      checked
        ? names.filter(
            (item) => item === name || value.includes(item) || needs(name).includes(item),
          )
        : names.filter(
            (item) => item !== name && value.includes(item) && !needs(item).includes(name),
          ),
    );
  return (
    <fieldset className="space-y-2" aria-describedby={`${groupId}-hint`}>
      <legend className="text-sm font-semibold">{area.title}</legend>
      <p id={`${groupId}-hint`} className="text-sm text-muted-foreground">
        {area.hint}
      </p>
      {names.map((name) => (
        <div key={name} className="flex items-center gap-3">
          <Checkbox
            id={`${groupId}-${name}`}
            checked={value.includes(name)}
            disabled={disabled || !grantable(name)}
            onCheckedChange={(checked) => change(name, checked === true)}
          />
          <Label htmlFor={`${groupId}-${name}`} className="font-normal">
            {area.labels[name]}
          </Label>
        </div>
      ))}
    </fieldset>
  );
};
