// Changing what one member may do: their role, and their access to contacts and campaigns.
import { useState } from 'react';
import type { useFetcher } from 'react-router';
import type { MemberRow, Workspace } from '@/api/compatible';
import type { CampaignPermission, ContactPermission } from '@/api/contracts/contracts';
import { RequestError } from '@/app/layout';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { can, roleCampaignAccess, roleContactAccess, roleLabels } from '@/lib/permissions';
import { areaAccessToSend, AreaAccessFields, type InvitedRole } from './area-access';
import { campaignArea } from './campaign-access';
import { contactArea } from './contact-access';
import type { manageTeam } from './team';

export type Access = {
  role: InvitedRole;
  contacts: ContactPermission[];
  campaigns: CampaignPermission[];
};
export const roleAccess = (role: InvitedRole): Access => ({
  role,
  contacts: roleContactAccess(role),
  campaigns: roleCampaignAccess(role),
});
/**
 * Someone without campaigns can't give any, and a server from before campaigns doesn't know them:
 * then nothing about them is shown or sent, and what was set stays.
 */
const choosesCampaigns = (organization: Workspace) => can(organization, 'campaigns.read');

/** Role and own access together: choosing a role starts from what that role gives. */
export const AccessFields = ({
  organization,
  value,
  onChange,
  disabled,
}: {
  organization: Workspace;
  value: Access;
  onChange: (value: Access) => void;
  disabled: boolean;
}) => (
  <>
    {can(organization, 'members.roles') && (
      <Field
        label="Role"
        hint={
          value.role === 'administrator'
            ? 'Runs the workspace: websites, forms, responses, contacts, campaigns and the team. Can’t erase personal data, change privacy settings or choose administrators.'
            : 'Sees websites, forms and reports. Sees contacts and campaigns only if you allow it below.'
        }
      >
        {(control) => (
          <Select
            value={value.role}
            disabled={disabled}
            onValueChange={(next) =>
              onChange(roleAccess(next === 'administrator' ? 'administrator' : 'member'))
            }
          >
            <SelectTrigger
              {...control}
              className="h-(--control-min-height) w-full border-input text-base"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="member">{roleLabels.member}</SelectItem>
              <SelectItem value="administrator">{roleLabels.administrator}</SelectItem>
            </SelectContent>
          </Select>
        )}
      </Field>
    )}
    {can(organization, 'members.access') && (
      <AreaAccessFields
        area={contactArea}
        value={value.contacts}
        disabled={disabled}
        grantable={(name) => can(organization, name)}
        onChange={(contacts) => onChange({ ...value, contacts })}
      />
    )}
    {can(organization, 'members.access') && choosesCampaigns(organization) && (
      <AreaAccessFields
        area={campaignArea}
        value={value.campaigns}
        disabled={disabled}
        grantable={(name) => can(organization, name)}
        onChange={(campaigns) => onChange({ ...value, campaigns })}
      />
    )}
  </>
);

/** The access fields as the form sends them. */
export const AccessInputs = ({
  organization,
  value,
}: {
  organization: Workspace;
  value: Access;
}) => (
  <>
    <input type="hidden" name="role" value={value.role} />
    <input
      type="hidden"
      name="contactAccess"
      value={JSON.stringify(areaAccessToSend(contactArea, value.role, value.contacts))}
    />
    {choosesCampaigns(organization) && (
      <input
        type="hidden"
        name="campaignAccess"
        value={JSON.stringify(areaAccessToSend(campaignArea, value.role, value.campaigns))}
      />
    )}
  </>
);

export const currentAccess = ({
  role,
  contactAccess,
}: Pick<MemberRow, 'role' | 'contactAccess'>) =>
  role === 'owner' ? roleContactAccess('owner') : (contactAccess ?? roleContactAccess(role));

const memberAccessOf = (member: MemberRow): Access => {
  const role = member.role === 'administrator' ? 'administrator' : 'member';
  return {
    role,
    contacts: currentAccess(member),
    campaigns: member.campaignAccess ?? roleCampaignAccess(role),
  };
};

export const MemberAccessDialog = ({
  organization,
  member,
  team,
  onClose,
}: {
  organization: Workspace;
  member: MemberRow;
  team: ReturnType<typeof useFetcher<typeof manageTeam>>;
  onClose: () => void;
}) => {
  const [value, setValue] = useState(() => memberAccessOf(member));
  const [sent, setSent] = useState(false);
  const pending = team.state !== 'idle';
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change access</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            What {member.name ?? member.email} can do in {organization.name}. It applies straight
            away.
          </DialogDescription>
        </DialogHeader>
        <team.Form method="post" className="space-y-4" onSubmit={() => setSent(true)}>
          <input type="hidden" name="intent" value="access" />
          <input type="hidden" name="target" value={member.id} />
          <AccessInputs organization={organization} value={value} />
          {sent && !pending && team.data?.error && <RequestError {...team.data.error} />}
          <AccessFields
            organization={organization}
            value={value}
            onChange={setValue}
            disabled={pending}
          />
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? 'Saving…' : 'Save access'}
            </Button>
          </DialogFooter>
        </team.Form>
      </DialogContent>
    </Dialog>
  );
};
