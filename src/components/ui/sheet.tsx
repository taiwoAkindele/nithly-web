import * as React from 'react';
import { XIcon } from 'lucide-react';
import { Dialog as SheetPrimitive } from 'radix-ui';
import { cn } from '@/lib/utils';
import { overlayClasses } from '@/components/ui/dialog';

/**
 * Side drawer: navigation on small screens (left), or a record's details beside its list (right).
 * Floats inset so its corners keep the uniform radius.
 */
const Sheet = SheetPrimitive.Root;
const SheetTrigger = SheetPrimitive.Trigger;
const SheetClose = SheetPrimitive.Close;

const sides = {
  left: 'left-2 w-[min(20rem,calc(100vw-4rem))] data-[state=open]:slide-in-from-left data-[state=closed]:slide-out-to-left',
  right:
    'right-2 w-[min(36rem,calc(100vw-1rem))] data-[state=open]:slide-in-from-right data-[state=closed]:slide-out-to-right',
} as const;

const SheetContent = ({
  className,
  children,
  side = 'left',
  closeLabel = 'Close menu',
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Content> & {
  side?: keyof typeof sides;
  closeLabel?: string;
}) => {
  return (
    <SheetPrimitive.Portal>
      <SheetPrimitive.Overlay className={overlayClasses} />
      <SheetPrimitive.Content
        className={cn(
          'fixed inset-y-2 z-50 flex flex-col gap-4 overflow-y-auto rounded-md border border-divider bg-surface p-4 text-foreground shadow-2xl outline-none data-[state=open]:animate-in data-[state=closed]:animate-out',
          sides[side],
          className,
        )}
        {...props}
      >
        {children}
        <SheetPrimitive.Close
          aria-label={closeLabel}
          className="absolute top-2 right-2 inline-flex size-(--control-min-height) cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
        >
          <XIcon className="size-5" aria-hidden />
        </SheetPrimitive.Close>
      </SheetPrimitive.Content>
    </SheetPrimitive.Portal>
  );
};

const SheetTitle = ({ className, ...props }: React.ComponentProps<typeof SheetPrimitive.Title>) => {
  return <SheetPrimitive.Title className={cn('text-base font-semibold', className)} {...props} />;
};

const SheetDescription = ({
  className,
  ...props
}: React.ComponentProps<typeof SheetPrimitive.Description>) => {
  return (
    <SheetPrimitive.Description
      className={cn('text-sm text-muted-foreground', className)}
      {...props}
    />
  );
};

export { Sheet, SheetClose, SheetContent, SheetDescription, SheetTitle, SheetTrigger };
