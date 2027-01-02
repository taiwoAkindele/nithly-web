import type { PersonalData } from '@/api/compatible';
import { useState } from 'react';
import {
  Link,
  useFetcher,
  useLoaderData,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from 'react-router';
import { z } from 'zod';
import { Alert } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PageHeader } from '@/layouts/page-header';
import { ApiFailure, formFailure, requireAuthentication } from '@/api/transport';
import { privacyApi } from './api';
import { workspacesApi } from '@/features/workspaces/api';
import {
  id,
  personalDataLimit,
  personalDataQuery,
  type PersonContact,
  type PersonRecord,
  type ResponseExport,
} from '@/api/contracts/contracts';
import { formatDateTime } from '@/components/dates';
import { useExportDownload } from '@/api/download';
import { RequestError } from '@/app/layout';
import { SettingsRow } from '@/app/settings-layout';
import { contactPath, marketingLabels, plural } from '@/features/contacts/contact-words';
import { can } from '@/lib/permissions';
import { StatusBadge } from '@/components/status-badge';
import { useFeedback } from '@/hooks/use-feedback';

export const loadPersonalData = async ({ params, request }: LoaderFunctionArgs) => {
  const organizationId = id.safeParse(params.orgId);
  if (!organizationId.success) throw new Response(null, { status: 404 });
  return requireAuthentication(workspacesApi.organization(organizationId.data, request.signal));
};

/** What the page asks of the server. The address always travels in the body, never the URL. */
const personalDataIntent = z.discriminatedUnion('intent', [
  z.strictObject({ intent: z.literal('search'), email: z.string() }),
  z.strictObject({ intent: z.literal('export'), email: z.string() }),
  z.strictObject({ intent: z.literal('withdraw'), email: z.string() }),
  z.strictObject({ intent: z.literal('delete'), email: z.string(), confirm: z.string() }),
]);

export type PersonalDataResult = {
  found?: PersonalData;
  download?: ResponseExport;
  notice?: string;
  error?: ReturnType<typeof formFailure>;
  fields?: Record<string, string>;
};

const enterAddress = 'Enter the whole address, such as name@example.com.';

export const handlePersonalData = async ({
  params,
  request,
}: ActionFunctionArgs): Promise<PersonalDataResult> => {
  const organizationId = id.safeParse(params.orgId);
  if (!organizationId.success) throw new Response(null, { status: 404 });
  const orgId = organizationId.data;
  const { signal } = request;
  const body = personalDataIntent.safeParse(await request.json());
  if (!body.success) {
    return { error: { message: 'That action is unavailable.', requestId: undefined } };
  }
  const address = personalDataQuery.shape.email.safeParse(body.data.email);
  if (!address.success) return { fields: { email: enterAddress } };
  const email = address.data;
  try {
    switch (body.data.intent) {
      case 'search':
        return {
          found: await requireAuthentication(privacyApi.findPersonalData(orgId, email, signal)),
        };
      case 'export':
        return {
          download: await requireAuthentication(
            privacyApi.exportPersonalData(orgId, email, signal),
          ),
        };
      case 'withdraw': {
        const { withdrawn } = await requireAuthentication(
          privacyApi.withdrawPersonalConsent(orgId, email, signal),
        );
        return {
          notice:
            withdrawn > 0
              ? 'Marketing consent withdrawn.'
              : 'This address is now unsubscribed from marketing.',
        };
      }
      case 'delete': {
        const confirm = body.data.confirm.trim().toLowerCase();
        if (confirm !== email) {
          return { fields: { confirm: 'Type the address again to confirm.' } };
        }
        const { deleted, contacts } = await requireAuthentication(
          privacyApi.deletePersonalData(orgId, email, confirm, signal),
        );
        return {
          notice: `Erased ${deleted.toLocaleString()} ${deleted === 1 ? 'response' : 'responses'}${contacts ? ' and the contact' : ''}.`,
        };
      }
    }
  } catch (error) {
    if (error instanceof ApiFailure && error.status === 422 && error.fields) {
      return { fields: error.fields };
    }
    return { error: formFailure(error) };
  }
};

const submitJson = { method: 'post', encType: 'application/json' } as const;

const consentText: Record<NonNullable<PersonRecord['consent']>, string> = {
  given: 'Given',
  withdrawn: 'Withdrawn',
  not_given: 'Not given',
};

/** Opens the response on its form. */
const responseLink = (orgId: string, record: PersonRecord) => {
  const params = new URLSearchParams({ tab: 'responses' });
  if (record.status === 'spam') params.set('status', 'spam');
  params.set('response', record.id);
  return `/organizations/${orgId}/forms/${record.form.id}?${params.toString()}`;
};

const RecordsTable = ({ orgId, found }: { orgId: string; found: PersonalData }) => (
  <div className="rounded-xl border border-divider bg-surface">
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Form</TableHead>
          <TableHead>Website</TableHead>
          <TableHead>Received</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Marketing consent</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {found.records.map((record) => (
          <TableRow key={record.id}>
            <TableCell>
              <Link
                to={responseLink(orgId, record)}
                className="block max-w-48 truncate font-medium sm:max-w-68"
                title={record.form.name}
              >
                {record.form.name}
              </Link>
            </TableCell>
            <TableCell>{record.website?.name ?? 'No website'}</TableCell>
            <TableCell>{formatDateTime(record.receivedAt)}</TableCell>
            <TableCell>
              <span className="flex flex-wrap gap-2">
                <StatusBadge status={record.status} />
                {record.restricted && <StatusBadge status="restricted" />}
              </span>
            </TableCell>
            <TableCell>{record.consent ? consentText[record.consent] : 'Not asked'}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </div>
);

const ContactSummary = ({
  orgId,
  contact,
  canOpen,
}: {
  orgId: string;
  contact: PersonContact;
  canOpen: boolean;
}) => (
  <dl className="divide-y divide-divider border-y border-divider">
    <SettingsRow label="Contact">
      <span className="flex flex-wrap items-center gap-2">
        {canOpen ? (
          <Link to={contactPath(orgId, contact.id)} className="font-medium wrap-anywhere">
            {contact.name}
          </Link>
        ) : (
          <span className="font-medium wrap-anywhere">{contact.name}</span>
        )}
        {contact.restricted && <StatusBadge status="restricted" />}
      </span>
      <p className="text-muted-foreground">
        Marketing: {marketingLabels[contact.marketing].toLowerCase()} ·{' '}
        {plural(contact.notes, 'note')}
        {contact.deleted && ' · in Recently deleted'}
      </p>
    </SettingsRow>
  </dl>
);

const DeleteAllDialog = ({
  email,
  total,
  hasContact,
  open,
  onOpenChange,
  onDeleted,
}: {
  email: string;
  total: number;
  hasContact: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
}) => {
  const deleting = useFetcher<PersonalDataResult>();
  const [confirm, setConfirm] = useState('');
  const pending = deleting.state !== 'idle';
  const result = pending ? undefined : deleting.data;
  useFeedback(deleting, { inlineErrors: true, onDone: onDeleted });
  const matches = confirm.trim().toLowerCase() === email;
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete every record for this address?</AlertDialogTitle>
          <AlertDialogDescription>
            {hasContact && 'Their contact and its notes, and '}
            {total.toLocaleString()} {total === 1 ? 'response' : 'responses'} with consent records
            and history, are erased and can’t be brought back. Conversions stay counted, with
            nothing personal behind them. Backups and copies already exported or emailed aren’t
            affected.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <form
          id="delete-personal-data"
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void deleting.submit({ intent: 'delete', email, confirm }, submitJson);
          }}
        >
          {result?.error && <RequestError {...result.error} />}
          <Field
            label="Type the address to confirm"
            hint={email}
            error={result?.fields?.['confirm'] ?? result?.fields?.['email']}
          >
            {(control) => (
              <Input
                {...control}
                type="email"
                autoComplete="off"
                value={confirm}
                readOnly={pending}
                onChange={(event) => setConfirm(event.target.value)}
              />
            )}
          </Field>
        </form>
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <Button
            type="submit"
            form="delete-personal-data"
            variant="destructive"
            disabled={pending || !matches}
          >
            {pending ? 'Deleting…' : 'Delete all records'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

const WithdrawAllDialog = ({
  email,
  open,
  onOpenChange,
  onWithdrawn,
}: {
  email: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onWithdrawn: () => void;
}) => {
  const withdrawing = useFetcher<PersonalDataResult>();
  const pending = withdrawing.state !== 'idle';
  useFeedback(withdrawing, { inlineErrors: true, onDone: onWithdrawn });
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Withdraw marketing consent?</AlertDialogTitle>
          <AlertDialogDescription>
            Every consent this address gave in this workspace is marked withdrawn, with your name
            and the time, and the address is unsubscribed from marketing. The responses themselves
            are kept.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {!pending && withdrawing.data?.error && <RequestError {...withdrawing.data.error} />}
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <Button
            disabled={pending}
            onClick={() => void withdrawing.submit({ intent: 'withdraw', email }, submitJson)}
          >
            {pending ? 'Withdrawing…' : 'Withdraw consent'}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};

export const PersonalDataPage = () => {
  const organization = useLoaderData<typeof loadPersonalData>();
  const lookup = useFetcher<PersonalDataResult>();
  const exporting = useFetcher<PersonalDataResult>();
  const [email, setEmail] = useState('');
  const [dialog, setDialog] = useState<'withdraw' | 'delete' | null>(null);
  useFeedback(exporting);
  useExportDownload(exporting);

  if (!can(organization, 'submissions.read')) {
    return (
      <>
        <PageHeader title="Personal data" />
        <Alert variant="info" title="Owners handle personal data requests">
          Your role can’t view form responses. Ask an owner of {organization.name} to find, copy or
          delete someone’s records.
        </Alert>
      </>
    );
  }

  const searching = lookup.state !== 'idle';
  const result = searching ? undefined : lookup.data;
  const found = result?.found;
  const refresh = () => {
    setDialog(null);
    if (found) void lookup.submit({ intent: 'search', email: found.email }, submitJson);
  };
  const overLimit = found ? found.total > found.records.length : false;
  const canExport = can(organization, 'submissions.export');
  const canManage = can(organization, 'submissions.manage');
  const canDelete = can(organization, 'submissions.delete');
  const contact = found?.contact ?? null;
  const holdsAnything = Boolean(found && (found.total > 0 || contact));
  const consentGiven =
    contact?.marketing === 'subscribed' ||
    (found?.records.some((record) => record.consent === 'given') ?? false);

  return (
    <>
      <PageHeader
        title="Personal data"
        description="Find what this workspace holds about one person, give them a copy, withdraw their marketing consent or delete their records. Check that a request really comes from the person before acting on it."
      />
      <div className="space-y-5">
        <form
          className="max-w-xl space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void lookup.submit({ intent: 'search', email }, submitJson);
          }}
        >
          <Field
            label="Email address"
            hint="Exact matches only. Responses to forms without an email question can’t be found."
            error={result?.fields?.['email']}
          >
            {(control) => (
              <Input
                {...control}
                type="email"
                autoComplete="off"
                value={email}
                required
                maxLength={254}
                onChange={(event) => setEmail(event.target.value)}
              />
            )}
          </Field>
          <Button type="submit" disabled={searching}>
            {searching ? 'Finding…' : 'Find records'}
          </Button>
        </form>

        {result?.error && <RequestError {...result.error} />}

        {found && (
          <section aria-labelledby="personal-data-records" className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 id="personal-data-records" className="text-lg font-semibold">
                  Records for {found.email}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {holdsAnything
                    ? `${contact ? 'A contact and ' : ''}${plural(found.total, 'response')}.`
                    : 'Nothing in this workspace matches this address.'}
                  {found.unsubscribed && ' This address has unsubscribed from marketing.'}
                </p>
              </div>
              {holdsAnything && (
                <div className="flex flex-wrap gap-2">
                  {canExport && (
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={overLimit || exporting.state !== 'idle'}
                      onClick={() =>
                        void exporting.submit({ intent: 'export', email: found.email }, submitJson)
                      }
                    >
                      {exporting.state !== 'idle' ? 'Preparing…' : 'Download a copy'}
                    </Button>
                  )}
                  {canManage && consentGiven && (
                    <Button size="sm" variant="secondary" onClick={() => setDialog('withdraw')}>
                      Withdraw marketing consent
                    </Button>
                  )}
                  {canDelete && (
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={overLimit}
                      onClick={() => setDialog('delete')}
                    >
                      Delete all records
                    </Button>
                  )}
                </div>
              )}
            </div>
            {overLimit && (
              <Alert variant="warning" title="Too many records to handle here">
                Showing the newest {found.records.length.toLocaleString()} of{' '}
                {found.total.toLocaleString()}. Copies and deletion cover at most{' '}
                {personalDataLimit.toLocaleString()} records; contact Nithly support to handle this
                request.
              </Alert>
            )}
            {contact && (
              <ContactSummary
                orgId={organization.id}
                contact={contact}
                canOpen={can(organization, 'contacts.read')}
              />
            )}
            {found.total > 0 && <RecordsTable orgId={organization.id} found={found} />}
            <WithdrawAllDialog
              key={`withdraw-${dialog === 'withdraw'}`}
              email={found.email}
              open={dialog === 'withdraw'}
              onOpenChange={(open) => setDialog(open ? 'withdraw' : null)}
              onWithdrawn={refresh}
            />
            <DeleteAllDialog
              key={`delete-${dialog === 'delete'}`}
              email={found.email}
              total={found.total}
              hasContact={Boolean(contact)}
              open={dialog === 'delete'}
              onOpenChange={(open) => setDialog(open ? 'delete' : null)}
              onDeleted={refresh}
            />
          </section>
        )}
      </div>
    </>
  );
};
