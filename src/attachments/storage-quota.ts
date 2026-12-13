import { demoPlans } from '@/billing/catalogue';

export const storageQuota = (
  current: number,
  previous: number,
  reserved: number,
  limit: number,
) => {
  const used = current + previous;
  const occupied = used + reserved;
  const band =
    used > limit
      ? 'over'
      : occupied >= limit
        ? 'at'
        : occupied >= limit * demoPlans.approachingStorage
          ? 'approaching'
          : 'within';
  return {
    current,
    previous,
    used,
    reserved,
    limit,
    available: Math.max(0, limit - occupied),
    band,
  } as const;
};

export type StorageQuota = ReturnType<typeof storageQuota>;

/** During admission the full file reserves temporary bytes. At commit only retained bytes count. */
export const fitsStorage = (
  used: number,
  otherReservations: number,
  incoming: number,
  limit: number,
  evicted: number,
  committing: boolean,
) => {
  const growth = incoming - evicted;
  // A confirmed, non-growing replacement can proceed even above the allowance. Its
  // temporary bytes are still reserved and bounded by the file and concurrency limits.
  return growth <= 0 || used + otherReservations + (committing ? growth : incoming) <= limit;
};
