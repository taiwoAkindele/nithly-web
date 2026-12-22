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
import { ApiFailure, formFailure, marketingApi, requireAuthentication } from './api';
import { collectionReasons } from './collection';
import {
  id,
  privacyDetails,
  privacyRetention,
  type PrivacyDetails,
  type PrivacyRetention,
  type PrivacySettingsView,
} from './contracts';
import { formatDateTime } from './dates';
import { RequestError } from './layout';
import { can } from './permissions';
import { SettingsRow, SettingsSection } from './settings-layout';
import { useFeedback } from './use-feedback';

export const loadPrivacy = async ({ params, request }: LoaderFunctionArgs) => {
  const organizationId = id.safeParse(params.orgId);
  if (!organizationId.success) throw new Response(null, { status: 404 });
  const orgId = organizationId.data;
  const { signal } = request;
  const organization = await requireAuthentication(marketingApi.organization(orgId, signal));
  if (!can(organization, 'privacy.read')) return { organization, privacy: null };
  const privacy = await requireAuthentication(marketingApi.privacy(orgId, signal));
  return { organization, privacy };
};

const privacyIntent = z.discriminatedUnion('intent', [
  z.strictObject({ intent: z.literal('details'), revision: z.number(), values: z.unknown() }),
  z.strictObject({ intent: z.literal('retention'), revision: z.number(), values: z.unknown() }),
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
  controllerName: 'Enter the business name, up to 200 characters.',
  privacyEmail: 'Enter an email address, such as privacy@example.com.',
  privacyPolicyUrl: 'Enter a link that starts with https://.',
};
const retentionMessages = {
  acceptedDays: 'Enter a number of days from 1 to 3,650.',
  spamDays: 'Enter a number of days from 1 to 90.',
  testDays: 'Enter a number of days from 1 to 90.',
};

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
  const { intent, revision, values } = body.data;
  try {
    if (intent === 'details') {
      const input = privacyDetails.safeParse(values);
      if (!input.success) return { fields: fieldMessages(input.error, detailMessages) };
      await requireAuthentication(
        marketingApi.savePrivacyDetails(orgId, { ...input.data, revision }, request.signal),
      );
      return { notice: 'Privacy details saved.' };
    }
    const input = privacyRetention.safeParse(values);
    if (!input.success) return { fields: fieldMessages(input.error, retentionMessages) };
    await requireAuthentication(
      marketingApi.savePrivacyRetention(orgId, { ...input.data, revision }, request.signal),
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
  const [values, setValues] = useState<{ [Key in keyof PrivacyDetails]: string }>({
    controllerName: privacy.details?.controllerName ?? '',
    privacyEmail: privacy.details?.privacyEmail ?? '',
    privacyPolicyUrl: privacy.details?.privacyPolicyUrl ?? '',
  });
  useFeedback(saving, { inlineErrors: true, onDone: () => onOpenChange(false) });
  const set = (key: keyof PrivacyDetails) => (event: React.ChangeEvent<HTMLInputElement>) =>
    setValues((current) => ({ ...current, [key]: event.target.value }));
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit privacy details</DialogTitle>
          <DialogDescription>
            Every form shows these to the people who answer it, beside its privacy notice.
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
                values: {
                  controllerName: values.controllerName.trim(),
                  privacyEmail: values.privacyEmail.trim(),
                  privacyPolicyUrl: values.privacyPolicyUrl.trim() || null,
                },
              },
              submitJson,
            );
          }}
        >
          {result?.error && <RequestError {...result.error} />}
          <Field
            label="Business name"
            hint="The business responsible for the information your forms collect."
            error={result?.fields?.['controllerName']}
          >
            {(control) => (
              <Input
                {...control}
                autoComplete="organization"
                value={values.controllerName}
                onChange={set('controllerName')}
                maxLength={200}
                required
                readOnly={pending}
                autoFocus
              />
            )}
          </Field>
          <Field
            label="Privacy contact email"
            hint="Where people can ask about their information."
            error={result?.fields?.['privacyEmail']}
          >
            {(control) => (
              <Input
                {...control}
                type="email"
                autoComplete="email"
                value={values.privacyEmail}
                onChange={set('privacyEmail')}
                maxLength={254}
                required
                readOnly={pending}
              />
            )}
          </Field>
          <Field
            label="Privacy policy link (optional)"
            hint="Leave empty if every form links its own policy."
            error={result?.fields?.['privacyPolicyUrl']}
          >
            {(control) => (
              <Input
                {...control}
                type="url"
                inputMode="url"
                placeholder="https://"
                value={values.privacyPolicyUrl}
                onChange={set('privacyPolicyUrl')}
                maxLength={2048}
                readOnly={pending}
              />
            )}
          </Field>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="secondary">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? 'Saving…' : 'Save details'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

const retentionLabels: Record<keyof PrivacyRetention, string> = {
  acceptedDays: 'Accepted responses',
  spamDays: 'Spam',
  testDays: 'Test responses',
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
    testDays: String(start.testDays),
  });
  useFeedback(saving, { inlineErrors: true, onDone: () => onOpenChange(false) });
  const keys = Object.keys(retentionLabels) as (keyof PrivacyRetention)[];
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

const days = (count: number) => `${count.toLocaleString()} ${count === 1 ? 'day' : 'days'}`;

const NotSet = () => <span className="text-muted-foreground">Not set</span>;

export const PrivacyPage = () => {
  const { organization, privacy } = useLoaderData<typeof loadPrivacy>();
  const [editing, setEditing] = useState<'details' | 'retention' | null>(null);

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
  const editButton = (what: 'details' | 'retention', label = 'Edit') =>
    canManage && (
      <Button size="sm" variant="secondary" onClick={() => setEditing(what)}>
        {label}
      </Button>
    );
  const { details, retention, readiness } = privacy;
  const shownRetention = retention ?? privacy.defaults;
  const reasons = collectionReasons(readiness.blockers, 'workspace');

  return (
    <>
      <PageHeader
        title="Privacy"
        description={`Who is responsible for the information ${organization.name}’s forms collect, and how long it is kept.`}
      />
      <div className="space-y-10">
        {readiness.ready ? (
          <Alert variant="success" title="Ready for real responses">
            Your privacy setup is complete and Nithly has approved this workspace. Published forms
            on verified websites take real responses.
          </Alert>
        ) : (
          <Alert variant="warning" title="Not taking real responses yet">
            <ul className="list-disc space-y-1 pl-5">
              {reasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
            <p className="mt-2">Test responses from Preview keep working meanwhile.</p>
          </Alert>
        )}
        <SettingsSection
          id="privacy-details"
          title="Privacy details"
          description="Shown on every form, beside its privacy notice."
        >
          <SettingsRow label="Business name" action={editButton('details')}>
            {details ? (
              <span className="wrap-anywhere font-medium">{details.controllerName}</span>
            ) : (
              <NotSet />
            )}
          </SettingsRow>
          <SettingsRow label="Privacy contact">
            {details ? <span className="wrap-anywhere">{details.privacyEmail}</span> : <NotSet />}
          </SettingsRow>
          <SettingsRow label="Privacy policy">
            {details?.privacyPolicyUrl ? (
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
                <p className="text-muted-foreground">Forms can link their own policy instead.</p>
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
              : 'These are Nithly’s defaults. Confirm them or choose your own before taking real responses.'
          }
        >
          {(Object.keys(retentionLabels) as (keyof PrivacyRetention)[]).map((key, index) => (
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
        <SettingsSection id="privacy-approval" title="Real responses">
          <SettingsRow label="Nithly approval">
            {privacy.approval ? (
              <>Approved {formatDateTime(privacy.approval.approvedAt)}</>
            ) : (
              <>
                Not yet approved
                <p className="text-muted-foreground">
                  Nithly turns on real responses after reviewing your privacy setup.
                </p>
              </>
            )}
          </SettingsRow>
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
      {editing === 'details' && (
        <DetailsDialog privacy={privacy} open onOpenChange={() => setEditing(null)} />
      )}
      {editing === 'retention' && (
        <RetentionDialog privacy={privacy} open onOpenChange={() => setEditing(null)} />
      )}
    </>
  );
};
