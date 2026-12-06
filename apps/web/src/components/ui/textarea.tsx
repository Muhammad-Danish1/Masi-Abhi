import type * as React from 'react';
import { cn } from '@/lib/utils';

/** `.input.ta` — 112-high multi-line box. */
function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'flex min-h-28 w-full resize-y rounded-md border border-input bg-card px-4 py-3.5 text-[15px] font-medium outline-none placeholder:text-faint',
        'focus-visible:border-primary focus-visible:shadow-[0_0_0_3px_var(--masi-primary-soft)] aria-invalid:border-destructive disabled:opacity-70',
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
