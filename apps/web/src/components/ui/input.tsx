import type * as React from 'react';
import { cn } from '@/lib/utils';

/** `.input` — 52 high (40 with `size="sm"`, the `.a-search`/toolbar height). */
function Input({
  className,
  type,
  size = 'default',
  ...props
}: Omit<React.ComponentProps<'input'>, 'size'> & { size?: 'default' | 'sm' }) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex w-full min-w-0 rounded-md border border-input bg-card px-4 text-[15px] font-medium text-foreground outline-none transition-[box-shadow,border-color] placeholder:text-faint',
        'focus-visible:border-primary focus-visible:shadow-[0_0_0_3px_var(--masi-primary-soft)]',
        'aria-invalid:border-destructive disabled:cursor-not-allowed disabled:bg-muted disabled:opacity-70',
        'file:mr-3 file:border-0 file:bg-transparent file:text-sm file:font-bold',
        size === 'sm' ? 'h-10 rounded-[12px] px-3.5 text-[13.5px]' : 'h-13',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
