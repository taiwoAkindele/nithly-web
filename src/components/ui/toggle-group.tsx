import * as React from 'react';
import { ToggleGroup as ToggleGroupPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';

/** Segmented control: pick one of a few options, e.g. Dark / Light. */
const ToggleGroup = ({
  className,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Root>) => {
  return (
    <ToggleGroupPrimitive.Root
      className={cn('inline-flex w-fit gap-1 rounded-md border border-input p-1', className)}
      {...props}
    />
  );
};

const ToggleGroupItem = ({
  className,
  ...props
}: React.ComponentProps<typeof ToggleGroupPrimitive.Item>) => {
  return (
    <ToggleGroupPrimitive.Item
      className={cn(
        // 36px item + 4px padding each side keeps the whole control at the 44px minimum.
        'inline-flex min-h-9 cursor-pointer items-center justify-center gap-2 rounded-md px-3 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground data-[state=on]:bg-primary data-[state=on]:text-primary-foreground [&_svg]:size-4 [&_svg]:shrink-0',
        className,
      )}
      {...props}
    />
  );
};

export { ToggleGroup, ToggleGroupItem };
