import { CircleAlert, Inbox, type LucideIcon } from 'lucide-react';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/** Centred icon + title + text (+ action) for empty tables and panels. */
function EmptyState({
  icon: Icon = Inbox,
  title,
  body,
  action,
  className,
}: {
  icon?: LucideIcon;
  title: string;
  body?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-center gap-3 px-6 py-12 text-center', className)}>
      <span className="inline-flex size-16 items-center justify-center rounded-full bg-primary-soft text-primary">
        <Icon className="size-7" />
      </span>
      <div className="flex flex-col gap-1">
        <p className="text-base font-extrabold">{title}</p>
        {body ? <p className="max-w-md text-[13.5px] text-muted-foreground">{body}</p> : null}
      </div>
      {action}
    </div>
  );
}

/** A failed load, with the reason in words. */
function ErrorPanel({ message, action }: { message: string; action?: React.ReactNode }) {
  return (
    <div
      role="alert"
      className="flex items-center gap-3 rounded-[14px] bg-danger-soft px-4 py-3 text-[13.5px] font-semibold text-danger"
    >
      <CircleAlert className="size-5 shrink-0" />
      <span className="flex-1">{message}</span>
      {action}
    </div>
  );
}

export { EmptyState, ErrorPanel };
