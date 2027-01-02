// Workspace settings, Email: whether workflows can email people, and where replies go.
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useLoaderData } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { automationLimits, type ReplyAddress } from '@/api/contracts/contracts';
import { SettingsRow, SettingsSection } from '@/app/settings-layout';
import { formatDateTime } from '@/components/dates';
import { StatusBadge } from '@/components/status-badge';
import { PageHeader } from '@/layouts/page-header';
import { can } from '@/lib/permissions';
import type { loadEmailSettings } from './automation-route';
import { replyBadge, sendingText } from './automation-words';
import { AddReplyAddressDialog, RemoveReplyAddressDialog } from './reply-addresses';

const replyNote = ({ status, account }: ReplyAddress) => {
  switch (status) {
    case 'verified':
      return account ? 'A team member’s account address.' : null;
    case 'pending':
      return 'Someone who reads it must open the link in the email and confirm.';
    case 'expired':
      return 'Nobody confirmed it in time. Add it again to send a new email.';
    case 'unavailable':
      return 'Its owner left the workspace or changed address, so replies don’t go to it.';
  }
};

const ReplyAddresses = ({
  orgId,
  addresses,
  canChange,
}: {
  orgId: string;
  addresses: readonly ReplyAddress[];
  canChange: boolean;
}) => {
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<ReplyAddress | null>(null);
  const full = addresses.length >= automationLimits.replyAddresses;
  return (
    <section aria-labelledby="reply-addresses" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="reply-addresses" className="text-lg font-semibold">
          Reply addresses
        </h2>
        {canChange && (
          <Button size="sm" variant="secondary" disabled={full} onClick={() => setAdding(true)}>
            <Plus aria-hidden /> Add a reply address
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        Where answers to your confirmation emails can go. Each workflow uses one of them, or none.
        {full &&
          ` A workspace can have ${automationLimits.replyAddresses}. Remove one to add another.`}
      </p>
      {addresses.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          None yet, so people can’t reply to your confirmation emails.
        </p>
      ) : (
        <ul className="divide-y divide-divider rounded-xl border border-divider bg-surface text-sm">
          {addresses.map((address) => {
            const note = replyNote(address);
            return (
              <li key={address.id} className="flex items-start justify-between gap-3 px-4 py-3">
                <div className="min-w-0 space-y-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-medium wrap-anywhere">{address.email}</span>
                    <StatusBadge status={replyBadge[address.status]} />
                  </p>
                  {note && <p className="text-muted-foreground">{note}</p>}
                  <p className="text-xs text-muted-foreground">
                    {address.verifiedAt
                      ? `Confirmed ${formatDateTime(address.verifiedAt)}`
                      : `Added ${formatDateTime(address.createdAt)}`}
                    {address.inUse && ' · Used by a workflow that is on'}
                  </p>
                </div>
                {canChange && !address.inUse && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="size-9 px-0"
                    aria-label={`Remove ${address.email}`}
                    onClick={() => setRemoving(address)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {adding && <AddReplyAddressDialog orgId={orgId} onClose={() => setAdding(false)} />}
      {removing && (
        <RemoveReplyAddressDialog
          orgId={orgId}
          address={removing}
          onClose={() => setRemoving(null)}
        />
      )}
    </section>
  );
};

export const EmailSettingsPage = () => {
  const { organization, email } = useLoaderData<typeof loadEmailSettings>();
  if (!email) {
    return (
      <>
        <PageHeader title="Email" />
        <Alert variant="info" title="You can’t see email settings in this workspace">
          Ask an owner or administrator of {organization.name} to give you access to automation,
          under Team.
        </Alert>
      </>
    );
  }
  const { sending, replyAddresses } = email;
  const said = sendingText[sending.state];
  return (
    <div className="max-w-3xl min-w-0 space-y-10">
      <div>
        <PageHeader
          title="Email"
          description="Confirmation emails that your workflows send to people who respond to your forms."
        />
        <SettingsSection id="email-sending" title="Sending">
          <SettingsRow label="Confirmation emails">
            <Badge variant={sending.state === 'ready' ? 'success' : 'neutral'}>{said.label}</Badge>
            <p className="mt-1 text-muted-foreground">{said.note}</p>
          </SettingsRow>
          {sending.sender && (
            <SettingsRow label="Sent from">
              <span className="wrap-anywhere">{sending.sender}</span>
              <p className="mt-1 text-muted-foreground">
                Shown with your workspace’s name, or the sender name a workflow sets.
              </p>
            </SettingsRow>
          )}
          {(sending.state === 'ready' || sending.state === 'paused') && (
            <SettingsRow label="Sent today">
              <span className="tabular-nums">
                {sending.today.used.toLocaleString()} of {sending.today.limit.toLocaleString()}
              </span>
              <p className="mt-1 text-muted-foreground">
                The most in one day, counted from midnight UTC. Responses are accepted either way.
              </p>
            </SettingsRow>
          )}
        </SettingsSection>
      </div>
      <ReplyAddresses
        orgId={organization.id}
        addresses={replyAddresses}
        canChange={can(organization, 'automation.publish')}
      />
    </div>
  );
};
