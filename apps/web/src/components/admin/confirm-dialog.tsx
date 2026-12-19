'use client';

import { Dialog } from 'radix-ui';
import type * as React from 'react';
import { Button } from '@/components/ui/button';
import { DialogBody, DialogContent, DialogFooter, DialogHeader } from '@/components/ui/dialog';

/** A yes/no check before a consequential change (disable a member, publish prices). */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  body,
  confirmLabel,
  tone = 'default',
  pending,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  body: React.ReactNode;
  confirmLabel: string;
  tone?: 'default' | 'destructive';
  pending?: boolean;
  onConfirm: () => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(v) => !pending && onOpenChange(v)}>
      <DialogContent>
        <DialogHeader title={title} />
        <DialogBody className="text-[14px] leading-relaxed text-muted-foreground">
          {body}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" disabled={pending} onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant={tone === 'destructive' ? 'destructive' : 'default'}
            disabled={pending}
            onClick={onConfirm}
          >
            {pending ? 'Ho raha hai…' : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog.Root>
  );
}
