import Link from 'next/link';
import { Button } from '@/components/ui/button';

/** Placeholder until the admin dashboard is built in Phase 4. */
export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-primary p-8 text-white">
      <div className="flex flex-col items-center gap-2">
        <h1 className="text-4xl font-extrabold tracking-tight">Masi Abhi</h1>
        <p className="text-primary-soft">Admin console · Phase 4 mein banega</p>
      </div>
      <Button variant="marigold" size="lg" asChild>
        <Link href="/api/health" prefetch={false}>
          API health
        </Link>
      </Button>
    </main>
  );
}
