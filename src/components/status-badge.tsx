import { Badge } from '@/components/ui/badge';

/** One label and tone per state, so the same state reads the same on every page. */
const statuses = {
  verified: { label: 'Verified', variant: 'success' },
  unverified: { label: 'Not verified', variant: 'neutral' },
  no_domain: { label: 'No domain', variant: 'outline' },
  active: { label: 'Active', variant: 'outline' },
  archived: { label: 'Archived', variant: 'neutral' },
  eligible: { label: 'Ready', variant: 'success' },
  not_eligible: { label: 'Not ready', variant: 'neutral' },
  draft: { label: 'Draft', variant: 'outline' },
  live: { label: 'Live', variant: 'success' },
  closed: { label: 'Closed', variant: 'neutral' },
  accepted: { label: 'Accepted', variant: 'success' },
  spam: { label: 'Spam', variant: 'neutral' },
  scheduled: { label: 'Scheduled', variant: 'outline' },
  running: { label: 'Active', variant: 'success' },
  ended: { label: 'Ended', variant: 'neutral' },
  restricted: { label: 'Restricted', variant: 'neutral' },
} as const;

export type Status = keyof typeof statuses;

export const statusLabel = (status: Status) => statuses[status].label;

export const StatusBadge = ({ status }: { status: Status }) => (
  <Badge variant={statuses[status].variant}>{statuses[status].label}</Badge>
);
