'use client';

import { DropdownMenu as Menu } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

const DropdownMenu = Menu.Root;
const DropdownMenuTrigger = Menu.Trigger;

function DropdownMenuContent({
  className,
  sideOffset = 6,
  align = 'end',
  ...props
}: React.ComponentProps<typeof Menu.Content>) {
  return (
    <Menu.Portal>
      <Menu.Content
        sideOffset={sideOffset}
        align={align}
        className={cn(
          'z-50 min-w-44 rounded-[12px] border bg-popover p-1 shadow-[var(--masi-shadow-2)] data-[state=open]:animate-in data-[state=open]:fade-in-0',
          className,
        )}
        {...props}
      />
    </Menu.Portal>
  );
}

function DropdownMenuItem({
  className,
  tone,
  ...props
}: React.ComponentProps<typeof Menu.Item> & { tone?: 'danger' }) {
  return (
    <Menu.Item
      className={cn(
        'flex cursor-default items-center gap-2 rounded-[8px] px-2.5 py-2 text-[13.5px] font-semibold outline-none select-none focus:bg-primary-soft focus:text-primary data-[disabled]:opacity-50 [&_svg]:size-4',
        tone === 'danger' && 'text-danger focus:bg-danger-soft focus:text-danger',
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuSeparator() {
  return <Menu.Separator className="my-1 h-px bg-line-2" />;
}

export {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
};
