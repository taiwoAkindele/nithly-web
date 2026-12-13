const MiB = 1024 * 1024;

export const billingIntervals = {
  monthly: { label: 'Monthly', months: 1 },
  annual: { label: 'Annual', months: 12 },
} as const;

export type BillingInterval = keyof typeof billingIntervals;

export const demoPlans = {
  version: 1,
  currency: 'USD',
  approachingStorage: 0.8,
  free: { label: 'Free demo', storageBytes: 50 * MiB },
  expanded: {
    label: 'Expanded storage demo',
    storageBytes: 200 * MiB,
    price: { monthly: 500, annual: 5_000 },
  },
} as const;

export type PlanId = 'free' | 'expanded';

export const annualSavings = () =>
  (demoPlans.expanded.price.monthly * billingIntervals.annual.months) /
    billingIntervals.monthly.months -
  demoPlans.expanded.price.annual;

export const endOfPeriod = (start: number, interval: BillingInterval) => {
  const date = new Date(start);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + billingIntervals[interval].months + 1, 0);
  date.setUTCDate(Math.min(day, date.getUTCDate()));
  return date.getTime();
};
