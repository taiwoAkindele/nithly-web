// How contacts' states, sources and people read, the same on every contacts screen.
import {
  contactPropertyList,
  type ContactProperty,
  type ContactRow,
  type ContactSource,
  type ContactStatus,
  type ContactViewInput,
} from '@/api/contracts/contracts';
import { channelText } from '@/lib/channels';

export const statusLabels: Record<ContactStatus, string> = {
  new: 'New',
  contacted: 'Contacted',
  qualified: 'Qualified',
  customer: 'Customer',
  not_a_fit: 'Not a fit',
};
export const originLabels: Record<ContactRow['origin'], string> = {
  form: 'Form',
  manual: 'Added by the team',
  import: 'Import',
};
export const marketingLabels: Record<ContactRow['marketing'], string> = {
  subscribed: 'Subscribed',
  unsubscribed: 'Unsubscribed',
  not_set: 'Not asked',
};

export const propertyLabel = (key: ContactProperty) =>
  contactPropertyList.find((item) => item.key === key)?.label ?? key;

/** The most telling name a source has: what its link said, the site it came from, or its kind. */
export const sourceName = (source: ContactSource | null) =>
  source ? (source.source ?? source.referrerHost ?? channelText[source.channel]) : null;

export const personName = (person: { name: string | null; email: string } | null) =>
  person ? (person.name ?? person.email) : 'A former member';

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString()} ${count === 1 ? one : many}`;

/** Whole days until a deleted contact goes for good. */
export const daysLeft = (purgeAt: string, now = Date.now()) =>
  Math.max(0, Math.ceil((Date.parse(purgeAt) - now) / 86_400_000));

/** A contact’s own page. */
export const contactPath = (orgId: string, contactId: string) =>
  `/organizations/${orgId}/contacts/${contactId}`;

export const columnLabels: Record<ContactViewInput['columns'][number], string> = {
  email: 'Email',
  phone: 'Phone number',
  company: 'Company',
  jobTitle: 'Job title',
  status: 'Status',
  owner: 'Owner',
  tags: 'Tags',
  originalSource: 'Original source',
  latestSource: 'Latest source',
  marketing: 'Marketing',
  submissionCount: 'Responses',
  createdAt: 'Added',
  lastActivityAt: 'Last activity',
};
