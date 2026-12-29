import type { AnalyticsChannel } from '@/api/contracts/contracts';

/** How the kinds of source read, the same in Reports and on contacts. */
export const channelText: Record<AnalyticsChannel, string> = {
  paid: 'Paid',
  email: 'Email',
  campaign: 'Campaign',
  search: 'Search',
  social: 'Social',
  referral: 'Referral',
  direct: 'Direct',
  unknown: 'Unknown',
};
