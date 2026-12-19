import { CircleAlert, Info } from 'lucide-react';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/** `.input` with a leading icon, as on the sign-in cards. */
export function IconInput({
  icon,
  invalid,
  className,
  ...props
}: React.ComponentProps<'input'> & { icon: React.ReactNode; invalid?: boolean }) {
  return (
    <div
      className={cn(
        'flex h-13 items-center gap-2.5 rounded-md border bg-card px-4 transition-[box-shadow,border-color]',
        'focus-within:border-primary focus-within:shadow-[0_0_0_3px_var(--masi-primary-soft)]',
        invalid && 'border-destructive',
        className,
      )}
    >
      <span className="text-muted-foreground [&_svg]:size-[18px]">{icon}</span>
      <input
        aria-invalid={invalid || undefined}
        className="h-full min-w-0 flex-1 bg-transparent text-[15px] font-medium outline-none placeholder:text-faint"
        {...props}
      />
    </div>
  );
}

export function FormNotice({ tone, text }: { tone: 'danger' | 'info'; text: string }) {
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn(
        'flex items-center gap-2.5 rounded-[14px] p-3 text-[13px] font-semibold',
        tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-info-soft text-info',
      )}
    >
      {tone === 'danger' ? (
        <CircleAlert className="size-[18px] shrink-0" />
      ) : (
        <Info className="size-[18px] shrink-0" />
      )}
      <span>{text}</span>
    </div>
  );
}
