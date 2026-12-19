'use client';

import { Tabs as TabsPrimitive } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

const Tabs = TabsPrimitive.Root;

/** `.tabs` (underline) or `.seg` (segmented, `variant="seg"`). */
function TabsList({
  className,
  variant = 'line',
  ...props
}: React.ComponentProps<typeof TabsPrimitive.List> & { variant?: 'line' | 'seg' }) {
  return (
    <TabsPrimitive.List
      data-variant={variant}
      className={cn(
        'group/tabs',
        variant === 'line'
          ? 'flex gap-6 border-b border-line'
          : 'grid h-12 auto-cols-fr grid-flow-col rounded-md bg-[#EFEAE2] p-1',
        className,
      )}
      {...props}
    />
  );
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'inline-flex items-center justify-center gap-1.5 text-sm font-bold text-muted-foreground outline-none',
        'group-data-[variant=line]/tabs:-mb-px group-data-[variant=line]/tabs:h-[46px] group-data-[variant=line]/tabs:border-b-[2.5px] group-data-[variant=line]/tabs:border-transparent',
        'group-data-[variant=line]/tabs:data-[state=active]:border-primary group-data-[variant=line]/tabs:data-[state=active]:text-primary',
        'group-data-[variant=seg]/tabs:rounded-sm group-data-[variant=seg]/tabs:text-[13.5px] group-data-[variant=seg]/tabs:data-[state=active]:bg-white group-data-[variant=seg]/tabs:data-[state=active]:text-foreground group-data-[variant=seg]/tabs:data-[state=active]:shadow-[var(--masi-shadow-1)]',
        'focus-visible:text-primary',
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn('outline-none', className)} {...props} />;
}

export { Tabs, TabsContent, TabsList, TabsTrigger };
