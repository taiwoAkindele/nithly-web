import type { ReactNode } from 'react';
import { CircleCheck, CircleDashed } from 'lucide-react';

export type ReadinessItem = {
  label: string;
  ready: boolean;
  /** A few words for the state, such as "Verified" or "Not yet". */
  state: string;
  detail?: ReactNode;
};

/** A checklist of conditions, each with its state in words as well as an icon. */
export const ReadinessList = ({ label, items }: { label: string; items: ReadinessItem[] }) => (
  <ul
    aria-label={label}
    className="divide-y divide-divider rounded-md border border-divider bg-surface"
  >
    {items.map(({ label: name, ready, state, detail }) => (
      <li key={name} className="flex gap-3 px-4 py-3.5">
        {ready ? (
          <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-success" />
        ) : (
          <CircleDashed aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
        )}
        <div className="min-w-0 flex-1 text-sm">
          <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <span className="font-medium">{name}</span>
            <span className={ready ? 'font-medium text-success' : 'text-muted-foreground'}>
              {state}
            </span>
          </p>
          {detail && <div className="mt-1 text-muted-foreground">{detail}</div>}
        </div>
      </li>
    ))}
  </ul>
);
