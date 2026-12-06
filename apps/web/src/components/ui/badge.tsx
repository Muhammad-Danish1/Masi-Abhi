import { cva, type VariantProps } from 'class-variance-authority';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/** `.tag` — 24-high status label in the design's tones. */
const badgeVariants = cva(
  'inline-flex h-6 shrink-0 items-center gap-1 rounded-[8px] px-2 text-[11.5px] font-bold whitespace-nowrap [&_svg]:size-3.5',
  {
    variants: {
      tone: {
        s: 'bg-success-soft text-success-ink',
        a: 'bg-marigold-soft text-marigold-ink',
        d: 'bg-danger-soft text-danger',
        p: 'bg-primary-soft text-primary',
        m: 'bg-muted text-muted-foreground',
        i: 'bg-info-soft text-info',
        solid: 'bg-marigold text-foreground',
        dark: 'bg-foreground text-white',
        white: 'bg-white text-foreground',
      },
      pill: { true: 'rounded-full px-2.5', false: '' },
    },
    defaultVariants: { tone: 'p', pill: false },
  },
);

function Badge({
  className,
  tone,
  pill,
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ tone, pill }), className)} {...props} />
  );
}

/** `.badge-n` — red count. */
function CountBadge({ count, className }: { count: number; className?: string }) {
  if (count <= 0) return null;
  return (
    <span
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1.5 text-[11px] font-extrabold text-white',
        className,
      )}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}

export { Badge, badgeVariants, CountBadge };
