import * as React from 'react';
import { CircleAlertIcon } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

type FieldControlProps = {
  id: string;
  'aria-describedby'?: string;
  'aria-invalid'?: true;
};

/**
 * Label + control + optional hint and error, with the accessibility wiring done once.
 * The child receives id, aria-describedby and aria-invalid.
 */
const Field = ({
  label,
  hint,
  error,
  announceError,
  className,
  children,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  announceError?: boolean;
  className?: string;
  children: (control: FieldControlProps) => React.ReactNode;
}) => {
  const id = React.useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const errorMessage = error && (
    <p id={errorId} className="flex items-start gap-1.5 text-sm font-medium text-destructive">
      <CircleAlertIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
      {error}
    </p>
  );

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children({
        id,
        ...(describedBy ? { 'aria-describedby': describedBy } : {}),
        ...(error ? { 'aria-invalid': true as const } : {}),
      })}
      {hint && (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      {announceError ? (
        <div aria-live="polite" className="empty:sr-only">
          {errorMessage}
        </div>
      ) : (
        errorMessage
      )}
    </div>
  );
};

export { Field };
