// What the campaign tests share: synthetic campaigns and the API's answers.
import type { CampaignPerformance, CampaignRow, TrackingLinkRow } from '@/api/compatible';
import type { Availability, CampaignDetail, CampaignOptions } from '@/api/contracts/contracts';
import { ada, api, at, formId, owner, type Handler, type Workspace } from './contacts';

export const campaignId = 'c12c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
export const nameId = 'c22c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
export const linkId = 'c32c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
export const websiteId = 'c42c5f13-7d6e-4b8a-a1c2-3d4e5f6a7b8c';
export const naira = { code: 'NGN', digits: 2 };
export const results = { visits: 1_240, conversions: 86, newContacts: 40 };

const whole: Availability = { state: 'complete', from: null };
/** What results cover: everything, unless a test says otherwise. */
export const covers = (
  overrides: Partial<Record<'visits' | 'rate' | 'conversions' | 'newContacts', Availability>> = {},
) => ({ visits: whole, rate: whole, conversions: whole, newContacts: whole, ...overrides });

export const withoutMoney: Workspace = {
  ...owner,
  role: 'member',
  permissions: [
    'workspace.read',
    'forms.read',
    'reports.read',
    'campaigns.read',
    'campaigns.manage',
  ],
};
export const campaignRow = (overrides: Partial<CampaignRow> = {}): CampaignRow => ({
  id: campaignId,
  name: 'December sale',
  state: 'active',
  objective: 'sales',
  owner: ada,
  startsOn: '2026-12-01',
  endsOn: '2026-12-31',
  createdAt: at,
  updatedAt: at,
  results,
  conversion: { measured: 1_000, converted: 50 },
  availability: covers(),
  money: { currency: naira, budget: 20_000_000, spent: 5_000_000, remaining: 15_000_000 },
  ...overrides,
});
export const campaign = (overrides: Partial<CampaignDetail> = {}): CampaignDetail => {
  const {
    results: _results,
    conversion: _conversion,
    availability: _availability,
    ...row
  } = campaignRow();
  void [_results, _conversion, _availability];
  return {
    ...row,
    revision: 4,
    description: '',
    audience: '',
    goals: [],
    startedAt: at,
    endedAt: null,
    archivedAt: null,
    createdBy: ada,
    updatedBy: ada,
    names: [{ id: nameId, name: 'december-sale', claimedAt: at, linked: true }],
    ...overrides,
  };
};
export const options = (overrides: Partial<CampaignOptions> = {}): CampaignOptions => ({
  people: [ada],
  forms: [{ id: formId, name: 'Order form', url: 'https://forms.example.com/f/order' }],
  websites: [{ id: websiteId, name: 'Main site', hostnames: ['shop.example.com'] }],
  currency: naira,
  ...overrides,
});
const nothing = { visits: 0, conversions: 0, newContacts: 0 };
export const performance = (overrides: Partial<CampaignPerformance> = {}): CampaignPerformance => ({
  timeZone: 'Africa/Lagos',
  from: '2026-12-01',
  to: '2026-12-02',
  interval: 'day',
  all: true,
  model: 'converting',
  contactsReady: true,
  results: { ...results, existingContacts: 12, contactsUnknown: 0 },
  // 86 responses, but only 50 different visits sent one.
  conversion: { measured: 1_000, converted: 50 },
  series: [
    { start: '2026-12-01', visits: 700, conversions: 50 },
    { start: '2026-12-02', visits: 540, conversions: 36 },
  ],
  channels: [{ source: 'whatsapp', medium: 'social', ...results }],
  otherChannels: nothing,
  links: [],
  otherLinks: nothing,
  forms: [{ id: formId, name: 'Order form', conversions: 86, newContacts: 40 }],
  otherForms: { conversions: 0, newContacts: 0 },
  goals: [],
  availability: covers(),
  previous: null,
  costs: { currency: naira, spent: 5_000_000, perConversion: 58_140, perNewContact: 125_000 },
  ...overrides,
});
export const link = (overrides: Partial<TrackingLinkRow> = {}): TrackingLinkRow => ({
  id: linkId,
  campaign: { id: campaignId, name: 'December sale' },
  name: 'Status post',
  channel: 'whatsapp',
  paid: false,
  tags: {
    source: 'whatsapp',
    medium: 'social',
    campaign: 'december-sale',
    content: null,
    term: null,
  },
  destination: {
    type: 'form',
    url: 'https://forms.example.com/f/order',
    form: { id: formId, name: 'Order form' },
  },
  url: 'https://forms.example.com/f/order?utm_source=whatsapp&utm_medium=social&utm_campaign=december-sale',
  createdAt: at,
  archivedAt: null,
  results: { visits: 0, conversions: 12, newContacts: 9 },
  conversion: { measured: 0, converted: 0 },
  availability: covers(),
  ...overrides,
});
export const pageOf = (items: unknown[]) =>
  Response.json({ items, total: items.length, page: 1, pageSize: 20 });

/** The signed-in shell with one campaign; `handle` answers first. */
export const campaignsServer = (handle: Handler = () => undefined, workspace = owner) =>
  api((path, init, url) => {
    const answer = handle(path, init, url);
    if (answer) return answer;
    switch (path) {
      case '~/campaigns':
        return pageOf([campaignRow()]);
      case '~/campaigns/options':
        return Response.json(options());
      case `~/campaigns/${campaignId}`:
        return Response.json(campaign());
      case `~/campaigns/${campaignId}/performance`:
        return Response.json(performance());
      case `~/campaigns/${campaignId}/assets`:
        return Response.json([]);
      case `~/campaigns/${campaignId}/expenses`:
        return Response.json({
          items: [],
          total: 0,
          page: 1,
          pageSize: 20,
          money: campaignRow().money,
        });
      case '~/campaign-links':
        return pageOf([link()]);
      default:
        return undefined;
    }
  }, workspace);
