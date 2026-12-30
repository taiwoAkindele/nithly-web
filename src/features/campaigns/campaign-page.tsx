// One campaign: its state, and the tabs for its results, assets, links, people, money and settings.
import { useState } from 'react';
import { Ellipsis } from 'lucide-react';
import { Link, useFetcher, useLoaderData, useLocation } from 'react-router';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { StatusBadge } from '@/components/status-badge';
import { personName } from '@/features/contacts/contact-words';
import { useFeedback } from '@/hooks/use-feedback';
import { PageHeader } from '@/layouts/page-header';
import { can } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import type { Lifecycle } from './api';
import { CampaignAssetsTab } from './campaign-assets';
import { CampaignBudget } from './campaign-budget';
import { CampaignContacts } from './campaign-contacts';
import { CampaignStateDialog } from './campaign-dialogs';
import { CampaignOverview } from './campaign-overview';
import {
  campaignRequest,
  needsDates,
  tabsFor,
  type CampaignsResult,
  type loadCampaign,
} from './campaign-route';
import { CampaignSettings } from './campaign-settings';
import { datesText, stateBadge } from './campaign-words';
import { LinksTable } from './links-table';
import { ResultsError, ResultsFilter } from './results-filter';
import { useListAddress } from './use-list-address';

export const CampaignPage = () => {
  const { organization, campaign, options, view, content } = useLoaderData<typeof loadCampaign>();
  const { pathname, search } = useLocation();
  const changing = useFetcher<CampaignsResult>();
  const address = useListAddress();
  const [confirming, setConfirming] = useState<'end' | 'archive' | null>(null);
  useFeedback(changing);
  const orgId = organization.id;
  const { state } = campaign;
  const archived = state === 'archived';
  const canManage = can(organization, 'campaigns.manage');
  const editable = canManage && !archived;
  const busy = changing.state !== 'idle';
  const send = (action: Lifecycle) =>
    void changing.submit(...campaignRequest(orgId, { intent: action, campaignId: campaign.id }));

  /** Another tab, keeping the period and model chosen here. */
  const tabSearch = (tab: string, extra: Record<string, string> = {}) => {
    const params = new URLSearchParams(tab === 'overview' ? {} : { tab });
    const current = new URLSearchParams(search);
    for (const key of ['period', 'from', 'to', 'model']) {
      const value = current.get(key);
      if (value) params.set(key, value);
    }
    for (const [key, value] of Object.entries(extra)) params.set(key, value);
    const text = params.toString();
    return text && `?${text}`;
  };
  const startable = state === 'draft' || state === 'ended';

  return (
    <div className="min-w-0">
      <p className="mb-3 text-sm">
        <Link to={`/organizations/${orgId}/campaigns`} className="text-muted-foreground">
          ← All campaigns
        </Link>
      </p>
      <PageHeader
        title={campaign.name}
        badge={<StatusBadge status={stateBadge[state]} />}
        description={[
          datesText(campaign.startsOn, campaign.endsOn),
          campaign.owner ? `Owner: ${personName(campaign.owner)}` : 'No owner',
        ].join(' · ')}
        action={
          editable && (
            <div className="flex flex-wrap items-center gap-2">
              {startable && (
                <Button size="sm" disabled={busy} onClick={() => send('start')}>
                  {state === 'draft' ? 'Start campaign' : 'Start again'}
                </Button>
              )}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="size-9 px-0"
                    aria-label={`More actions for ${campaign.name}`}
                    disabled={busy}
                  >
                    <Ellipsis aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {!startable && (
                    <DropdownMenuItem onSelect={() => setConfirming('end')}>
                      End campaign
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onSelect={() => setConfirming('archive')}>
                    Archive campaign
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )
        }
      />
      {archived && (
        <Alert variant="warning" title="This campaign is archived" className="mb-6">
          <p>Its results still count, but it can’t be changed.</p>
          {canManage && (
            <Button size="sm" className="mt-3" disabled={busy} onClick={() => send('restore')}>
              {busy ? 'Restoring…' : 'Restore campaign'}
            </Button>
          )}
        </Alert>
      )}
      <nav
        aria-label="Campaign sections"
        className="mb-6 flex gap-5 overflow-x-auto border-b border-divider"
      >
        {tabsFor(organization).map(({ key, label }) => (
          <Link
            key={key}
            to={{ pathname, search: tabSearch(key) }}
            aria-current={key === content.tab ? 'page' : false}
            preventScrollReset
            className={cn(
              'relative -mb-px shrink-0 border-b-2 border-transparent px-1 py-2.5 text-sm font-medium whitespace-nowrap text-muted-foreground hover:text-foreground',
              key === content.tab && 'border-link text-foreground',
            )}
          >
            {label}
          </Link>
        ))}
      </nav>
      {(content.tab === 'overview' || content.tab === 'assets') && (
        <div className="space-y-8">
          <ResultsFilter view={view} update={address.update} />
          <div
            aria-busy={address.busy}
            className={cn('motion-safe:transition-opacity', address.busy && 'opacity-60')}
          >
            {content.error && <ResultsError message={content.error} onRetry={address.retry} />}
            {content.tab === 'overview' && content.result && !needsDates(view) && (
              <CampaignOverview
                campaign={campaign}
                performance={content.result}
                forms={options.forms}
                view={view}
                linksPath={`${pathname}?tab=links`}
                settingsPath={`${pathname}?tab=settings`}
                formPath={
                  can(organization, 'forms.read')
                    ? (formId) => `/organizations/${orgId}/forms/${formId}`
                    : null
                }
                contactsPath={
                  can(organization, 'contacts.read')
                    ? (contact) => `${pathname}${tabSearch('contacts', { contact })}`
                    : null
                }
              />
            )}
            {content.tab === 'assets' && content.result && !needsDates(view) && (
              <CampaignAssetsTab
                orgId={orgId}
                campaignId={campaign.id}
                assets={content.result}
                options={options}
                canManage={editable}
                canReadForms={can(organization, 'forms.read')}
              />
            )}
          </div>
        </div>
      )}
      {content.tab === 'links' && (
        <LinksTable
          orgId={orgId}
          query={content.query}
          result={content.result}
          error={content.error}
          options={options}
          campaign={campaign}
          canManage={editable}
        />
      )}
      {content.tab === 'contacts' && (
        <CampaignContacts
          orgId={orgId}
          campaignId={campaign.id}
          view={view}
          content={content}
          address={address}
        />
      )}
      {content.tab === 'budget' && (
        <CampaignBudget
          orgId={orgId}
          campaign={campaign}
          workspaceCurrency={options.currency}
          content={content}
          canManage={can(organization, 'campaigns.budget.manage') && !archived}
          address={address}
        />
      )}
      {content.tab === 'settings' && (
        <CampaignSettings
          orgId={orgId}
          campaign={campaign}
          options={options}
          canManage={editable}
        />
      )}
      {confirming && (
        <CampaignStateDialog
          orgId={orgId}
          campaign={campaign}
          action={confirming}
          onClose={() => setConfirming(null)}
        />
      )}
    </div>
  );
};
