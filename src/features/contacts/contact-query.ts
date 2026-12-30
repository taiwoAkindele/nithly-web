// The contacts list's filters and sorting, as its address carries them. Search text isn't part of
// it: it can be someone's name or email, so it stays in memory.
import {
  contactCampaign,
  contactColumn,
  contactFilters,
  contactSearch,
  type ContactFilters,
  type ContactSearch,
  type ContactViewInput,
} from '@/api/contracts/contracts';

export type ContactColumn = ContactViewInput['columns'][number];
export const allColumns = contactColumn.options;
export const defaultColumns: ContactColumn[] = ['email', 'status', 'owner', 'lastActivityAt'];

/** Each filter's name in the address. */
const names = {
  status: 'status',
  owner: 'owner',
  tagIds: 'tags',
  websiteId: 'website',
  formId: 'form',
  origin: 'origin',
  originalChannel: 'original',
  latestChannel: 'latest',
  campaign: 'campaign',
  marketing: 'marketing',
  createdWithinDays: 'created',
  activeWithinDays: 'active',
  inactiveForDays: 'inactive',
} as const satisfies Record<keyof ContactFilters, string>;
const filterKeys = contactFilters.keyof().options;
const lists: readonly string[] = ['status', 'tagIds'] satisfies (keyof ContactFilters)[];
const numbers: readonly string[] = [
  'createdWithinDays',
  'activeWithinDays',
  'inactiveForDays',
] satisfies (keyof ContactFilters)[];

const fromText = (key: string, text: string) => {
  if (lists.includes(key)) return text.split(',');
  return numbers.includes(key) ? Number(text) : text;
};

/** The filters in an address. Anything unexpected is left out rather than refused. */
export const readFilters = (params: URLSearchParams): ContactFilters =>
  contactFilters.parse(
    Object.fromEntries(
      filterKeys.flatMap((key) => {
        const text = params.get(names[key]);
        if (!text) return [];
        const parsed = contactFilters.shape[key].safeParse(fromText(key, text));
        return parsed.success ? [[key, parsed.data]] : [];
      }),
    ),
  );

export const filterParams = (filters: ContactFilters) =>
  new URLSearchParams(
    filterKeys.flatMap((key) => {
      const value = filters[key];
      const text = Array.isArray(value) ? value.join(',') : String(value ?? '');
      return text ? [[names[key], text]] : [];
    }),
  );

export const filterCount = (filters: ContactFilters) => [...filterParams(filters).keys()].length;

/**
 * The people one campaign counts, as its own page links here: which campaign, the period, the
 * model, and new or existing contacts. The address keeps it apart from the filters, because a
 * saved view can't hold it.
 */
export const campaignKeys = ['campaignId', 'model', 'days', 'from', 'to', 'responded'] as const;
const readCampaign = (params: URLSearchParams) => {
  const read = (name: (typeof campaignKeys)[number]) => params.get(name) || undefined;
  const parsed = contactCampaign.safeParse({
    id: read('campaignId'),
    model: read('model'),
    days: read('days'),
    from: read('from'),
    to: read('to'),
    contact: read('responded'),
  });
  return parsed.success ? parsed.data : undefined;
};

const pageSizes = [20, 50, 100] as const;
/** What to ask the server for: the address, with the search text kept in memory. */
export const readContactsQuery = (params: URLSearchParams, q: string): ContactSearch => {
  const { sort, direction, page } = contactSearch.shape;
  const deleted = params.get('deleted') === '1';
  const pageSize = Number(params.get('pageSize'));
  const campaign = deleted ? undefined : readCampaign(params);
  return {
    q: q.slice(0, 100),
    filters: deleted ? {} : readFilters(params),
    ...(campaign && { campaign }),
    deleted,
    sort: sort.catch('lastActivityAt').parse(params.get('sort') ?? undefined),
    direction: direction.catch('desc').parse(params.get('direction') ?? undefined),
    page: page.catch(1).parse(Number(params.get('page') ?? 1)),
    pageSize: pageSizes.find((size) => size === pageSize) ?? 20,
  };
};

/** A saved view's address. */
export const viewParams = ({
  id,
  filters,
  sort,
  direction,
}: Pick<ContactViewInput, 'filters' | 'sort' | 'direction'> & { id: string }) => {
  const params = filterParams(filters);
  if (sort !== 'lastActivityAt') params.set('sort', sort);
  if (direction !== 'desc') params.set('direction', direction);
  params.set('view', id);
  return params;
};
