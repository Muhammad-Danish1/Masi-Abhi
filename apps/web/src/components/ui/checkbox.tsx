'use client';

import { Check } from 'lucide-react';
import { Checkbox as CheckboxPrimitive, Switch as SwitchPrimitive } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/** `.check` — 22px rounded box. */
function Checkbox({ className, ...props }: React.ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      className={cn(
        'peer inline-flex size-[22px] shrink-0 items-center justify-center rounded-[7px] border-2 border-[#C9C2B6] bg-white text-white outline-none',
        'focus-visible:shadow-[0_0_0_3px_var(--masi-primary-soft)] data-[state=checked]:border-primary data-[state=checked]:bg-primary disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator>
        <Check className="size-3.5" strokeWidth={3} />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

/** `.switch` — 48 × 28 toggle (`tone="success"` for the green variant). */
function Switch({
  className,
  tone = 'primary',
  ...props
}: React.ComponentProps<typeof SwitchPrimitive.Root> & { tone?: 'primary' | 'success' }) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        'peer inline-flex h-7 w-12 shrink-0 items-center rounded-full bg-[#D9D3C9] p-[3px] outline-none transition-colors',
        'focus-visible:shadow-[0_0_0_3px_var(--masi-primary-soft)] disabled:opacity-50',
        tone === 'success' ? 'data-[state=checked]:bg-success' : 'data-[state=checked]:bg-primary',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="block size-[22px] rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,.2)] transition-transform data-[state=checked]:translate-x-5" />
    </SwitchPrimitive.Root>
  );
}

export { Checkbox, Switch };
