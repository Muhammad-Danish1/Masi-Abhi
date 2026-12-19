'use client';

import { Label as LabelPrimitive } from 'radix-ui';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/** `.label` — 13 / 700. */
function Label({ className, ...props }: React.ComponentProps<typeof LabelPrimitive.Root>) {
  return (
    <LabelPrimitive.Root
      data-slot="label"
      className={cn(
        'flex items-center gap-1 text-[13px] leading-[1.3] font-bold select-none peer-disabled:opacity-60',
        className,
      )}
      {...props}
    />
  );
}

/** Label + control + hint/error, the `.field` stack. */
function Field({
  label,
  htmlFor,
  optional,
  hint,
  error,
  children,
  className,
}: {
  label?: React.ReactNode;
  htmlFor?: string;
  optional?: string;
  hint?: React.ReactNode;
  error?: string | null;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {label ? (
        <Label htmlFor={htmlFor}>
          {label}
          {optional ? <span className="font-medium text-muted-foreground">{optional}</span> : null}
        </Label>
      ) : null}
      {children}
      {error ? (
        <p role="alert" className="text-xs leading-[1.4] font-semibold text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs leading-[1.4] text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

export { Field, Label };
