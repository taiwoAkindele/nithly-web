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
import { Checkbox } from '@/components/ui/checkbox';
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
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/layouts/page-header';
import { ApiFailure, formFailure, requireAuthentication } from '@/api/transport';
import { privacyApi } from './api';
import { workspacesApi } from '@/features/workspaces/api';
import { collectionReasons } from '@/features/forms/collection';
import {
  id,
  privacyDetails,
  privacyRetention,
  type PrivacyDetails,
  type PrivacyRetention,
  type PrivacySettingsView,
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
  z.strictObject({
    intent: z.literal('agreements'),
    revision: z.number(),
    termsVersion: z.string(),
    dpaVersion: z.string(),
    decision: z.enum(['accepted', 'rejected']),
  }),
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
  try {
    if (body.data.intent === 'agreements') {
      const { revision, termsVersion, dpaVersion, decision } = body.data;
      const saved = await requireAuthentication(
        privacyApi.decideAgreements(
          orgId,
          { revision, termsVersion, dpaVersion, decision },
          request.signal,
        ),
      );
      if (decision === 'accepted') return { notice: 'Agreements accepted.' };
      return {
        notice: saved.agreements.accepted
          ? 'Your rejection is recorded. Real responses continue under the versions you accepted before.'
          : 'Your rejection is recorded.',
      };
    }
    const { intent, revision, values } = body.data;
    if (intent === 'details') {
      const input = privacyDetails.safeParse(values);
      if (!input.success) return { fields: fieldMessages(input.error, detailMessages) };
      await requireAuthentication(
        privacyApi.savePrivacyDetails(orgId, { ...input.data, revision }, request.signal),
      );
      return { notice: 'Privacy details saved.' };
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
      <Alert variant="success" title="Collecting real responses">
        Your setup meets Nithly’s platform requirements, so published forms on verified websites
        take real responses. This isn’t a legal review: your business stays responsible for its
        notices, lawful basis and compliance.
      </Alert>
    );
  }
  const [first] = reasons;
  if (privacy.hold === 'suspended' || privacy.hold === 'rejected') {
    return (
      <Alert
        variant="danger"
        title={
          privacy.hold === 'suspended' ? 'Real responses are suspended' : 'Real responses stay off'
        }
      >
        {first} Test responses from Preview keep working.
      </Alert>
    );
  }
  if (privacy.hold === 'review') {
    return (
      <Alert variant="warning" title="Under review">
        {first} Test responses from Preview keep working.
      </Alert>
    );
  }
  return (
    <Alert variant="warning" title="Not taking real responses yet">
      <ul className="list-disc space-y-1 pl-5">
        {reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      <p className="mt-2">
        Real responses start by themselves once these are done. Test responses from Preview keep
        working meanwhile.
      </p>
    </Alert>
  );
};

/** Accept or reject the published agreements, on behalf of the business. */
const AgreementsDialog = ({
  privacy,
  current,
  businessName,
  onOpenChange,
}: {
  privacy: PrivacySettingsView;
  current: NonNullable<PrivacySettingsView['agreements']['current']>;
  businessName: string;
  onOpenChange: (open: boolean) => void;
}) => {
  const deciding = useFetcher<PrivacyResult>();
  const pending = deciding.state !== 'idle';
  const result = pending ? undefined : deciding.data;
  const [agreed, setAgreed] = useState(false);
  useFeedback(deciding, { inlineErrors: true, onDone: () => onOpenChange(false) });
  const decide = (decision: 'accepted' | 'rejected') =>
    void deciding.submit(
      {
        intent: 'agreements',
        revision: privacy.revision,
        termsVersion: current.termsVersion,
        dpaVersion: current.dpaVersion,
        decision,
      },
      submitJson,
    );
  const update = privacy.agreements.accepted !== null;
  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Terms and data processing agreement</DialogTitle>
          <DialogDescription>
            {update
              ? 'Nithly has published new versions. Your earlier acceptance stays in effect either way.'
              : 'Accepting them is the last step before real responses.'}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {result?.error && <RequestError {...result.error} />}
          {current.summary && update && (
            <div>
              <p className="text-sm font-medium">What changed</p>
              <p className="text-sm text-muted-foreground">{current.summary}</p>
            </div>
          )}
          <ul className="space-y-1 text-sm">
            <li>
              <a href={current.termsUrl} target="_blank" rel="noopener noreferrer">
                Terms of Service, version {current.termsVersion}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </li>
            <li>
              <a href={current.dpaUrl} target="_blank" rel="noopener noreferrer">
                Data processing agreement, version {current.dpaVersion}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </li>
          </ul>
          <div className="flex items-start gap-3">
            <Checkbox
              id="agreements-accept"
              checked={agreed}
              disabled={pending}
              onCheckedChange={(checked) => setAgreed(checked === true)}
            />
            <Label htmlFor="agreements-accept" className="font-normal">
              I’ve read them, and I accept them on behalf of {businessName}.
            </Label>
          </div>
        </div>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
          {update && (
            <Button variant="secondary" disabled={pending} onClick={() => decide('rejected')}>
              Reject
            </Button>
          )}
          <Button disabled={pending || !agreed} onClick={() => decide('accepted')}>
            {pending ? 'Saving…' : 'Accept'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const days = (count: number) => `${count.toLocaleString()} ${count === 1 ? 'day' : 'days'}`;

const NotSet = () => <span className="text-muted-foreground">Not set</span>;

export const PrivacyPage = () => {
  const { organization, privacy } = useLoaderData<typeof loadPrivacy>();
  const [editing, setEditing] = useState<'details' | 'retention' | 'agreements' | null>(null);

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
  const { details, retention, readiness, agreements } = privacy;
  const shownRetention = retention ?? privacy.defaults;
  const reasons = collectionReasons(readiness.blockers, 'workspace');

  return (
    <>
      <PageHeader
        title="Privacy"
        description={`Who is responsible for the information ${organization.name}’s forms collect, and how long it is kept.`}
      />
      <div className="space-y-10">
        <CollectionStatus privacy={privacy} reasons={reasons} />
        {agreements.current && agreements.updatePending && (
          <Alert variant="info" title="Nithly has updated its agreements">
            {agreements.current.summary && <p>{agreements.current.summary}</p>}
            <p className="mt-2">
              Real responses continue under the versions you accepted. Review the new versions and
              accept or reject them.
            </p>
            {canManage && (
              <Button size="sm" className="mt-3" onClick={() => setEditing('agreements')}>
                Review the agreements
              </Button>
            )}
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
        <SettingsSection
          id="privacy-agreements"
          title="Agreements"
          description="Nithly’s Terms of Service and data processing agreement, accepted on behalf of the business."
        >
          <SettingsRow
            label="Terms and processing agreement"
            action={
              canManage &&
              agreements.current &&
              !agreements.updatePending && (
                <Button size="sm" variant="secondary" onClick={() => setEditing('agreements')}>
                  {agreements.accepted ? 'Review' : 'Review and accept'}
                </Button>
              )
            }
          >
            {agreements.accepted ? (
              <>
                Accepted {formatDateTime(agreements.accepted.at)}
                <p className="text-muted-foreground">
                  Terms {agreements.accepted.termsVersion} · Processing agreement{' '}
                  {agreements.accepted.dpaVersion}
                  {agreements.accepted.by &&
                    ` · by ${agreements.accepted.by.name ?? agreements.accepted.by.email}`}
                </p>
              </>
            ) : (
              <>
                <NotSet />
                <p className="text-muted-foreground">
                  {agreements.current
                    ? 'Needed before real responses.'
                    : 'Nithly hasn’t published them yet.'}
                </p>
              </>
            )}
            {agreements.latest?.decision === 'rejected' && (
              <p className="text-muted-foreground">
                You rejected version {agreements.latest.termsVersion} on{' '}
                {formatDateTime(agreements.latest.at)}.
              </p>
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
      {editing === 'agreements' && agreements.current && (
        <AgreementsDialog
          privacy={privacy}
          current={agreements.current}
          businessName={details?.controllerName ?? organization.name}
          onOpenChange={() => setEditing(null)}
        />
      )}
      {editing === 'retention' && (
        <RetentionDialog privacy={privacy} open onOpenChange={() => setEditing(null)} />
      )}
    </>
  );
};
