import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { CircleAlertIcon, CircleCheckIcon, InfoIcon, TriangleAlertIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

const alertVariants = cva(
  'flex gap-3 rounded-xl border bg-surface p-4 text-[0.9375rem] [&>svg]:mt-0.5 [&>svg]:size-5 [&>svg]:shrink-0',
  {
    variants: {
      variant: {
        info: 'border-link/50 [&>svg]:text-link',
        success: 'border-success/50 [&>svg]:text-success',
        warning: 'border-warning/50 [&>svg]:text-warning',
        danger: 'border-destructive/60 [&>svg]:text-destructive',
      },
    },
    defaultVariants: { variant: 'info' },
  },
);

const icons = {
  info: InfoIcon,
  success: CircleCheckIcon,
  warning: TriangleAlertIcon,
  danger: CircleAlertIcon,
} as const;

/** Inline message that stays on the page. For brief confirmations use a toast instead. */
const Alert = ({
  title,
  children,
  variant = 'info',
  className,
}: { title: string; children?: React.ReactNode; className?: string } & VariantProps<
  typeof alertVariants
>) => {
  const Icon = icons[variant ?? 'info'];
  return (
    <div
      role={variant === 'danger' ? 'alert' : undefined}
      className={cn(alertVariants({ variant }), className)}
    >
      <Icon aria-hidden />
      <div className="flex flex-col gap-1">
        <p className="font-semibold">{title}</p>
        {children && <div className="text-muted-foreground">{children}</div>}
      </div>
    </div>
  );
};

export { Alert };
