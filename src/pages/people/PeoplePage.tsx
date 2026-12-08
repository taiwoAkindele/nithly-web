import * as React from 'react';
import { UserIcon, UserPlusIcon } from 'lucide-react';
import { z } from 'zod';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/components/ui/toast';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Avatar, PageHeader } from '@/layouts/page-header';
import { initialsOf, sampleMembers, type MemberRole, type SampleMember } from '@/sample/workspace';
import { useVaultData } from '@/vault/vault-data';

const emailSchema = z.email();
const invitableRoles = ['Member', 'Admin'] as const satisfies readonly MemberRole[];
type InvitableRole = (typeof invitableRoles)[number];

const isInvitableRole = (value: string): value is InvitableRole =>
  invitableRoles.some((role) => role === value);

/**
 * Invite form. P-09 (P1): real invites need the recipient's key verified before
 * any vault key is shared with them (SEC §04), so this only adds a sample row.
 */
const InviteDialog = ({ onInvite }: { onInvite: (member: SampleMember) => void }) => {
  const notify = useToast();
  const [open, setOpen] = React.useState(false);
  const { vaults = [] } = useVaultData();
  const [chosenVaultId, setVaultId] = React.useState<string>();
  const vaultId = chosenVaultId ?? vaults[0]?.id ?? '';
  const [role, setRole] = React.useState<InvitableRole>('Member');
  const [error, setError] = React.useState<string>();
  const vaultLabelId = React.useId();
  const roleLabelId = React.useId();

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const email = new FormData(event.currentTarget).get('email');

    if (typeof email !== 'string' || !emailSchema.safeParse(email.trim()).success) {
      setError('Enter an email address like name@example.com.');
      return;
    }

    const address = email.trim();
    setError(undefined);
    setOpen(false);
    onInvite({
      id: `invite-${address}`,
      email: address,
      role,
      invited: true,
    });
    const vaultName = vaults.find((vault) => vault.id === vaultId)?.name ?? 'the vault';
    notify({
      title: `Invite to ${vaultName} shown as pending`,
      description: 'Sample only. Nothing was sent.',
      variant: 'success',
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <UserPlusIcon aria-hidden />
          Invite
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Invite someone</DialogTitle>
          <DialogDescription>
            They’ll need a Nithly account with a verified email.
          </DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={submit} className="flex flex-col gap-5">
          <Field label="Email" error={error}>
            {(control) => <Input name="email" type="email" autoComplete="off" {...control} />}
          </Field>
          <div className="flex flex-col gap-2">
            <Label id={vaultLabelId} asChild>
              <span>Vault</span>
            </Label>
            <ToggleGroup
              type="single"
              value={vaultId}
              onValueChange={(value) => value && setVaultId(value)}
              aria-labelledby={vaultLabelId}
              className="flex-wrap"
            >
              {vaults.map((vault) => (
                <ToggleGroupItem key={vault.id} value={vault.id}>
                  {vault.name}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <div className="flex flex-col gap-2">
            <Label id={roleLabelId} asChild>
              <span>Role</span>
            </Label>
            <ToggleGroup
              type="single"
              value={role}
              onValueChange={(value) => isInvitableRole(value) && setRole(value)}
              aria-labelledby={roleLabelId}
            >
              {invitableRoles.map((option) => (
                <ToggleGroupItem key={option} value={option}>
                  {option}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
          <Alert title="Access waits for their key to be checked" variant="info">
            They’ll show as Invited until then, and can’t see anything in the vault.
          </Alert>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button type="submit">Send invite</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

/** Stands in for initials until an invited person accepts and their name is known. */
const PendingAvatar = () => {
  return (
    <span
      className="inline-flex size-9 shrink-0 items-center justify-center rounded-full border border-divider text-muted-foreground"
      aria-hidden
    >
      <UserIcon className="size-4" />
    </span>
  );
};

export const PeoplePage = () => {
  const [members, setMembers] = React.useState<readonly SampleMember[]>(sampleMembers);

  const addInvite = (member: SampleMember) => {
    setMembers((current) =>
      current.some((existing) => existing.email === member.email) ? current : [...current, member],
    );
  };

  return (
    <>
      <PageHeader
        title="People"
        badge={<Badge variant="outline">Preview</Badge>}
        description="Who can open your shared vaults."
        action={<InviteDialog onInvite={addInvite} />}
      />
      <ul className="flex flex-col overflow-hidden rounded-md border border-divider bg-surface">
        {members.map((member) => (
          <li
            key={member.id}
            className="flex min-h-16 flex-wrap items-center gap-3 border-t border-divider px-4 py-3 first:border-t-0"
          >
            {member.invited ? (
              <>
                <PendingAvatar />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold">{member.email}</span>
                  <span className="truncate text-sm text-muted-foreground">
                    Name shows once they accept
                  </span>
                </span>
              </>
            ) : (
              <>
                <Avatar initials={initialsOf(member.name)} />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold">{member.name}</span>
                  <span className="truncate text-sm text-muted-foreground">{member.email}</span>
                </span>
              </>
            )}
            <span className="flex gap-2">
              {member.invited && <Badge variant="outline">Invited</Badge>}
              <Badge>{member.role}</Badge>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm text-muted-foreground">
        Sample people. Sharing with others is planned after the personal-vault beta (PRD P-09).
      </p>
    </>
  );
};
