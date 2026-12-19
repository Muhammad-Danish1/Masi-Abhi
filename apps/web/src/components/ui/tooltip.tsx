'use client';

import { Tooltip as T } from 'radix-ui';
import type * as React from 'react';

/** Small ink tooltip for icon-only buttons. */
function Tooltip({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <T.Provider delayDuration={300}>
      <T.Root>
        <T.Trigger asChild>{children}</T.Trigger>
        <T.Portal>
          <T.Content
            sideOffset={6}
            className="z-50 rounded-[8px] bg-foreground px-2.5 py-1.5 text-xs font-semibold text-white"
          >
            {label}
          </T.Content>
        </T.Portal>
      </T.Root>
    </T.Provider>
  );
}

export { Tooltip };
