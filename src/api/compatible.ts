import { z } from 'zod';
import {
  attributionReport,
  campaignAsset,
  campaignGoalProgress,
  campaignPage,
  campaignPerformance,
  contactActivityPage,
  formDetail,
  invitationDirectoryRow,
  invitationPage,
  memberAccess,
  memberDirectoryRow,
  memberPage,
  organization,
  permissions,
  personalData,
  personalDataDeleted,
  privacySettings,
  reportingSettings,
  role,
  trackingLinkPage,
  trafficReport,
  websiteAnalytics,
  type Permission,
} from './contracts/contracts';

/**
 * The dashboard and the server are deployed on their own, in either order, and open pages outlive
 * both. These read what a server a release behind or ahead answers: a field it doesn't send yet is
 * optional, and a permission or role this dashboard doesn't know grants nothing. The contract
 * itself (`contracts/`) stays exactly the server's.
 */
const known = new Set<string>(permissions);
const tolerantRole = role.or(z.string().transform(() => 'member' as const));
const tolerantPermissions = z
  .array(z.string())
  .transform((names) => names.filter((name): name is Permission => known.has(name)));

const workspace = organization.extend({ role: tolerantRole, permissions: tolerantPermissions });
const { contactAccess, campaignAccess, automationAccess } = memberDirectoryRow.shape;
const ownAccess = {
  contactAccess: contactAccess.optional(),
  campaignAccess: campaignAccess.optional(),
  automationAccess: automationAccess.optional(),
};
const campaignRow = trafficReport.shape.campaigns.element;
const campaigns = z.array(campaignRow.extend({ record: campaignRow.shape.record.optional() }));
const activity = contactActivityPage.shape.items.element;
/** From before conversion rates followed spam reviews, results came without what they cover. */
const measured = <Conversion extends z.ZodType, Cover extends z.ZodType>({
  conversion,
  availability,
}: {
  conversion: Conversion;
  availability: Cover;
}) => ({ conversion: conversion.optional(), availability: availability.optional() });
const websiteEnvironment = websiteAnalytics.shape.environments.element;
const listedCampaign = campaignPage.shape.items.element;
const listedLink = trackingLinkPage.shape.items.element;

export const readable = {
  organization: workspace,
  organizations: z.array(workspace),
  memberPage: memberPage.extend({
    items: z.array(memberDirectoryRow.extend({ role: tolerantRole, ...ownAccess })),
  }),
  invitationPage: invitationPage.extend({
    items: z.array(
      invitationDirectoryRow.extend({
        role: tolerantRole,
        ...ownAccess,
      }),
    ),
  }),
  formDetail: formDetail.extend({ contactMapping: formDetail.shape.contactMapping.optional() }),
  reportingSettings: reportingSettings.extend({
    currency: reportingSettings.shape.currency.optional(),
  }),
  trafficReport: trafficReport.extend({
    campaigns,
    ...measured(trafficReport.shape),
    sharedVisitsFrom: trafficReport.shape.sharedVisitsFrom.optional(),
    gaps: trafficReport.shape.gaps.optional(),
    possibleGaps: trafficReport.shape.possibleGaps.optional(),
  }),
  campaignPage: campaignPage.extend({
    items: z.array(listedCampaign.extend(measured(listedCampaign.shape))),
  }),
  trackingLinkPage: trackingLinkPage.extend({
    items: z.array(listedLink.extend(measured(listedLink.shape))),
  }),
  campaignAssets: z.array(
    campaignAsset.extend({ availability: campaignAsset.shape.availability.optional() }),
  ),
  campaignPerformance: campaignPerformance.extend({
    availability: campaignPerformance.shape.availability.optional(),
    previous: campaignPerformance.shape.previous.optional(),
    gaps: campaignPerformance.shape.gaps.optional(),
    possibleGaps: campaignPerformance.shape.possibleGaps.optional(),
    sharedVisitsFrom: campaignPerformance.shape.sharedVisitsFrom.optional(),
    series: z.array(
      campaignPerformance.shape.series.element.extend({
        counted: campaignPerformance.shape.series.element.shape.counted.optional(),
      }),
    ),
    goals: z.array(
      campaignGoalProgress.extend({
        availability: campaignGoalProgress.shape.availability.optional(),
      }),
    ),
  }),
  attributionReport: attributionReport.extend({
    campaigns,
    gaps: attributionReport.shape.gaps.optional(),
  }),
  websiteAnalytics: websiteAnalytics.extend({
    hiddenPaths: websiteAnalytics.shape.hiddenPaths.optional(),
    environments: z.array(
      websiteEnvironment.extend({
        usage: websiteEnvironment.shape.usage.extend({
          resetsAt: websiteEnvironment.shape.usage.shape.resetsAt.optional(),
        }),
        missedDays: websiteEnvironment.shape.missedDays.optional(),
        doubtedDays: websiteEnvironment.shape.doubtedDays.optional(),
      }),
    ),
  }),
  contactActivityPage: contactActivityPage.extend({
    items: z.array(activity.extend({ campaign: activity.shape.campaign.optional() })),
  }),
  memberAccess: memberAccess.extend(ownAccess),
  privacySettings: privacySettings.extend({
    contactRetentionDays: privacySettings.shape.contactRetentionDays.optional(),
  }),
  personalData: personalData.extend({
    contact: personalData.shape.contact.optional(),
    unsubscribed: personalData.shape.unsubscribed.optional(),
  }),
  personalDataDeleted: personalDataDeleted.extend({
    contacts: personalDataDeleted.shape.contacts.optional(),
  }),
};

export type Workspace = z.infer<typeof workspace>;
export type MemberRow = z.infer<typeof readable.memberPage>['items'][number];
export type InvitationRow = z.infer<typeof readable.invitationPage>['items'][number];
export type FormDetail = z.infer<typeof readable.formDetail>;
export type PrivacySettingsView = z.infer<typeof readable.privacySettings>;
export type TrafficReport = z.infer<typeof readable.trafficReport>;
export type CampaignRow = z.infer<typeof readable.campaignPage>['items'][number];
export type TrackingLinkPage = z.infer<typeof readable.trackingLinkPage>;
export type TrackingLinkRow = TrackingLinkPage['items'][number];
export type CampaignAsset = z.infer<typeof readable.campaignAssets>[number];
export type CampaignPerformance = z.infer<typeof readable.campaignPerformance>;
export type WebsiteAnalytics = z.infer<typeof readable.websiteAnalytics>;
export type AttributionReport = z.infer<typeof readable.attributionReport>;
export type ContactActivityPage = z.infer<typeof readable.contactActivityPage>;
export type ContactActivity = ContactActivityPage['items'][number];
export type PersonalData = z.infer<typeof readable.personalData>;

/** Drops the fields a newer server added, wherever the schema says they are unexpected. */
const withoutUnknown = (payload: unknown, issues: readonly z.core.$ZodIssue[]) => {
  const copy: unknown = structuredClone(payload);
  for (const issue of issues) {
    if (issue.code !== 'unrecognized_keys') continue;
    let at: unknown = copy;
    for (const step of issue.path) {
      at = typeof at === 'object' && at !== null ? Reflect.get(at, step) : undefined;
    }
    if (typeof at === 'object' && at !== null) {
      for (const key of issue.keys) Reflect.deleteProperty(at, key);
    }
  }
  return copy;
};

/** Validates an answer, ignoring only fields this dashboard doesn't know. */
export const readAnswer = <Schema extends z.ZodType>(schema: Schema, payload: unknown) => {
  const parsed = schema.safeParse(payload);
  if (parsed.success || !parsed.error.issues.some(({ code }) => code === 'unrecognized_keys')) {
    return parsed;
  }
  return schema.safeParse(withoutUnknown(payload, parsed.error.issues));
};
