'use client';

import { Toaster as Sonner } from 'sonner';

/** `.toast` — ink snackbar, bottom centre. */
export function Toaster() {
  return (
    <Sonner
      position="bottom-center"
      toastOptions={{
        unstyled: false,
        classNames: {
          toast:
            '!rounded-[14px] !bg-foreground !text-white !border-0 !font-semibold !text-[13.5px] !font-sans',
          description: '!text-sidebar-foreground',
          actionButton: '!bg-marigold !text-foreground !font-bold',
        },
      }}
    />
  );
}
