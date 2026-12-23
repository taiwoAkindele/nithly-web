import { MailPlus, UserRoundPlus, UsersRound } from 'lucide-react';
import type { z } from 'zod';
import type { seatUsage } from '@/api/contracts/contracts';

/** Seat usage in the words the Team page uses, shared so Home and Team read the same. */
export const SeatSummary = ({
  seats,
  className,
}: {
  seats: z.infer<typeof seatUsage>;
  className?: string;
}) => (
  <section aria-label="Workspace seats" className={className}>
    <dl className="grid grid-cols-3 divide-x divide-divider rounded-md border border-divider bg-surface">
      {[
        { label: 'Occupied', value: seats.occupied, icon: UsersRound },
        { label: 'Reserved', value: seats.reserved, icon: MailPlus },
        { label: 'Available', value: seats.available, icon: UserRoundPlus },
      ].map(({ label, value, icon: Icon }) => (
        <div key={label} className="min-w-0 px-3 py-3.5 sm:px-5">
          <dt className="flex items-center gap-2 text-xs font-medium text-muted-foreground sm:text-sm">
            <Icon aria-hidden className="hidden size-4 sm:block" />
            {label}
          </dt>
          <dd className="mt-1 text-xl font-semibold tabular-nums">{value.toLocaleString()}</dd>
        </div>
      ))}
    </dl>
  </section>
);
