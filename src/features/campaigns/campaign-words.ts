// How campaigns' states, aims, goals and channels read, the same on every campaign screen.
import {
  campaignChannelList,
  type CampaignChannel,
  type CampaignGoal,
  type CampaignObjective,
  type CampaignState,
  type LinkTags,
} from '@/api/contracts/contracts';
import type { Status } from '@/components/status-badge';
import { periodText } from '@/features/reports/report-period';

export const campaignPath = (orgId: string, campaignId: string) =>
  `/organizations/${orgId}/campaigns/${campaignId}`;

/** Each state's badge. An active campaign is under way, unlike an active website. */
export const stateBadge: Record<CampaignState, Status> = {
  draft: 'draft',
  scheduled: 'scheduled',
  active: 'running',
  ended: 'ended',
  archived: 'archived',
};

export const objectiveLabels: Record<CampaignObjective, string> = {
  awareness: 'Awareness',
  leads: 'Leads',
  sales: 'Sales',
  event: 'Event',
  retention: 'Keeping customers',
  other: 'Other',
};
export const metricLabels: Record<CampaignGoal['metric'], string> = {
  visits: 'Visits',
  conversions: 'Conversions',
  new_contacts: 'New contacts',
};
export const goalName = ({ label, metric }: Pick<CampaignGoal, 'label' | 'metric'>) =>
  label || metricLabels[metric];

export const channelOf = (key: CampaignChannel) =>
  campaignChannelList.find((channel) => channel.key === key);
export const channelLabel = (key: CampaignChannel) => channelOf(key)?.label ?? key;
export const channelChoices = campaignChannelList.map(({ key, label }) => ({ value: key, label }));
/** "Instagram", or "Instagram, paid". */
export const linkChannel = ({ channel, paid }: { channel: CampaignChannel; paid: boolean }) =>
  paid ? `${channelLabel(channel)}, paid` : channelLabel(channel);

/** A campaign's dates, or what stands in for them. */
export const datesText = (startsOn: string | null, endsOn: string | null) => {
  if (startsOn && endsOn) return periodText(startsOn, endsOn);
  if (startsOn) return `From ${periodText(startsOn, startsOn)}`;
  return endsOn ? `Until ${periodText(endsOn, endsOn)}` : 'No dates';
};

export const tagsText = ({ source, medium, campaign, content, term }: LinkTags) =>
  [source, medium, campaign, content, term].filter(Boolean).join(' · ');
