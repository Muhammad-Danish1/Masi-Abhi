'use client';

import { logoSvg } from '@masi/ui-tokens/artwork';
import { LogOut, Menu, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Avatar } from '@/components/ui/avatar';
import { cn } from '@/lib/utils';
import { NAV_GROUPS, type NavKey } from './nav';

export interface SidebarUser {
  name: string;
  roleLabel: string;
  id: string;
}

function activeKey(pathname: string): NavKey | null {
  if (pathname === '/admin') return 'dashboard';
  const seg = pathname.split('/')[2];
  return (seg as NavKey | undefined) ?? null;
}

/**
 * `.adm-side` — teal sidebar: logo, grouped nav (only what the staff role may
 * open), counters, and the signed-in user with logout. Collapses to a top bar
 * with a menu button on narrow screens.
 */
export function Sidebar({
  user,
  permissions,
  badges = {},
  logoutAction,
}: {
  user: SidebarUser;
  permissions: readonly string[];
  badges?: Partial<Record<NavKey, number>>;
  logoutAction: () => Promise<void>;
}) {
  const pathname = usePathname();
  const active = activeKey(pathname);
  const [open, setOpen] = useState(false);
  const allowed = new Set(permissions);
  const groups = NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter((i) => allowed.has(i.permission)),
  })).filter((g) => g.items.length > 0);

  return (
    <aside className="flex-[1_1_248px] bg-sidebar text-white lg:max-w-[248px]" aria-label="Admin">
      <div className="sticky top-0 flex max-h-screen flex-col gap-5 overflow-y-auto px-4 pt-5 pb-6 max-lg:max-h-none">
        <div className="flex items-center gap-2.5 px-2">
          <Link href="/admin" className="flex flex-1 items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element -- inline SVG logo */}
            <img
              src={`data:image/svg+xml;utf8,${encodeURIComponent(logoSvg)}`}
              alt=""
              className="size-9 rounded-[11px] shadow-[0_0_0_2px_#13685F]"
            />
            <span className="flex flex-col">
              <span className="text-base font-extrabold">Masi Abhi</span>
              <span className="text-[11px] font-bold tracking-[0.08em] text-marigold">ADMIN</span>
            </span>
          </Link>
          <button
            type="button"
            className="inline-flex size-9 items-center justify-center rounded-[10px] bg-sidebar-primary lg:hidden"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>

        <nav className={cn('flex flex-col gap-4', !open && 'max-lg:hidden')}>
          {groups.map((g) => (
            <div key={g.label} className="flex flex-col gap-0.5">
              <span className="px-3 pb-1.5 text-[10.5px] font-extrabold tracking-[0.08em] text-[#8DB5AE] uppercase">
                {g.label}
              </span>
              {g.items.map((it) => {
                const on = it.key === active;
                const count = badges[it.key] ?? 0;
                return (
                  <Link
                    key={it.key}
                    href={it.href}
                    onClick={() => setOpen(false)}
                    aria-current={on ? 'page' : undefined}
                    className={cn(
                      'flex h-[38px] items-center gap-3 rounded-[10px] px-3 text-[13.5px] font-semibold transition-colors',
                      on
                        ? 'bg-sidebar-primary text-white'
                        : 'text-sidebar-foreground hover:bg-white/5',
                    )}
                  >
                    <it.icon className="size-[18px] shrink-0" />
                    <span className="flex-1">{it.label}</span>
                    {count > 0 ? (
                      <span
                        className={cn(
                          'inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-extrabold',
                          it.key === 'safety'
                            ? 'bg-destructive text-white'
                            : 'bg-marigold text-foreground',
                        )}
                      >
                        {count}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div
          className={cn(
            'mt-auto flex items-center gap-2.5 rounded-[14px] bg-sidebar-primary p-3',
            !open && 'max-lg:hidden',
          )}
        >
          <Avatar seed={user.id} size={36} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-[13px] font-bold">{user.name}</span>
            <span className="truncate text-[11.5px] text-sidebar-foreground">{user.roleLabel}</span>
          </span>
          <form action={logoutAction}>
            <button
              type="submit"
              aria-label="Logout"
              className="inline-flex text-sidebar-foreground hover:text-white"
            >
              <LogOut className="size-[18px]" />
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}
