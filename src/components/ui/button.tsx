import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import { cn } from '@/lib/utils';

// Focus styling comes from the global :focus-visible rule in tokens.css
// (2px ring, 2px offset), so every control shows the same focus indicator.
const buttonVariants = cva(
  "inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-md text-[0.9375rem] font-semibold whitespace-nowrap transition-colors select-none disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-[1.125rem]",
  {
    variants: {
      variant: {
        /** The one main action on a screen. */
        primary:
          'border border-primary-border bg-primary text-primary-foreground hover:bg-primary-hover',
        /** Other actions. */
        secondary: 'border border-input bg-transparent text-foreground hover:bg-hover',
        /** Low-emphasis actions inside rows, toolbars and menus. */
        ghost: 'text-foreground hover:bg-hover',
        /** Confirms something that cannot be undone. */
        destructive:
          'bg-destructive text-destructive-foreground hover:bg-destructive/90 [&_svg]:text-destructive-foreground',
        link: 'h-auto px-0 text-link underline underline-offset-4 hover:no-underline',
      },
      size: {
        default: 'min-h-(--control-min-height) px-4',
        sm: 'min-h-9 px-3 text-sm',
        lg: 'min-h-12 px-6 text-base',
        icon: 'size-(--control-min-height)',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'default',
    },
  },
);

const Button = ({
  className,
  variant = 'primary',
  size = 'default',
  asChild = false,
  type,
  ...props
}: React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
  }) => {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      // Default to type="button" so a button never submits a form by accident.
      type={asChild ? type : (type ?? 'button')}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
};

export { Button, buttonVariants };
