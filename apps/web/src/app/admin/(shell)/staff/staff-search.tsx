'use client';

import { Search } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { cn } from '@/lib/utils';

/** `.a-search` — filters the team by name or email as you type (debounced, kept in the URL). */
export function StaffSearch({ defaultValue }: { defaultValue: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [value, setValue] = useState(defaultValue);
  const [pending, startTransition] = useTransition();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => {
      const next = new URLSearchParams(params.toString());
      if (value.trim()) next.set('q', value.trim());
      else next.delete('q');
      next.delete('page');
      startTransition(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the typed value drives the search
  }, [value]);

  return (
    <label
      className={cn(
        'flex h-10 w-64 items-center gap-2 rounded-[12px] border border-input bg-card px-3 text-[13px] focus-within:border-primary',
        pending && 'opacity-70',
      )}
    >
      <Search className="size-4 text-muted-foreground" />
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Naam ya email"
        aria-label="Team mein dhoondein"
        className="min-w-0 flex-1 bg-transparent font-medium outline-none placeholder:text-faint"
      />
    </label>
  );
}
