import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/** shadcn/ui Button, sized to the Masi Abhi admin design (40 default, 52 large). */
const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-bold transition-all outline-none disabled:pointer-events-none disabled:border-transparent disabled:bg-disabled disabled:text-disabled-ink disabled:shadow-none focus-visible:ring-[3px] focus-visible:ring-ring/40 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: 'bg-primary text-primary-foreground hover:bg-primary/90',
        marigold: 'bg-marigold text-foreground hover:bg-marigold/90',
        destructive: 'bg-destructive text-white hover:bg-destructive/90',
        outline: 'border bg-card text-foreground hover:bg-accent',
        soft: 'bg-primary-soft text-primary hover:bg-primary-soft/80',
        dark: 'bg-foreground text-white hover:bg-foreground/90',
        'danger-outline': 'border border-[#E7B5AF] bg-card text-danger hover:bg-danger-soft',
        success: 'bg-success text-white hover:bg-success/90',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
        ghost: 'text-primary hover:bg-secondary',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 px-4 has-[>svg]:px-3',
        xs: 'h-8 rounded-sm px-3 text-xs',
        sm: 'h-9 px-3',
        lg: 'h-13 px-5 text-[15px]',
        block: 'h-13 w-full px-5 text-[15px]',
        icon: 'size-10',
        'icon-sm': 'size-8 rounded-sm',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

function Button({
  className,
  variant,
  size,
  asChild = false,
  ...props
}: React.ComponentProps<'button'> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot.Root : 'button';
  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Button, buttonVariants };
