import * as React from 'react';
import { cn } from '@/lib/utils';

/** Multi-line text, styled like Input. */
const Textarea = ({ className, ...props }: React.ComponentProps<'textarea'>) => {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        // text-base (16px) also stops iOS from zooming into the field.
        'min-h-24 w-full min-w-0 rounded-md border border-input bg-surface px-3 py-2.5 text-base text-foreground transition-colors placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50',
        'aria-invalid:border-destructive',
        className,
      )}
      {...props}
    />
  );
};

export { Textarea };
