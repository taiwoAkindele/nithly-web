import * as React from 'react';
import { Link, useLocation } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast';
import { Avatar, PageHeader } from '@/layouts/page-header';
import { initialsOf } from '@/sample/workspace';
import {
  errorText,
  type Actor,
  type Contact,
  type ContactView,
  type Result,
} from '@/sharing/model';
import { PeopleNav } from '@/sharing/people-nav';
import { expiryLabel, localDateTime } from '@/sharing/record-disclosure';
import { sharingService } from '@/sharing/sharing-service';
import { useSharingActor, useSharingChanges } from '@/sharing/use-sharing';

const pageSize = 12;
const entryPreview = 5;

const restoreFocus = (event: Event, trigger: HTMLElement | null) => {
  event.preventDefault();
  if (trigger?.isConnected) trigger.focus();
  else document.querySelector<HTMLElement>('main h1')?.focus();
};

const ResultAlert = ({ error }: { error: string }) =>
  error ? <Alert title={error} variant="danger" /> : null;

const ContactDialog = ({ actor, contact }: { actor: Actor | undefined; contact?: Contact }) => {
  const [open, setOpen] = React.useState(false);
  const [error, setError] = React.useState('');
  const notify = useToast();
  const save = (event: React.SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const result = sharingService.saveContact(
      actor,
      {
        name: String(values.get('name') ?? ''),
        email: String(values.get('email') ?? ''),
        relationship: String(values.get('relationship') ?? ''),
      },
      contact,
    );
    if (!result.ok) {
      setError(
        result.error === 'invalid'
          ? 'Enter a name and a valid sample email address.'
          : errorText[result.error],
      );
      return;
    }
    setOpen(false);
    notify({ title: contact ? 'Contact updated' : 'Trusted person added', variant: 'success' });
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        setError('');
        setOpen(value);
      }}
    >
      <DialogTrigger asChild>
        <Button variant={contact ? 'secondary' : 'primary'}>
          {contact ? 'Edit contact' : 'Add trusted person'}
        </Button>
      </DialogTrigger>
      <DialogContent data-cover-toasts="">
        <DialogHeader>
          <DialogTitle>{contact ? 'Edit trusted person' : 'Add trusted person'}</DialogTitle>
          <DialogDescription>
            Use a sample name and email. A contact has no access until you explicitly share
            information.
          </DialogDescription>
        </DialogHeader>
        <form className="grid gap-4" onSubmit={save}>
          <ResultAlert error={error} />
          <Field label="Name">
            {(input) => (
              <Input {...input} name="name" required maxLength={100} defaultValue={contact?.name} />
            )}
          </Field>
          <Field label="Email">
            {(input) => (
              <Input
                {...input}
                name="email"
                required
                type="email"
                maxLength={254}
                defaultValue={contact?.email}
              />
            )}
          </Field>
          <Field label="Relationship (optional)">
            {(input) => (
              <Input
                {...input}
                name="relationship"
                maxLength={60}
                defaultValue={contact?.relationship}
              />
            )}
          </Field>
          {contact && (
            <p className="text-sm text-muted-foreground">
              Changing the email requires a new invitation. Existing shares keep their original
              recipient.
            </p>
          )}
          <DialogFooter>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save contact</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

const ContactActions = ({ actor, contact }: { actor: Actor | undefined; contact: ContactView }) => {
  const notify = useToast();
  const [action, setAction] = React.useState<'invite' | 'resend' | 'cancel' | 'remove'>();
  const [choice, setChoice] = React.useState<'revoke' | 'retain'>('revoke');
  const [error, setError] = React.useState('');
  const [operation, setOperation] = React.useState('');
  // The removal scope the owner is confirming. A change after this makes the confirmation stale.
  const [confirmedRemoval, setConfirmedRemoval] = React.useState('');
  const triggerRef = React.useRef<HTMLElement | null>(null);
  const pending = contact.invitation?.state === 'pending';
  const removal =
    action === 'remove' ? sharingService.previewRemoval(actor, contact.id) : undefined;
  const open = (next: typeof action) => {
    triggerRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setError('');
    setChoice('revoke');
    setOperation(crypto.randomUUID());
    setConfirmedRemoval(
      next === 'remove' ? (sharingService.previewRemoval(actor, contact.id)?.token ?? '') : '',
    );
    setAction(next);
  };
  const removalOutcome = () => {
    const count = removal?.affected.length ?? 0;
    const invitation = removal?.pending.length ? ' The pending invitation was cancelled.' : '';
    if (!count)
      return {
        title: 'Contact removed',
        ...(invitation ? { description: invitation.trim() } : {}),
      };
    const shares = count === 1 ? '1 share' : `${count} shares`;
    return choice === 'revoke'
      ? {
          title: 'Contact removed and access revoked',
          description: `${shares} no longer ${count === 1 ? 'gives' : 'give'} access.${invitation}`,
        }
      : {
          title: 'Contact removed. Existing access kept',
          description: `${shares} still ${count === 1 ? 'gives' : 'give'} access. Manage it in Shared by me.${invitation}`,
        };
  };
  const finish = () => {
    let result: Result<unknown>;
    if (action === 'remove' && removal) {
      if (removal.token !== confirmedRemoval) {
        setConfirmedRemoval(removal.token);
        setError('The access affected by this removal changed. Review it, then confirm again.');
        return;
      }
      const outcome = removalOutcome();
      result = sharingService.removeContact(actor, contact.id, confirmedRemoval, choice);
      if (result.ok) {
        notify({ ...outcome, variant: 'success' });
        setAction(undefined);
        return;
      }
    } else if (action === 'cancel' && contact.invitation)
      result = sharingService.cancelInvitation(actor, contact.invitation.id);
    else
      result = sharingService.invite(
        actor,
        contact.id,
        operation,
        action === 'resend' ? contact.invitation?.id : undefined,
        contact.revision,
      );
    if (!result.ok) {
      setError(errorText[result.error]);
      return;
    }
    notify({
      title:
        action === 'remove'
          ? 'Contact removed'
          : action === 'cancel'
            ? 'Invitation cancelled'
            : 'Demo invitation ready',
      variant: 'success',
    });
    setAction(undefined);
  };
  const title =
    action === 'remove'
      ? 'Remove trusted person'
      : action === 'cancel'
        ? 'Cancel invitation'
        : action === 'resend'
          ? 'Resend demo invitation'
          : 'Create demo invitation';
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {contact.recipient?.ready && (
          <Button asChild>
            <Link to={'/people/share?contact=' + contact.id}>Share information</Link>
          </Button>
        )}
        {!contact.recipient && !pending && <Button onClick={() => open('invite')}>Invite</Button>}
        {contact.invitation && (pending || contact.invitation.state === 'accepted') && (
          <Button asChild variant="secondary">
            <Link to={'/demo/invitation/' + contact.invitation.id}>Open demo invitation</Link>
          </Button>
        )}
        {pending && (
          <>
            <Button variant="secondary" onClick={() => open('resend')}>
              Resend
            </Button>
            <Button variant="ghost" onClick={() => open('cancel')}>
              Cancel invite
            </Button>
          </>
        )}
        <ContactDialog contact={contact} actor={actor} />
        <Button variant="ghost" onClick={() => open('remove')}>
          Remove contact
        </Button>
      </div>
      {contact.recipient && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link to={'/people/shared-by-me?contact=' + contact.id}>View shared information</Link>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              if (contact.recipient)
                sharingService.setReadiness(actor, contact.recipient.id, !contact.recipient.ready);
            }}
          >
            {contact.recipient.ready ? 'Simulate verification change' : 'Restore demo readiness'}
          </Button>
        </div>
      )}
      <Dialog
        open={Boolean(action)}
        onOpenChange={(value) => {
          if (!value) setAction(undefined);
        }}
      >
        {action && (
          <DialogContent
            data-cover-toasts=""
            onCloseAutoFocus={(event) => restoreFocus(event, triggerRef.current)}
          >
            <DialogHeader>
              <DialogTitle>{title}</DialogTitle>
              <DialogDescription className="wrap-anywhere">
                {contact.name} · {contact.email}
              </DialogDescription>
            </DialogHeader>
            <ResultAlert error={error} />
            {action === 'remove' ? (
              <div className="space-y-3">
                {Boolean(removal?.pending.length) && (
                  <p>The pending invitation will be cancelled.</p>
                )}
                {removal?.affected.length ? (
                  <>
                    <p>
                      {removal.affected.length === 1
                        ? 'This share currently gives access:'
                        : `These ${removal.affected.length} shares currently give access:`}
                    </p>
                    <ul className="list-disc space-y-1 pl-5 text-sm">
                      {removal.affected.map((share) => (
                        <li key={share.id} className="wrap-anywhere">
                          <span className="font-medium">{share.recipient.name}</span> ·{' '}
                          {share.entries
                            .filter(({ ended }) => !ended)
                            .map(({ snapshot }) => snapshot.title)
                            .join(', ')}
                        </li>
                      ))}
                    </ul>
                    <fieldset className="space-y-3">
                      <legend className="mb-2 font-medium">Access after removal</legend>
                      <label className="flex items-start gap-2">
                        <input
                          type="radio"
                          name="removal"
                          checked={choice === 'revoke'}
                          onChange={() => setChoice('revoke')}
                          aria-describedby={`${contact.id}-revoke-hint`}
                          className="mt-1.5 size-4 shrink-0 accent-primary"
                        />
                        <span>
                          <span className="block">
                            Remove contact and revoke access (recommended)
                          </span>
                          <span
                            id={`${contact.id}-revoke-hint`}
                            className="block text-sm text-muted-foreground"
                          >
                            The shares listed above stop working.
                          </span>
                        </span>
                      </label>
                      <label className="flex items-start gap-2">
                        <input
                          type="radio"
                          name="removal"
                          checked={choice === 'retain'}
                          onChange={() => setChoice('retain')}
                          aria-describedby={`${contact.id}-retain-hint`}
                          className="mt-1.5 size-4 shrink-0 accent-primary"
                        />
                        <span>
                          <span className="block">Remove contact only</span>
                          <span
                            id={`${contact.id}-retain-hint`}
                            className="block text-sm text-muted-foreground"
                          >
                            Existing access continues. You can still revoke it in Shared by me.
                          </span>
                        </span>
                      </label>
                    </fieldset>
                    <p className="text-sm text-muted-foreground">
                      Revoking stops future access in Nithly. A recipient may keep anything already
                      downloaded or copied.
                    </p>
                  </>
                ) : (
                  <p>This removes the contact from your private directory.</p>
                )}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {action === 'cancel'
                  ? 'This invitation can no longer be accepted.'
                  : action === 'resend'
                    ? 'The previous invitation will stop working. The new one is valid for seven days.'
                    : 'The invitation is valid for seven days. Accepting it does not share any records. No email will be sent.'}
              </p>
            )}
            <DialogFooter>
              <Button variant="secondary" onClick={() => setAction(undefined)}>
                Go back
              </Button>
              <Button
                variant={action === 'remove' || action === 'cancel' ? 'destructive' : 'primary'}
                onClick={finish}
              >
                {action === 'remove' && removal?.affected.length
                  ? choice === 'revoke'
                    ? 'Remove and revoke access'
                    : 'Remove contact only'
                  : title}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
};

const TrustedPeople = () => {
  const actor = useSharingActor();
  useSharingChanges();
  const [page, setPage] = React.useState(0);
  const contacts = sharingService.listContacts(actor);
  const current = Math.min(page, Math.max(0, Math.ceil(contacts.length / pageSize) - 1));
  return (
    <>
      <PageHeader
        title="People"
        description="Manage trusted contacts and the specific information you share."
        action={<ContactDialog actor={actor} />}
      />
      <PeopleNav />
      <h2 className="mb-3 text-lg font-semibold">Trusted People</h2>
      {contacts.length ? (
        <ul className="divide-y divide-divider rounded-md border border-divider bg-surface">
          {contacts.slice(current * pageSize, (current + 1) * pageSize).map((contact) => (
            <li key={contact.id} className="min-w-0 space-y-3 p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <Avatar initials={initialsOf(contact.name)} />
                <div className="min-w-0 wrap-anywhere">
                  <h3 className="font-semibold">{contact.name}</h3>
                  <p className="text-sm text-muted-foreground">
                    {contact.email}
                    {contact.relationship && ' · ' + contact.relationship}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {contact.invitation
                      ? 'Invitation ' + contact.invitation.state
                      : 'Contact created'}
                    {contact.invitation?.state === 'pending' &&
                      ' · Expires ' + localDateTime(contact.invitation.expiresAt)}
                    {contact.recipient &&
                      (contact.recipient.ready
                        ? ' · Ready for sharing'
                        : ' · Verification required')}
                  </p>
                </div>
              </div>
              <ContactActions actor={actor} contact={contact} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-md border border-divider p-4 text-muted-foreground">
          Add a trusted person to prepare a demo invitation.
        </p>
      )}
      {contacts.length > pageSize && (
        <div className="mt-3 flex gap-2">
          <Button variant="secondary" disabled={!current} onClick={() => setPage(current - 1)}>
            Previous
          </Button>
          <Button
            variant="secondary"
            disabled={(current + 1) * pageSize >= contacts.length}
            onClick={() => setPage(current + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </>
  );
};

const Outgoing = () => {
  const actor = useSharingActor();
  useSharingChanges();
  const notify = useToast();
  const { search } = useLocation();
  const filter = new URLSearchParams(search).get('contact');
  const [count, setCount] = React.useState(pageSize);
  // Long shares list their first few records until the owner asks for the rest.
  const [expanded, setExpanded] = React.useState<ReadonlySet<string>>(new Set());
  const [revoking, setRevoking] = React.useState<{ id: string; revision: number }>();
  const revokeTrigger = React.useRef<HTMLButtonElement | null>(null);
  const [error, setError] = React.useState('');
  const shares = sharingService
    .outgoing(actor)
    .filter(({ share }) => !filter || share.contactId === filter);
  const target = shares.find(({ share }) => share.id === revoking?.id);
  const contactIds = new Set(sharingService.listContacts(actor).map(({ id }) => id));
  return (
    <>
      <PageHeader
        title="Shared by me"
        description="See who can open your information, and update or revoke their access."
        action={
          <Button asChild>
            <Link to="/people/share">Share information</Link>
          </Button>
        }
      />
      <PeopleNav />
      {filter && (
        <Link className="mb-3 inline-block py-2" to="/people/shared-by-me">
          Show all shares
        </Link>
      )}
      {shares.length ? (
        <ul className="space-y-3">
          {shares.slice(0, count).map(({ share, status, entries }) => (
            <li
              key={share.id}
              className="min-w-0 space-y-3 rounded-md border border-divider bg-surface p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 wrap-anywhere">
                  <h2 className="font-semibold">{share.recipient.name}</h2>
                  <p className="text-sm text-muted-foreground">
                    {share.recipient.email} · {status} · {expiryLabel(share.expiresAt)}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Shared {localDateTime(share.issuedAt)}
                    {!contactIds.has(share.contactId) && ' · Removed from Trusted People'}
                  </p>
                </div>
                {['active', 'partial', 'verification required'].includes(status) && (
                  <Button
                    variant="ghost"
                    onClick={(event) => {
                      revokeTrigger.current = event.currentTarget;
                      setError('');
                      setRevoking({ id: share.id, revision: share.revision });
                    }}
                  >
                    Revoke access
                  </Button>
                )}
              </div>
              <ul className="divide-y divide-divider border-t border-divider">
                {(expanded.has(share.id) ? entries : entries.slice(0, entryPreview)).map(
                  ({ entry, active, changed, availableFiles }) => (
                    <li key={entry.id} className="space-y-1 py-3">
                      <p className="wrap-anywhere font-medium">{entry.snapshot.title}</p>
                      <p className="text-sm text-muted-foreground">
                        {active ? 'Available' : (entry.ended ?? status)}
                        {changed ? ' · Source has changed' : ''}
                      </p>
                      <details>
                        <summary className="cursor-pointer py-1 text-sm">What they can see</summary>
                        <dl className="space-y-2 text-sm">
                          {entry.snapshot.fields.map((field) => (
                            <div key={field.label}>
                              <dt>{field.label}</dt>
                              <dd className="wrap-anywhere text-muted-foreground">
                                {field.sensitive ? 'Included · masked' : field.value}
                              </dd>
                            </div>
                          ))}
                        </dl>
                        {entry.files.length > 0 && (
                          <p className="mt-1 text-sm text-muted-foreground">
                            {entry.files
                              .map((file) => file.label + ' (version ' + file.number + ')')
                              .join(', ')}{' '}
                            · {availableFiles} retained
                          </p>
                        )}
                      </details>
                      {!entry.parentId &&
                        sharingService.updateSelection(actor, share.id, entry.id) && (
                          <Button asChild variant="secondary" size="sm">
                            <Link to={'/people/share?update=' + share.id + '&entry=' + entry.id}>
                              Share updated information
                            </Link>
                          </Button>
                        )}
                    </li>
                  ),
                )}
              </ul>
              {entries.length > entryPreview && (
                <Button
                  variant="ghost"
                  size="sm"
                  aria-expanded={expanded.has(share.id)}
                  onClick={() =>
                    setExpanded((current) => {
                      const next = new Set(current);
                      if (next.has(share.id)) next.delete(share.id);
                      else next.add(share.id);
                      return next;
                    })
                  }
                >
                  {expanded.has(share.id)
                    ? 'Show fewer records'
                    : 'Show all ' + entries.length + ' records'}
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-md border border-divider p-4 text-muted-foreground">
          There are no sharing arrangements to show.
        </p>
      )}
      {shares.length > count && (
        <Button className="mt-3" variant="secondary" onClick={() => setCount(count + pageSize)}>
          Show more
        </Button>
      )}
      <Dialog
        open={Boolean(revoking)}
        onOpenChange={(open) => {
          if (!open) setRevoking(undefined);
        }}
      >
        <DialogContent
          data-cover-toasts=""
          onCloseAutoFocus={(event) => restoreFocus(event, revokeTrigger.current)}
        >
          <DialogHeader>
            <DialogTitle>Revoke access?</DialogTitle>
            <DialogDescription>
              They will no longer be able to open this information in Nithly. Anything already
              downloaded or copied may still exist.
            </DialogDescription>
          </DialogHeader>
          <ResultAlert error={error} />
          {target && (
            <div className="space-y-1">
              <p className="wrap-anywhere font-medium">{target.share.recipient.name}</p>
              <ul className="list-disc pl-5 text-sm">
                {target.share.entries
                  .filter((entry) => !entry.ended)
                  .map((entry) => (
                    <li className="wrap-anywhere" key={entry.id}>
                      {entry.snapshot.title}
                    </li>
                  ))}
              </ul>
            </div>
          )}
          <DialogFooter>
            <Button variant="secondary" onClick={() => setRevoking(undefined)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (!revoking) return;
                const result = sharingService.revoke(actor, revoking.id, revoking.revision);
                if (!result.ok) {
                  setError(errorText[result.error]);
                  return;
                }
                setRevoking(undefined);
                notify({ title: 'Access revoked', variant: 'success' });
              }}
            >
              Revoke access
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export const PeoplePage = () => {
  const { pathname } = useLocation();
  if (pathname === '/people/shared-by-me') return <Outgoing />;
  if (pathname === '/people/shared-with-me')
    return (
      <>
        <PageHeader
          title="Shared with me"
          description="Information shared with this account appears here."
        />
        <PeopleNav />
        <p className="rounded-md border border-divider p-4 text-muted-foreground">
          Nothing has been shared with this account. Open a demo invitation to try the recipient
          experience.
        </p>
      </>
    );
  return <TrustedPeople />;
};
