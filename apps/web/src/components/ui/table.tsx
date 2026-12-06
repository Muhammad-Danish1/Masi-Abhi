import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/** `.tbl` inside `.tbl-wrap` — header on `#FBF9F5`, 12 × 16 cells, hairline rows. */
function Table({ className, ...props }: React.ComponentProps<'table'>) {
  return (
    <div data-slot="table-wrap" className="overflow-x-auto">
      <table
        className={cn('w-full min-w-[680px] border-collapse text-[13.5px]', className)}
        {...props}
      />
    </div>
  );
}

function THead(props: React.ComponentProps<'thead'>) {
  return <thead {...props} />;
}

function TBody(props: React.ComponentProps<'tbody'>) {
  return <tbody className="[&>tr:last-child>td]:border-b-0" {...props} />;
}

function TR({
  className,
  highlight,
  ...props
}: React.ComponentProps<'tr'> & { highlight?: boolean }) {
  return (
    <tr
      className={cn(
        'transition-colors hover:bg-primary-tint/60',
        highlight && '[&>td]:bg-primary-tint',
        className,
      )}
      {...props}
    />
  );
}

function TH({ className, ...props }: React.ComponentProps<'th'>) {
  return (
    <th
      className={cn(
        'border-b border-line bg-table-head px-4 py-3 text-left text-xs font-bold whitespace-nowrap text-muted-foreground',
        className,
      )}
      {...props}
    />
  );
}

function TD({ className, wrap, ...props }: React.ComponentProps<'td'> & { wrap?: boolean }) {
  return (
    <td
      className={cn(
        'border-b border-line-2 px-4 py-3 align-middle',
        wrap ? 'min-w-[130px] whitespace-normal' : 'whitespace-nowrap',
        className,
      )}
      {...props}
    />
  );
}

/** `.who` — name (bold) over a muted second line, with an optional avatar. */
function Who({
  avatar,
  name,
  sub,
}: {
  avatar?: React.ReactNode;
  name: React.ReactNode;
  sub?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2.5">
      {avatar}
      <div className="flex min-w-0 flex-col">
        <span className="font-bold">{name}</span>
        {sub ? <span className="text-xs text-muted-foreground">{sub}</span> : null}
      </div>
    </div>
  );
}

/**
 * `.pager` — "1–20 of 312" with numbered pages. Links keep the other query
 * params, so filters survive paging.
 */
function Pager({
  page,
  pageSize,
  total,
  hrefFor,
}: {
  page: number;
  pageSize: number;
  total: number;
  hrefFor: (page: number) => string;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const window = Array.from({ length: pages }, (_, i) => i + 1).filter(
    (p) => p === 1 || p === pages || Math.abs(p - page) <= 1,
  );
  const cell =
    'inline-flex h-8 min-w-8 items-center justify-center rounded-[8px] border border-line px-2 font-bold text-foreground';
  return (
    <nav
      aria-label="Pagination"
      className="flex flex-wrap items-center justify-between gap-3 border-t border-line-2 px-5 py-3.5 text-[13px] text-muted-foreground"
    >
      <span>
        {from}–{to} of {total}
      </span>
      <div className="inline-flex gap-1.5">
        {page > 1 ? (
          <Link className={cell} href={hrefFor(page - 1)} aria-label="Previous page">
            <ChevronLeft className="size-4" />
          </Link>
        ) : null}
        {window.map((p, i) => (
          <span key={p} className="contents">
            {i > 0 && window[i - 1] !== p - 1 ? <span className="self-center px-1">…</span> : null}
            <Link
              href={hrefFor(p)}
              aria-current={p === page ? 'page' : undefined}
              className={cn(cell, p === page && 'border-primary bg-primary text-white')}
            >
              {p}
            </Link>
          </span>
        ))}
        {page < pages ? (
          <Link className={cell} href={hrefFor(page + 1)} aria-label="Next page">
            <ChevronRight className="size-4" />
          </Link>
        ) : null}
      </div>
    </nav>
  );
}

export { Pager, Table, TBody, TD, TH, THead, TR, Who };
