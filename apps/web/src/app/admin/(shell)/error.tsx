'use client';

import { RotateCcw } from 'lucide-react';
import { useEffect } from 'react';
import { AdminPage } from '@/components/admin/page';
import { ErrorPanel } from '@/components/admin/states';
import { Button } from '@/components/ui/button';

/** A page that crashed or couldn't reach the server: say so and offer a retry. */
export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const offline = typeof navigator !== 'undefined' && !navigator.onLine;
  return (
    <AdminPage crumb="Admin" title="Kuch ghalat ho gaya">
      <ErrorPanel
        message={
          offline
            ? 'Internet nahi chal raha. Connection check kar ke dobara koshish karein.'
            : `Yeh page load nahi ho saka. Dobara koshish karein${error.digest ? ` (ref ${error.digest})` : ''}.`
        }
        action={
          <Button variant="outline" size="sm" onClick={reset}>
            <RotateCcw /> Dobara
          </Button>
        }
      />
    </AdminPage>
  );
}
