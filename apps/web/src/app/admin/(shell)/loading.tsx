import { Skeleton } from '@/components/ui/skeleton';

/** Shown while a page's data loads (slow network): header, KPIs and a table outline. */
export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Load ho raha hai" className="flex flex-col">
      <div className="flex items-center justify-between border-b border-line bg-card px-8 py-5">
        <div className="flex flex-col gap-2">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-6 w-64" />
        </div>
        <Skeleton className="h-10 w-36" />
      </div>
      <div className="flex flex-col gap-6 px-8 pt-6">
        <div className="grid grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[104px] rounded-[16px]" />
          ))}
        </div>
        <Skeleton className="h-[420px] rounded-[18px]" />
      </div>
    </div>
  );
}
