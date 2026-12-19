import { cn } from '@/lib/utils';

/** `.kpi` — label, big value, and a trend/notice line. */
function Kpi({
  label,
  value,
  note,
  tone = 'muted',
  className,
}: {
  label: string;
  value: React.ReactNode;
  note?: React.ReactNode;
  tone?: 'up' | 'down' | 'muted';
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex min-h-full flex-col gap-1.5 rounded-[16px] border border-line bg-card px-5 py-[18px]',
        className,
      )}
    >
      <span className="text-[12.5px] font-semibold text-muted-foreground">{label}</span>
      <span className="text-[26px] leading-[1.15] font-extrabold tracking-[-0.01em] tabular-nums">
        {value}
      </span>
      {note ? (
        <span
          className={cn(
            'text-xs font-bold',
            tone === 'up' && 'text-success',
            tone === 'down' && 'text-danger',
            tone === 'muted' && 'font-semibold text-muted-foreground',
          )}
        >
          {note}
        </span>
      ) : null}
    </div>
  );
}

function KpiGrid({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-4">{children}</div>
  );
}

export { Kpi, KpiGrid };
