import * as React from 'react';
import { EyeIcon, EyeOffIcon } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

/** A password box with a labelled Show/Hide button. Hidden by default. */
const PasswordInput = ({ className, ...props }: Omit<React.ComponentProps<'input'>, 'type'>) => {
  const [visible, setVisible] = React.useState(false);
  return (
    <div className="relative">
      <Input
        type={visible ? 'text' : 'password'}
        autoComplete="off"
        spellCheck={false}
        autoCapitalize="off"
        className={cn('pr-24 font-mono', className)}
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((isVisible) => !isVisible)}
        aria-pressed={visible}
        className="absolute top-1/2 right-1 inline-flex min-h-9 -translate-y-1/2 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-sm font-semibold text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
      >
        {visible ? (
          <EyeOffIcon className="size-4" aria-hidden />
        ) : (
          <EyeIcon className="size-4" aria-hidden />
        )}
        {visible ? 'Hide' : 'Show'}
      </button>
    </div>
  );
};

export { PasswordInput };
