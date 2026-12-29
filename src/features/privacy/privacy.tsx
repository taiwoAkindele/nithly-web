import type { PrivacySettingsView } from '@/api/compatible';
import { useState } from 'react';
import {
  useFetcher,
  useLoaderData,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from 'react-router';
import { z } from 'zod';
import { Alert } from '@/components/ui/alert';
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
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/layouts/page-header';
import { ApiFailure, formFailure, requireAuthentication } from '@/api/transport';
import { privacyApi } from './api';
import { workspacesApi } from '@/features/workspaces/api';
import { CheckField } from '@/features/forms/builder-controls';
import { collectionReasons } from '@/features/forms/collection';
import {
  analyticsRetention,
  contactRetentionDays,
  id,
  privacyDetails,
  privacyRetention,
  type PrivacyRetention,
} from '@/api/contracts/contracts';
import { formatDateTime } from '@/components/dates';
import { RequestError } from '@/app/layout';
import { can } from '@/lib/permissions';
import { SettingsRow, SettingsSection } from '@/app/settings-layout';
import { useFeedback } from '@/hooks/use-feedback';

export const loadPrivacy = async ({ params, request }: LoaderFunctionArgs) => {
  const organizationId = id.safeParse(params.orgId);
  if (!organizationId.success) throw new Response(null, { status: 404 });
  const orgId = organizationId.data;
  const { signal } = request;
  const organization = await requireAuthentication(workspacesApi.organization(orgId, signal));
  if (!can(organization, 'privacy.read')) return { organization, privacy: null };
  const privacy = await requireAuthentication(privacyApi.privacy(orgId, signal));
  return { organization, privacy };
};

const privacyIntent = z.discriminatedUnion('intent', [
  z.strictObject({ intent: z.literal('details'), revision: z.number(), values: z.unknown() }),
  z.strictObject({ intent: z.literal('retention'), revision: z.number(), values: z.unknown() }),
  z.strictObject({ intent: z.literal('analytics'), revision: z.number(), values: z.unknown() }),
  z.strictObject({ intent: z.literal('contacts'), revision: z.number(), values: z.unknown() }),
]);

export type PrivacyResult = {
  notice?: string;
  error?: ReturnType<typeof formFailure>;
  fields?: Record<string, string>;
};

/** Field messages from a schema's issues, by the field each one is about. */
const fieldMessages = (error: z.ZodError, messages: Record<string, string>) =>
  Object.fromEntries(
    error.issues
      .map((issue) => String(issue.path[0] ?? ''))
      .filter((key) => key in messages)
      .map((key) => [key, messages[key] ?? '']),
  );

const detailMessages = {
  privacyPolicyUrl: 'Enter a link that starts with https://.',
};
const retentionMessages = {
  acceptedDays: 'Enter a number of days from 1 to 3,650.',
  spamDays: 'Enter a number of days from 1 to 90.',
};
const analyticsMessages = {
  pageViewDays: 'Enter a number of days from 1 to 396.',
  sessionDays: 'Enter a number of days from 30 to 760.',
};

const contactMessage = 'Enter a number of days from 30 to 3,650.';

export const savePrivacy = async ({
  params,
  request,
}: ActionFunctionArgs): Promise<PrivacyResult> => {
  const organizationId = id.safeParse(params.orgId);
  if (!organizationId.success) throw new Response(null, { status: 404 });
  const orgId = organizationId.data;
  const body = privacyIntent.safeParse(await request.json());
  if (!body.success) {
    return { error: { message: 'That action is unavailable.', requestId: undefined } };
  }
  try {
    const { intent, revision, values } = body.data;
    if (intent === 'details') {
      const input = privacyDetails.safeParse(values);
      if (!input.success) return { fields: fieldMessages(input.error, detailMessages) };
      await requireAuthentication(
        privacyApi.savePrivacyDetails(orgId, { ...input.data, revision }, request.signal),
      );
      return { notice: 'Privacy policy link saved.' };
    }
    if (intent === 'analytics') {
      const input = analyticsRetention.safeParse(values);
      if (!input.success) return { fields: fieldMessages(input.error, analyticsMessages) };
      await requireAuthentication(
        privacyApi.saveAnalyticsRetention(orgId, { ...input.data, revision }, request.signal),
      );
      return { notice: 'Analytics retention saved.' };
    }
    if (intent === 'contacts') {
      const input = contactRetentionDays.safeParse(values);
      if (!input.success) return { fields: { days: contactMessage } };
      await requireAuthentication(
        privacyApi.saveContactRetention(orgId, { days: input.data, revision }, request.signal),
      );
      return { notice: 'Contact retention saved.' };
    }
    const input = privacyRetention.safeParse(values);
    if (!input.success) return { fields: fieldMessages(input.error, retentionMessages) };
    await requireAuthentication(
      privacyApi.savePrivacyRetention(orgId, { ...input.data, revision }, request.signal),
    );
    return { notice: 'Retention saved.' };
  } catch (error) {
    if (error instanceof ApiFailure && error.status === 422 && error.fields) {
      return { fields: error.fields };
    }
    return { error: formFailure(error) };
  }
};

const submitJson = { method: 'post', encType: 'application/json' } as const;

const DetailsDialog = ({
  privacy,
  open,
  onOpenChange,
}: {
  privacy: PrivacySettingsView;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const saving = useFetcher<PrivacyResult>();
  const pending = saving.state !== 'idle';
  const result = pending ? undefined : saving.data;
  const [policyUrl, setPolicyUrl] = useState(privacy.details.privacyPolicyUrl ?? '');
  useFeedback(saving, { inlineErrors: true, onDone: () => onOpenChange(false) });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit privacy policy link</DialogTitle>
          <DialogDescription>
            Forms show it under the Submit button, unless a form links its own. Leave it empty if
            your website already explains how you handle information.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void saving.submit(
              {
                intent: 'details',
                revision: privacy.revision,
                values: { privacyPolicyUrl: policyUrl.trim() || null },
              },
              submitJson,
            );
          }}
        >
          {result?.error && <RequestError {...result.error} />}
          <Field
            label="Privacy policy link (optional)"
            hint="A page on your website starting with https://."
            error={result?.fields?.['privacyPolicyUrl']}
          >
            {(control) => (
              <Input
                {...control}
                type="url"
                inputMode="url"
                placeholder="https://"
                value={policyUrl}
                onChange={(event) => setPolicyUrl(event.target.value)}
                maxLength={2048}
                readOnly={pending}
                autoFocus
              />
            )}
          </Field>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? 'Saving…' : 'Save link'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

type RetentionKey = Exclude<keyof PrivacyRetention, 'testDays'>;
const retentionLabels: Record<RetentionKey, string> = {
  acceptedDays: 'Accepted responses',
  spamDays: 'Spam',
};

const RetentionDialog = ({
  privacy,
  open,
  onOpenChange,
}: {
  privacy: PrivacySettingsView;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const saving = useFetcher<PrivacyResult>();
  const pending = saving.state !== 'idle';
  const result = pending ? undefined : saving.data;
  const start = privacy.retention ?? privacy.defaults;
  const [values, setValues] = useState({
    acceptedDays: String(start.acceptedDays),
    spamDays: String(start.spamDays),
  });
  useFeedback(saving, { inlineErrors: true, onDone: () => onOpenChange(false) });
  const keys = Object.keys(retentionLabels) as RetentionKey[];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{privacy.retention ? 'Edit retention' : 'Confirm retention'}</DialogTitle>
          <DialogDescription>
            After this many days a response is deleted for good. Changes apply to responses received
            from now on; earlier responses keep the date they were given.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void saving.submit(
              {
                intent: 'retention',
                revision: privacy.revision,
                values: {
                  // Kept as it was: it only covers tests saved before Preview stopped saving them.
                  testDays: start.testDays,
                  ...Object.fromEntries(keys.map((key) => [key, Number(values[key])])),
                },
              },
              submitJson,
            );
          }}
        >
          {result?.error && <RequestError {...result.error} />}
          {keys.map((key) => (
            <Field
              key={key}
              label={`${retentionLabels[key]} (days)`}
              hint={
                key === 'acceptedDays'
                  ? 'A form can keep its accepted responses for a different time.'
                  : undefined
              }
              error={result?.fields?.[key]}
            >
              {(control) => (
                <Input
                  {...control}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={key === 'acceptedDays' ? 3650 : 90}
                  step={1}
                  value={values[key]}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, [key]: event.target.value }))
                  }
                  required
                  readOnly={pending}
                />
              )}
            </Field>
          ))}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? 'Saving…' : privacy.retention ? 'Save retention' : 'Confirm retention'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

/** Whether the workspace takes real responses, and if not, why and what to do. */
const CollectionStatus = ({
  privacy,
  reasons,
}: {
  privacy: PrivacySettingsView;
  reasons: string[];
}) => {
  if (privacy.readiness.ready) {
    return (
      <Alert variant="success" title="Taking responses">
        Your setup meets Nithly’s platform requirements, so published forms on verified websites
        take responses. This isn’t a legal review: your business stays responsible for its notices,
        lawful basis and compliance.
      </Alert>
    );
  }
  const [first] = reasons;
  if (privacy.hold === 'suspended' || privacy.hold === 'rejected') {
    return (
      <Alert
        variant="danger"
        title={privacy.hold === 'suspended' ? 'Responses are suspended' : 'Responses stay off'}
      >
        {first}
      </Alert>
    );
  }
  if (privacy.hold === 'review') {
    return (
      <Alert variant="warning" title="Under review">
        {first}
      </Alert>
    );
  }
  return (
    <Alert variant="warning" title="Not taking responses yet">
      <ul className="list-disc space-y-1 pl-5">
        {reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      <p className="mt-2">Responses start by themselves once these are done.</p>
    </Alert>
  );
};

const analyticsLabels = {
  pageViewDays: { label: 'Page views', min: 1, max: 396 },
  sessionDays: { label: 'Visits', min: 30, max: 760 },
} as const;
type AnalyticsKey = keyof typeof analyticsLabels;

const AnalyticsRetentionDialog = ({
  privacy,
  onOpenChange,
}: {
  privacy: PrivacySettingsView;
  onOpenChange: (open: boolean) => void;
}) => {
  const saving = useFetcher<PrivacyResult>();
  const pending = saving.state !== 'idle';
  const result = pending ? undefined : saving.data;
  const start = privacy.analytics.retention;
  const [values, setValues] = useState({
    pageViewDays: String(start.pageViewDays),
    sessionDays: String(start.sessionDays),
  });
  useFeedback(saving, { inlineErrors: true, onDone: () => onOpenChange(false) });
  const keys = Object.keys(analyticsLabels) as AnalyticsKey[];
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit analytics retention</DialogTitle>
          <DialogDescription>
            Visits and page views your websites’ tracking code records are deleted after this many
            days. Changes apply to what’s received from now on.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void saving.submit(
              {
                intent: 'analytics',
                revision: privacy.revision,
                values: Object.fromEntries(keys.map((key) => [key, Number(values[key])])),
              },
              submitJson,
            );
          }}
        >
          {result?.error && <RequestError {...result.error} />}
          {keys.map((key) => (
            <Field
              key={key}
              label={`${analyticsLabels[key].label} (days)`}
              hint={`From ${analyticsLabels[key].min} to ${analyticsLabels[key].max} days.`}
              error={result?.fields?.[key]}
            >
              {(control) => (
                <Input
                  {...control}
                  type="number"
                  inputMode="numeric"
                  min={analyticsLabels[key].min}
                  max={analyticsLabels[key].max}
                  step={1}
                  value={values[key]}
                  onChange={(event) =>
                    setValues((current) => ({ ...current, [key]: event.target.value }))
                  }
                  required
                  readOnly={pending}
                />
              )}
            </Field>
          ))}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? 'Saving…' : 'Save retention'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

/** Contacts are kept until deleted, unless the business chooses a period without activity. */
const ContactRetentionDialog = ({
  privacy,
  onClose,
}: {
  privacy: PrivacySettingsView;
  onClose: () => void;
}) => {
  const saving = useFetcher<PrivacyResult>();
  const pending = saving.state !== 'idle';
  const result = pending ? undefined : saving.data;
  const current = privacy.contactRetentionDays ?? null;
  const [expires, setExpires] = useState(current !== null);
  const [value, setValue] = useState(String(current ?? 730));
  useFeedback(saving, { inlineErrors: true, onDone: onClose });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit contact retention</DialogTitle>
          <DialogDescription>
            Contacts with no new responses, notes or changes for this long move to Recently deleted,
            then are deleted for good 30 days later. This applies to contacts you already have.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void saving.submit(
              {
                intent: 'contacts',
                revision: privacy.revision,
                values: expires ? Number(value) : null,
              },
              submitJson,
            );
          }}
        >
          {result?.error && <RequestError {...result.error} />}
          <CheckField
            label="Delete contacts after a time without activity"
            checked={expires}
            disabled={pending}
            onChange={setExpires}
          />
          {expires && (
            <Field
              label="Days without activity"
              hint="From 30 to 3,650 days."
              error={result?.fields?.['days']}
            >
              {(control) => (
                <Input
                  {...control}
                  type="number"
                  inputMode="numeric"
                  min={30}
                  max={3650}
                  step={1}
                  value={value}
                  onChange={(event) => setValue(event.target.value)}
                  required
                  readOnly={pending}
                />
              )}
            </Field>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? 'Saving…' : 'Save retention'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

const days = (count: number) => `${count.toLocaleString()} ${count === 1 ? 'day' : 'days'}`;

const NotSet = () => <span className="text-muted-foreground">Not set</span>;

type Editing = 'details' | 'retention' | 'analytics' | 'contacts';

export const PrivacyPage = () => {
  const { organization, privacy } = useLoaderData<typeof loadPrivacy>();
  const [editing, setEditing] = useState<Editing | null>(null);

  if (!privacy) {
    return (
      <>
        <PageHeader title="Privacy" />
        <Alert variant="info" title="Owners manage privacy settings">
          Your role can’t view these settings. Ask an owner of {organization.name} about how this
          workspace handles personal information.
        </Alert>
      </>
    );
  }

  const canManage = can(organization, 'privacy.manage');
  const editButton = (what: Editing, label = 'Edit') =>
    canManage && (
      <Button size="sm" variant="secondary" onClick={() => setEditing(what)}>
        {label}
      </Button>
    );
  const { details, retention, readiness, analytics } = privacy;
  const shownRetention = retention ?? privacy.defaults;
  const reasons = collectionReasons(readiness.blockers, 'workspace');

  return (
    <>
      <PageHeader
        title="Privacy"
        description={`The privacy policy ${organization.name}’s forms link, and how long its information is kept.`}
      />
      <div className="space-y-10">
        <CollectionStatus privacy={privacy} reasons={reasons} />
        <SettingsSection
          id="privacy-details"
          title="Privacy policy"
          description="Optional. Forms show the link under the Submit button."
        >
          <SettingsRow label="Privacy policy link" action={editButton('details')}>
            {details.privacyPolicyUrl ? (
              <a
                href={details.privacyPolicyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="wrap-anywhere"
              >
                {details.privacyPolicyUrl}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            ) : (
              <>
                <NotSet />
                <p className="text-muted-foreground">
                  Forms show no link, unless a form has its own.
                </p>
              </>
            )}
          </SettingsRow>
        </SettingsSection>
        <SettingsSection
          id="privacy-retention"
          title="Retention"
          description={
            retention
              ? 'Responses are deleted for good after these periods.'
              : 'These are Nithly’s defaults. Confirm them or choose your own before taking responses.'
          }
        >
          {(Object.keys(retentionLabels) as RetentionKey[]).map((key, index) => (
            <SettingsRow
              key={key}
              label={retentionLabels[key]}
              action={index === 0 && editButton('retention', retention ? 'Edit' : 'Confirm')}
            >
              {days(shownRetention[key])}
              {!retention && <span className="text-muted-foreground"> (default)</span>}
            </SettingsRow>
          ))}
        </SettingsSection>
        {privacy.contactRetentionDays !== undefined && (
          <SettingsSection
            id="privacy-contacts"
            title="Contact retention"
            description="Separate from responses: deleting or expiring a response never deletes its contact."
          >
            <SettingsRow label="Contacts" action={editButton('contacts')}>
              {privacy.contactRetentionDays === null
                ? 'Kept until your team deletes them'
                : `Deleted after ${days(privacy.contactRetentionDays)} without activity`}
            </SettingsRow>
          </SettingsSection>
        )}
        <SettingsSection
          id="privacy-analytics"
          title="Analytics retention"
          description={
            analytics.retention.pageViewDays === analytics.defaults.pageViewDays &&
            analytics.retention.sessionDays === analytics.defaults.sessionDays
              ? 'Nithly’s defaults for what your websites’ tracking code records.'
              : 'Visits and page views are deleted for good after these periods.'
          }
        >
          {(Object.keys(analyticsLabels) as AnalyticsKey[]).map((key, index) => (
            <SettingsRow
              key={key}
              label={analyticsLabels[key].label}
              action={index === 0 && editButton('analytics')}
            >
              {days(analytics.retention[key])}
            </SettingsRow>
          ))}
          {privacy.updatedAt && (
            <SettingsRow label="Last changed">
              {formatDateTime(privacy.updatedAt)}
              {privacy.updatedBy && (
                <span className="text-muted-foreground">
                  {' '}
                  by {privacy.updatedBy.name ?? privacy.updatedBy.email}
                </span>
              )}
            </SettingsRow>
          )}
        </SettingsSection>
      </div>
      {editing === 'contacts' && (
        <ContactRetentionDialog privacy={privacy} onClose={() => setEditing(null)} />
      )}
      {editing === 'details' && (
        <DetailsDialog privacy={privacy} open onOpenChange={() => setEditing(null)} />
      )}
      {editing === 'analytics' && (
        <AnalyticsRetentionDialog privacy={privacy} onOpenChange={() => setEditing(null)} />
      )}
      {editing === 'retention' && (
        <RetentionDialog privacy={privacy} open onOpenChange={() => setEditing(null)} />
      )}
    </>
  );
};
