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
  on: { label: 'On', variant: 'success' },
  paused: { label: 'Paused', variant: 'neutral' },
  in_progress: { label: 'In progress', variant: 'outline' },
  done: { label: 'Done', variant: 'success' },
  partly_done: { label: 'Partly done', variant: 'neutral' },
  nothing_done: { label: 'Nothing done', variant: 'neutral' },
  not_done: { label: 'Not done', variant: 'neutral' },
  stopped: { label: 'Stopped', variant: 'neutral' },
  failed: { label: 'Failed', variant: 'danger' },
  unconfirmed: { label: 'Not confirmed', variant: 'neutral' },
  sent: { label: 'Sent', variant: 'outline' },
  delivered: { label: 'Delivered', variant: 'success' },
  delayed: { label: 'Delayed', variant: 'neutral' },
  bounced: { label: 'Bounced', variant: 'danger' },
  reported_spam: { label: 'Reported as spam', variant: 'danger' },
  not_sent: { label: 'Not sent', variant: 'neutral' },
  confirmed: { label: 'Confirmed', variant: 'success' },
  awaiting_answer: { label: 'Waiting for an answer', variant: 'outline' },
  expired: { label: 'Expired', variant: 'neutral' },
  unavailable: { label: 'Can’t be used', variant: 'neutral' },
} as const;

export type Status = keyof typeof statuses;

export const statusLabel = (status: Status) => statuses[status].label;

export const StatusBadge = ({ status }: { status: Status }) => (
  <Badge variant={statuses[status].variant}>{statuses[status].label}</Badge>
);
