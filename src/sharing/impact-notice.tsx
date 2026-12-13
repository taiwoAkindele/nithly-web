import { Alert } from '@/components/ui/alert';
import type { SharingImpact } from './impact';

export const ImpactNotice = ({ impact, message }: { impact: SharingImpact; message: string }) => {
  if (!impact.shares.length) return null;
  return (
    <Alert title="Affected sharing arrangements" variant="warning">
      <p>{message}</p>
      <ul className="mt-1 list-disc pl-5">
        {impact.shares.map(({ id, recipient }) => (
          <li className="wrap-anywhere" key={id}>
            {recipient}
          </li>
        ))}
      </ul>
    </Alert>
  );
};
