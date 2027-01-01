// One website: its details, readiness, renaming, and archiving or restoring it.
import { useState } from 'react';
import {
  useFetcher,
  useLoaderData,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
} from 'react-router';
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
import { PageHeader } from '@/layouts/page-header';
import { formFailure, requireAuthentication } from '@/api/transport';
import { websitesApi } from './api';
import { workspacesApi } from '@/features/workspaces/api';
import {
  id,
  releaseDomain,
  renameWebsite,
  setWebsiteDomain,
  changeHiddenPaths,
  websiteAnalyticsSettings,
} from '@/api/contracts/contracts';
import { can } from '@/lib/permissions';
import { ReadinessList } from './readiness-list';
import { SettingsRow, SettingsSection } from '@/app/settings-layout';
import { StatusBadge } from '@/components/status-badge';
import {
  archiveDescription,
  EditDialog,
  failure,
  formatDate,
  routeIds,
  useFeedback,
  type FormResult,
  type Permissions,
} from './website-shared';
import { DomainPanel } from './domain-panel';
import { ApiKeysSection } from './api-keys-section';
import { AnalyticsSection, offersAnalytics } from './analytics-section';

/* ------------------------------------------------------------------ detail */

export const loadWebsite = async ({ params, request }: LoaderFunctionArgs) => {
  const { orgId, websiteId } = routeIds(params);
  if (!websiteId) throw new Response(null, { status: 404 });
  const { signal } = request;
  const [organization, website] = await requireAuthentication(
    Promise.all([
      workspacesApi.organization(orgId, signal),
      websitesApi.website(orgId, websiteId, signal),
    ]),
  );
  const keys = can(organization, 'integrations.manage')
    ? await requireAuthentication(websitesApi.listApiKeys(orgId, websiteId, signal)).then(
        (list) => ({ list }),
        (error: unknown) => ({ error: formFailure(error) }),
      )
    : null;
  // Optional: the page still opens if the website's analytics can't be read.
  const analytics = await requireAuthentication(
    websitesApi.analytics(orgId, websiteId, signal),
  ).catch((error: unknown) => {
    if (signal.aborted) throw error;
    return null;
  });
  return { organization, website, keys, analytics };
};

const revisionOf = (fields: FormData) => Number(fields.get('revision'));

export const manageWebsite = async ({
  params,
  request,
}: ActionFunctionArgs): Promise<FormResult> => {
  const { orgId, websiteId } = routeIds(params);
  if (!websiteId) throw new Response(null, { status: 404 });
  const fields = await request.formData();
  const intent = fields.get('intent');
  const { signal } = request;
  try {
    switch (intent) {
      case 'rename': {
        const input = renameWebsite.safeParse({
          revision: revisionOf(fields),
          name: fields.get('name'),
        });
        if (!input.success) {
          return { fields: { name: 'Enter a website name between 2 and 80 characters.' } };
        }
        await requireAuthentication(
          websitesApi.renameWebsite(orgId, websiteId, input.data, signal),
        );
        return { notice: 'Website renamed.' };
      }
      case 'domain': {
        const input = setWebsiteDomain.safeParse({
          revision: revisionOf(fields),
          domain: fields.get('domain'),
        });
        if (!input.success) {
          return { fields: { domain: 'Enter your website’s domain, such as shop.example.com.' } };
        }
        await requireAuthentication(
          websitesApi.setWebsiteDomain(orgId, websiteId, input.data, signal),
        );
        return { notice: 'Domain saved. Add its DNS record to verify it.' };
      }
      case 'code':
        await requireAuthentication(websitesApi.issueVerificationCode(orgId, websiteId, signal));
        return { notice: 'New code ready. Update your DNS record with it.' };
      case 'check': {
        const { result } = await requireAuthentication(
          websitesApi.checkVerification(orgId, websiteId, signal),
        );
        return { check: result };
      }
      case 'archive':
        await requireAuthentication(websitesApi.archiveWebsite(orgId, websiteId, signal));
        return { notice: 'Website archived.' };
      case 'analytics': {
        const input = websiteAnalyticsSettings.safeParse({
          enabled: fields.get('enabled') === 'true',
          // Retired. The server still asks for it, and does nothing with it.
          arrivalContext: false,
        });
        if (!input.success) {
          return { error: { message: 'That change is unavailable.', requestId: undefined } };
        }
        await requireAuthentication(
          websitesApi.saveAnalytics(orgId, websiteId, input.data, signal),
        );
        return { notice: 'Analytics settings saved.' };
      }
      case 'hidden-path': {
        const input = changeHiddenPaths.safeParse({
          action: fields.get('action'),
          path: fields.get('path'),
        });
        if (!input.success) {
          return { fields: { path: 'Enter the beginning of a page’s address, such as /staff.' } };
        }
        const hidden = await requireAuthentication(
          websitesApi.changeHiddenPaths(orgId, websiteId, input.data, signal),
        );
        if (input.data.action === 'check') return { hidden };
        return {
          notice:
            input.data.action === 'add'
              ? `What comes after ${hidden.path} is hidden from now on.`
              : `What comes after ${hidden.path} is no longer hidden.`,
        };
      }
      case 'revoke-api-key': {
        const keyId = id.safeParse(fields.get('keyId'));
        if (!keyId.success) {
          return { error: { message: 'That API key could not be found.', requestId: undefined } };
        }
        await requireAuthentication(websitesApi.revokeApiKey(orgId, websiteId, keyId.data, signal));
        return { notice: 'API key revoked.' };
      }
      case 'restore':
        await requireAuthentication(websitesApi.restoreWebsite(orgId, websiteId, signal));
        return { notice: 'Website restored.' };
      case 'release': {
        const domainId = id.safeParse(fields.get('domainId'));
        const input = releaseDomain.safeParse({ confirmHostname: fields.get('confirmHostname') });
        if (!domainId.success || !input.success) {
          return { fields: { confirmHostname: 'Type the domain exactly as shown to confirm.' } };
        }
        await requireAuthentication(
          websitesApi.releaseDomain(orgId, websiteId, domainId.data, input.data, signal),
        );
        return { notice: 'Domain released.' };
      }
      default:
        return { error: { message: 'That action is unavailable.', requestId: undefined } };
    }
  } catch (error) {
    return failure(error);
  }
};

/** What the Readiness list says the next step is while the domain isn't verified. */
const domainGuidance = ({
  hasDomain,
  active,
  permissions,
}: {
  hasDomain: boolean;
  active: boolean;
  permissions: { verify: boolean };
}) => {
  if (!active) {
    return hasDomain
      ? 'Restore this website to check it.'
      : 'Restore this website to set a domain.';
  }
  if (!hasDomain) return 'Set a domain to verify it.';
  if (permissions.verify) return 'Add the DNS record below, then check it.';
  return 'Someone who can verify domains adds its DNS record.';
};

const blockerText = {
  archived: 'The website is archived.',
  no_domain: 'No domain is set.',
  domain_unverified: 'The domain isn’t verified yet.',
} as const;

export const WebsitePage = () => {
  const { organization, website, keys, analytics } = useLoaderData<typeof loadWebsite>();
  const lifecycle = useFetcher<typeof manageWebsite>();
  const [renaming, setRenaming] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const permissions: Permissions = {
    update: can(organization, 'websites.update'),
    verify: can(organization, 'websites.verify'),
    lifecycle: can(organization, 'websites.lifecycle'),
  };
  const active = website.status === 'active';
  const lifecycleBusy = lifecycle.state !== 'idle';
  useFeedback(lifecycle, { onDone: () => setArchiving(false) });
  const [domain] = website.domains;
  const { readiness } = website;

  return (
    <div className="min-w-0">
      <PageHeader
        title={website.name}
        badge={!active && <StatusBadge status="archived" />}
        description={domain?.hostname ?? 'No domain set'}
        action={
          permissions.lifecycle &&
          active && (
            <Button size="sm" variant="secondary" onClick={() => setArchiving(true)}>
              Archive
            </Button>
          )
        }
      />
      <div className="space-y-10">
        {!active && (
          <Alert variant="warning" title="This website is archived">
            <p>
              Its forms take no responses and changes are paused.
              {domain?.status === 'verified' && ' Its domain stays verified for this workspace.'}
            </p>
            {permissions.lifecycle && (
              <lifecycle.Form method="post" className="mt-3">
                <input type="hidden" name="intent" value="restore" />
                <Button type="submit" size="sm" disabled={lifecycleBusy}>
                  {lifecycleBusy ? 'Restoring…' : 'Restore website'}
                </Button>
              </lifecycle.Form>
            )}
          </Alert>
        )}
        <section aria-labelledby="website-readiness" className="space-y-3">
          <h2 id="website-readiness" className="text-lg font-semibold">
            Readiness
          </h2>
          <ReadinessList
            label="Website readiness"
            items={[
              {
                label: 'Domain verified',
                ready: readiness.domainVerified,
                state: readiness.domainVerified ? 'Verified' : 'Not yet',
                ...(!readiness.domainVerified && {
                  detail: domainGuidance({ hasDomain: Boolean(domain), active, permissions }),
                }),
              },
              {
                label: 'Ready to take responses',
                ready: readiness.productionEligible,
                state: readiness.productionEligible ? 'Ready' : 'Not ready',
                ...(!readiness.productionEligible && {
                  detail: readiness.blockers.map((blocker) => blockerText[blocker]).join(' '),
                }),
              },
            ]}
          />
        </section>
        <DomainPanel website={website} permissions={permissions} />
        <SettingsSection id="website-details" title="Details">
          <SettingsRow
            label="Name"
            action={
              permissions.update &&
              active && (
                <Button size="sm" variant="secondary" onClick={() => setRenaming(true)}>
                  Rename
                </Button>
              )
            }
          >
            <span className="wrap-anywhere font-medium">{website.name}</span>
          </SettingsRow>
          <SettingsRow label="Added">
            {formatDate(website.createdAt)}
            {website.createdBy && (
              <span className="text-muted-foreground">
                {' '}
                by {website.createdBy.name ?? website.createdBy.email}
              </span>
            )}
          </SettingsRow>
          <SettingsRow label="Status">
            <StatusBadge status={active ? 'active' : 'archived'} />
            {website.archivedAt && (
              <span className="text-muted-foreground"> since {formatDate(website.archivedAt)}</span>
            )}
          </SettingsRow>
        </SettingsSection>
        {keys && (
          <ApiKeysSection
            key={`${organization.id}:${website.id}:${website.status}`}
            orgId={organization.id}
            websiteId={website.id}
            active={active}
            result={keys}
          />
        )}
        {analytics && offersAnalytics(analytics) && (
          <AnalyticsSection
            analytics={analytics}
            canChange={can(organization, 'websites.update') && active}
          />
        )}
      </div>
      <EditDialog
        open={renaming}
        onOpenChange={setRenaming}
        title="Rename website"
        description="The new name appears for everyone in this workspace."
        intent="rename"
        website={website}
        field="name"
      />
      <AlertDialog open={archiving} onOpenChange={setArchiving}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="wrap-anywhere">Archive {website.name}?</AlertDialogTitle>
            <AlertDialogDescription>{archiveDescription}</AlertDialogDescription>
          </AlertDialogHeader>
          <lifecycle.Form method="post">
            <input type="hidden" name="intent" value="archive" />
            <AlertDialogFooter>
              <AlertDialogCancel>Go back</AlertDialogCancel>
              <Button type="submit" variant="destructive" disabled={lifecycleBusy}>
                {lifecycleBusy ? 'Archiving…' : 'Archive website'}
              </Button>
            </AlertDialogFooter>
          </lifecycle.Form>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};
