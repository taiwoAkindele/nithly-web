import * as React from 'react';
import type { LucideIcon } from 'lucide-react';
import { Logo } from '@/components/logo';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export const SIGN_UP_STEPS = 7;

const StepProgress = ({ step }: { step: number }) => {
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm font-semibold text-muted-foreground">
        Step {step} of {SIGN_UP_STEPS}
      </p>
      <div className="flex gap-1" aria-hidden>
        {Array.from({ length: SIGN_UP_STEPS }, (_, index) => (
          <span
            key={index}
            className={cn('h-1 flex-1 rounded-full', index < step ? 'bg-primary' : 'bg-raised')}
          />
        ))}
      </div>
    </div>
  );
};

/**
 * The frame every sign-up, sign-in and recovery screen uses: the logo with one
 * header link, and a single card. The heading takes focus when the screen opens,
 * so screen-reader users hear where they are after each step.
 */
export const AuthScreen = ({
  title,
  description,
  step,
  icon: Icon,
  tone = 'brand',
  headerAction,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  /** The sign-up step, 1 to 7. */
  step?: number;
  icon?: LucideIcon;
  tone?: 'brand' | 'success';
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}) => {
  const headingRef = React.useRef<HTMLHeadingElement>(null);

  React.useEffect(() => {
    document.title = `${title} · Nithly`;
    headingRef.current?.focus();
  }, [title]);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Logo className="h-7 sm:h-8" />
        {headerAction}
      </header>

      <main className="flex flex-1 justify-center px-4 pt-4 pb-12 sm:pt-10">
        <Card className="h-fit w-full max-w-md">
          <CardHeader className="gap-4">
            {step !== undefined && <StepProgress step={step} />}
            {Icon && (
              <span
                className={cn(
                  'inline-flex size-12 items-center justify-center rounded-full',
                  tone === 'success' ? 'bg-success/15 text-success' : 'bg-primary/15 text-link',
                )}
              >
                <Icon className="size-6" aria-hidden />
              </span>
            )}
            <div className="flex flex-col gap-2">
              <h1
                ref={headingRef}
                tabIndex={-1}
                data-slot="auth-heading"
                className="text-2xl font-semibold tracking-tight"
              >
                {title}
              </h1>
              {description && <p className="text-muted-foreground">{description}</p>}
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">{children}</CardContent>
        </Card>
      </main>
    </div>
  );
};
