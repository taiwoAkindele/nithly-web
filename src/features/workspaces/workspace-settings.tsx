import { useEffect, useRef, useState } from 'react';
import { Check, Minus } from 'lucide-react';
import {
  Link,
  replace,
  useFetcher,
  useLoaderData,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from 'react-router';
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/components/ui/toast';
import { PageHeader } from '@/layouts/page-header';
import { formFailure, requireAuthentication } from '@/api/transport';
import { workspacesApi } from './api';
import {
  id,
  permissions,
  renameOrganization,
  saveReportingSettings,
  type Permission,
} from '@/api/contracts/contracts';
import { RequestError } from '@/app/layout';
import { loadWorkspaceOverview } from './organizations';
import { currencyChoices } from '@/lib/money';
import {
  automationPermissionLabels,
  campaignPermissionLabels,
  can,
  contactPermissionLabels,
  granted,
  roleLabels,
} from '@/lib/permissions';
import { SettingsRow, SettingsSection } from '@/app/settings-layout';

/**
 * /organizations/:orgId/settings opens General. Older Team links carried their view in
 * the query (?tab=invitations, filters), so a query sends the visit to Team instead.
 */
export const openWorkspaceSettings = ({ params, request }: LoaderFunctionArgs) => {
  const organizationId = id.safeParse(params.orgId);
  if (!organizationId.success) throw new Response(null, { status: 404 });
  const { search } = new URL(request.url);
  const base = `/organizations/${organizationId.data}/settings`;
  // Older Team links carried their view here; Team now has its own address.
  return replace(
    search ? `/organizations/${organizationId.data}/team${search}` : `${base}/general`,
  );
};

/**
 * General also reads the reporting time zone. Optional: the page still opens without it, and
 * leaves its row out.
 */
export const loadWorkspaceGeneral = async (args: LoaderFunctionArgs) => {
  const overview = await loadWorkspaceOverview(args);
  const { signal } = args.request;
  const reporting = await requireAuthentication(
    workspacesApi.reportingSettings(overview.organization.id, signal),
  ).catch((error: unknown) => {
    if (signal.aborted) throw error;
    return null;
  });
  return { ...overview, reporting };
};

export const renameWorkspace = async ({ params, request }: ActionFunctionArgs) => {
  const organizationId = id.safeParse(params.orgId);
  if (!organizationId.success) throw new Response(null, { status: 404 });
  const form = await request.formData();
  const intent = form.get('intent');
  if (intent === 'time-zone' || intent === 'currency') {
    const input = saveReportingSettings.safeParse({
      reportingTimeZone: form.get('timeZone'),
      ...(intent === 'currency' && { currency: form.get('currency') }),
    });
    if (!input.success) {
      return {
        fieldError:
          intent === 'currency'
            ? 'Choose a currency from the list.'
            : 'Choose a time zone from the list.',
      };
    }
    try {
      await requireAuthentication(
        workspacesApi.saveReportingSettings(organizationId.data, input.data, request.signal),
      );
      return { saved: true as const };
    } catch (error) {
      return { error: formFailure(error) };
    }
  }
  const input = renameOrganization.safeParse({ name: form.get('name') });
  if (!input.success) {
    return { fieldError: 'Enter a workspace name between 2 and 100 characters.' };
  }
  try {
    await requireAuthentication(
      workspacesApi.renameOrganization(organizationId.data, input.data, request.signal),
    );
    return { saved: true as const };
  } catch (error) {
    return { error: formFailure(error) };
  }
};

const RenameWorkspaceForm = ({ name, onDone }: { name: string; onDone: () => void }) => {
  const rename = useFetcher<typeof renameWorkspace>();
  const notify = useToast();
  const pending = rename.state !== 'idle';
  const result = rename.data;
  const handled = useRef(result);

  useEffect(() => {
    if (rename.state === 'idle' && result && 'saved' in result && handled.current !== result) {
      handled.current = result;
      notify({ title: 'Workspace renamed.', variant: 'success' });
      onDone();
    }
  }, [rename.state, result, notify, onDone]);

  return (
    <rename.Form method="post" className="space-y-4">
      {result && 'error' in result && <RequestError {...result.error} />}
      <Field
        label="Workspace name"
        error={result && 'fieldError' in result ? result.fieldError : undefined}
      >
        {(control) => (
          <Input
            {...control}
            name="name"
            autoComplete="organization"
            defaultValue={name}
            required
            minLength={2}
            maxLength={100}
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
          {pending ? 'Saving…' : 'Save name'}
        </Button>
      </DialogFooter>
    </rename.Form>
  );
};

/** Every time zone this browser knows, with the saved one even if the browser spells it otherwise. */
const timeZoneChoices = (current: string) => {
  const known = Intl.supportedValuesOf('timeZone');
  return known.includes(current) ? known : [current, ...known];
};

/** One reporting setting chosen from a list. */
const ReportingForm = ({
  intent,
  timeZone,
  current,
  choices,
  words,
  onDone,
}: {
  intent: 'time-zone' | 'currency';
  timeZone: string;
  current: string;
  choices: readonly { value: string; label: string }[];
  words: { label: string; hint: string; submit: string; saved: string };
  onDone: () => void;
}) => {
  const save = useFetcher<typeof renameWorkspace>();
  const notify = useToast();
  const [chosen, setChosen] = useState(current);
  const pending = save.state !== 'idle';
  const result = save.data;
  const handled = useRef(result);

  useEffect(() => {
    if (save.state === 'idle' && result && 'saved' in result && handled.current !== result) {
      handled.current = result;
      notify({ title: words.saved, variant: 'success' });
      onDone();
    }
  }, [save.state, result, notify, onDone, words.saved]);

  return (
    <save.Form method="post" className="space-y-4">
      {result && 'error' in result && <RequestError {...result.error} />}
      <input type="hidden" name="intent" value={intent} />
      <input type="hidden" name="timeZone" value={intent === 'time-zone' ? chosen : timeZone} />
      {intent === 'currency' && <input type="hidden" name="currency" value={chosen} />}
      <Field
        label={words.label}
        hint={words.hint}
        error={result && 'fieldError' in result ? result.fieldError : undefined}
      >
        {(control) => (
          <Select value={chosen} onValueChange={setChosen} disabled={pending}>
            <SelectTrigger
              {...control}
              className="h-(--control-min-height) w-full border-input text-base"
            >
              <SelectValue placeholder="Choose one" />
            </SelectTrigger>
            <SelectContent>
              {choices.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="secondary">Cancel</Button>
        </DialogClose>
        <Button type="submit" disabled={pending || !chosen}>
          {pending ? 'Saving…' : words.submit}
        </Button>
      </DialogFooter>
    </save.Form>
  );
};

export const WorkspaceGeneralPage = () => {
  const { organization, seats, reporting } = useLoaderData<typeof loadWorkspaceGeneral>();
  const [renaming, setRenaming] = useState(false);
  const [choosingTimeZone, setChoosingTimeZone] = useState(false);
  const [choosingCurrency, setChoosingCurrency] = useState(false);
  const canRename = can(organization, 'workspace.update');
  const canManageTeam = can(organization, 'members.invite');

  return (
    <>
      <PageHeader title="General" />
      <SettingsSection
        id="workspace-details"
        title="Workspace"
        description={`Details everyone in ${organization.name} can see.`}
      >
        <SettingsRow
          label="Name"
          action={
            canRename && (
              <Button size="sm" variant="secondary" onClick={() => setRenaming(true)}>
                Rename
              </Button>
            )
          }
        >
          <span className="wrap-anywhere font-medium">{organization.name}</span>
        </SettingsRow>
        <SettingsRow label="Your role">
          {roleLabels[organization.role]}
          <p className="text-muted-foreground">
            {canRename && canManageTeam
              ? 'You can rename this workspace and manage its team.'
              : 'Owners rename this workspace and manage its team.'}
          </p>
        </SettingsRow>
        {reporting && (
          <SettingsRow
            label="Reporting time zone"
            action={
              canRename && (
                <Button size="sm" variant="secondary" onClick={() => setChoosingTimeZone(true)}>
                  Change
                </Button>
              )
            }
          >
            <span className="wrap-anywhere font-medium">
              {reporting.reportingTimeZone.replaceAll('_', ' ')}
            </span>
            <p className="text-muted-foreground">
              Reports count days from midnight to midnight here, for everyone in the workspace.
            </p>
          </SettingsRow>
        )}
        {/* A server from before campaigns doesn't keep a currency. */}
        {reporting?.currency !== undefined && (
          <SettingsRow
            label="Currency"
            action={
              canRename && (
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={reporting.currency ? 'Change currency' : 'Choose a currency'}
                  onClick={() => setChoosingCurrency(true)}
                >
                  {reporting.currency ? 'Change' : 'Choose'}
                </Button>
              )
            }
          >
            <span className="font-medium">{reporting.currency ?? 'Not chosen yet'}</span>
            <p className="text-muted-foreground">
              Campaign budgets and spending are recorded in this currency.
            </p>
          </SettingsRow>
        )}
        <SettingsRow
          label="Seats"
          action={
            <Button asChild size="sm" variant="secondary">
              <Link to={`/organizations/${organization.id}/team`}>
                {canManageTeam ? 'Manage team' : 'View team'}
              </Link>
            </Button>
          }
        >
          {seats.available.toLocaleString()} of {seats.limit.toLocaleString()} available
          <p className="text-muted-foreground">
            {seats.occupied.toLocaleString()} occupied, {seats.reserved.toLocaleString()} reserved
            by pending invitations.
          </p>
        </SettingsRow>
      </SettingsSection>
      <Dialog open={renaming} onOpenChange={setRenaming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename workspace</DialogTitle>
            <DialogDescription>
              The new name appears for everyone in this workspace. Links and invitations keep
              working.
            </DialogDescription>
          </DialogHeader>
          <RenameWorkspaceForm name={organization.name} onDone={() => setRenaming(false)} />
        </DialogContent>
      </Dialog>
      {reporting && (
        <Dialog open={choosingTimeZone} onOpenChange={setChoosingTimeZone}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Reporting time zone</DialogTitle>
              <DialogDescription>
                Reports count each day from midnight to midnight in this time zone, for everyone in
                the workspace. Past periods are counted again the same way.
              </DialogDescription>
            </DialogHeader>
            <ReportingForm
              intent="time-zone"
              timeZone={reporting.reportingTimeZone}
              current={reporting.reportingTimeZone}
              choices={timeZoneChoices(reporting.reportingTimeZone).map((zone) => ({
                value: zone,
                label: zone.replaceAll('_', ' '),
              }))}
              words={{
                label: 'Time zone',
                hint: 'Type to jump to a place, such as Lagos.',
                submit: 'Save time zone',
                saved: 'Reporting time zone saved.',
              }}
              onDone={() => setChoosingTimeZone(false)}
            />
          </DialogContent>
        </Dialog>
      )}
      {reporting && (
        <Dialog open={choosingCurrency} onOpenChange={setChoosingCurrency}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Currency</DialogTitle>
              <DialogDescription>
                New campaign budgets and spending use this currency. Campaigns that already have
                amounts keep the currency they were recorded in.
              </DialogDescription>
            </DialogHeader>
            <ReportingForm
              intent="currency"
              timeZone={reporting.reportingTimeZone}
              current={reporting.currency ?? ''}
              choices={currencyChoices(reporting.currency)}
              words={{
                label: 'Currency',
                hint: 'Type a code to jump to it, such as NGN.',
                submit: 'Save currency',
                saved: 'Currency saved.',
              }}
              onDone={() => setChoosingCurrency(false)}
            />
          </DialogContent>
        </Dialog>
      )}
    </>
  );
};

export const loadWorkspaceRoles = async ({ params, request }: LoaderFunctionArgs) => {
  const organizationId = id.safeParse(params.orgId);
  if (!organizationId.success) throw new Response(null, { status: 404 });
  return requireAuthentication(workspacesApi.organization(organizationId.data, request.signal));
};

/** What each permission lets a person do, in the words the Roles page shows. */
const permissionLabels: Record<Permission, string> = {
  'workspace.read': 'View the workspace and its seat usage',
  'workspace.update': 'Rename the workspace and set its reporting time zone and currency',
  'members.read': 'View the team',
  'members.invite': 'Invite people and resend invitations',
  'members.remove': 'Remove members',
  'members.access': 'Change what members can do with contacts, campaigns and automation',
  'members.roles': 'Choose administrators',
  'invitations.read': 'View invitations',
  'invitations.manage': 'Cancel invitations',
  'websites.read': 'View websites and their verification status',
  'websites.create': 'Add websites',
  'websites.update': 'Rename websites and set their domains',
  'websites.verify': 'See DNS records and verify domains',
  'websites.lifecycle': 'Archive and restore websites, and release domains',
  'integrations.manage': 'Create, view and revoke API keys',
  'forms.read': 'View forms and their embed code',
  'forms.manage': 'Create, edit, publish and archive forms',
  'submissions.read': 'View form responses',
  'submissions.manage':
    'Mark responses as spam, correct answers, restrict processing and record consent withdrawals',
  'submissions.export': 'Export form responses',
  'submissions.delete': 'Delete form responses',
  'privacy.read': 'View privacy settings',
  'privacy.manage': 'Change privacy settings',
  'reports.read': 'View conversion reports',
  ...contactPermissionLabels,
  ...campaignPermissionLabels,
  ...automationPermissionLabels,
};

const Allowed = ({ allowed }: { allowed: boolean }) =>
  allowed ? (
    <>
      <Check aria-hidden className="size-4 text-success" />
      <span className="sr-only">Allowed</span>
    </>
  ) : (
    <>
      <Minus aria-hidden className="size-4 text-muted-foreground" />
      <span className="sr-only">Not allowed</span>
    </>
  );

const shownRoles = ['owner', 'administrator', 'member'] as const;

export const WorkspaceRolesPage = () => {
  const organization = useLoaderData<typeof loadWorkspaceRoles>();
  return (
    <>
      <PageHeader
        title="Roles and permissions"
        description={`Each person has one role in ${organization.name}, and access to contacts, campaigns and automation can be set for each person in Team. Your role here is ${roleLabels[organization.role]}.`}
      />
      <div className="rounded-xl border border-divider bg-surface">
        <Table
          aria-label="Roles and permissions"
          containerProps={{ role: 'region', 'aria-label': 'Roles and permissions', tabIndex: 0 }}
        >
          <TableHeader>
            <TableRow>
              <TableHead>Permission</TableHead>
              {shownRoles.map((role) => (
                <TableHead key={role} className="w-24 text-center">
                  {roleLabels[role]}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {permissions.map((permission) => (
              <TableRow key={permission}>
                <TableCell className="whitespace-normal">{permissionLabels[permission]}</TableCell>
                {shownRoles.map((role) => (
                  <TableCell key={role}>
                    <span className="flex justify-center">
                      <Allowed allowed={granted(role, permission)} />
                    </span>
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <p className="mt-4 text-sm text-muted-foreground">
        Owners can’t be removed from a workspace. Only owners choose administrators.
      </p>
    </>
  );
};
