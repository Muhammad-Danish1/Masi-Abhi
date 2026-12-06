import type * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * `.adm-top` + `.adm-body` — page title with breadcrumb/subtitle and actions,
 * then the content column (max 1440, 24 / 32 padding).
 */
function AdminPage({
  title,
  crumb,
  actions,
  children,
  className,
}: {
  title: React.ReactNode;
  crumb?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <>
      <header className="flex flex-wrap items-center gap-4 border-b border-line bg-card px-8 py-5 max-sm:px-4">
        <div className="min-w-0 flex-[1_1_260px]">
          {crumb ? <div className="text-[12.5px] text-muted-foreground">{crumb}</div> : null}
          <h1 className="text-[22px] leading-tight font-extrabold">{title}</h1>
        </div>
        {actions ? (
          <div className="flex min-w-0 flex-[1_1_auto] flex-wrap items-center justify-end gap-2.5">
            {actions}
          </div>
        ) : null}
      </header>
      <div
        className={cn(
          'flex w-full max-w-[1440px] flex-col gap-6 px-8 pt-6 pb-12 max-sm:px-4',
          className,
        )}
      >
        {children}
      </div>
    </>
  );
}

/** `.split` — main column + aside. */
function Split({ main, aside }: { main: React.ReactNode; aside: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-start gap-6">
      <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-6">{main}</div>
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-6">{aside}</div>
    </div>
  );
}

function Toolbar({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('flex flex-wrap items-center gap-2.5', className)}>{children}</div>;
}

export { AdminPage, Split, Toolbar };
