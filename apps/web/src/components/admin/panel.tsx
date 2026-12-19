import type * as React from 'react';
import { cn } from '@/lib/utils';

/** `.panel` — white card with an optional `.panel-h` header and `.panel-b` body. */
function Panel({ className, ...props }: React.ComponentProps<'section'>) {
  return (
    <section
      className={cn('min-w-0 rounded-[18px] border border-line bg-card', className)}
      {...props}
    />
  );
}

function PanelHeader({
  title,
  description,
  actions,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-wrap items-center justify-between gap-3 border-b border-line-2 px-5 py-4',
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 className="text-base leading-[1.3] font-extrabold">{title}</h2>
        {description ? <p className="text-[12.5px] text-muted-foreground">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2.5">{actions}</div> : null}
    </div>
  );
}

function PanelBody({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('p-5', className)} {...props} />;
}

/** `.kv` row for detail panels. */
function KeyValue({
  label,
  value,
  total,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  total?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex items-center justify-between gap-3 text-[13.5px] leading-[1.4]',
        total && 'text-base',
      )}
    >
      <span className={cn('text-muted-foreground', total && 'font-bold text-foreground')}>
        {label}
      </span>
      <span className={cn('text-right font-bold', total && 'font-extrabold')}>{value}</span>
    </div>
  );
}

export { KeyValue, Panel, PanelBody, PanelHeader };
