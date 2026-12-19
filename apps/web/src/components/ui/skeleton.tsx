import { cn } from '@/lib/utils';

/** `.sk` — pulsing placeholder. */
function Skeleton({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      aria-hidden
      className={cn('animate-pulse rounded-md bg-[#EAE4DA]', className)}
      {...props}
    />
  );
}

export { Skeleton };
