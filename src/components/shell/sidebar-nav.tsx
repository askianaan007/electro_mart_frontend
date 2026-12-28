'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import type { AdminNavGroup } from '@/components/admin/admin-nav-items';

export function isNavItemActive(pathname: string, href: string) {
  return pathname === href || (!href.endsWith('/dashboard') && pathname.startsWith(`${href}/`));
}

export function SidebarNav({ groups, onNavigate }: { groups: AdminNavGroup[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);
  const firstRun = useRef(true);

  // Keep the active item in view whatever moved the page (a link in the page,
  // back/forward, a redirect), not only a click in the sidebar. Scrolls the
  // sidebar's own scroll box only, never the page, and only when the item is
  // out of view.
  useEffect(() => {
    const nav = navRef.current;
    const item = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !item) return;
    let box: HTMLElement | null = nav.parentElement;
    while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
    if (!box) return;
    const boxRect = box.getBoundingClientRect();
    const itemRect = item.getBoundingClientRect();
    const pad = 24;
    let delta = 0;
    if (itemRect.top < boxRect.top + pad) delta = itemRect.top - boxRect.top - pad;
    else if (itemRect.bottom > boxRect.bottom - pad) delta = itemRect.bottom - boxRect.bottom + pad;
    if (delta !== 0) {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      box.scrollBy({ top: delta, behavior: firstRun.current || reduce ? 'auto' : 'smooth' });
    }
    firstRun.current = false;
  }, [pathname]);

  return (
    <nav ref={navRef} className="flex select-none flex-col gap-5 px-3 py-4" aria-label="Main">
      {groups.map((group, index) => (
        <div key={group.label ?? index} className="flex flex-col gap-0.5">
          {group.label && (
            <p className="px-2.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
              {group.label}
            </p>
          )}
          {group.items.map((item) => {
            const active = isNavItemActive(pathname, item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group relative flex h-9 items-center gap-2.5 rounded-md px-2.5 text-[13.5px] font-medium transition-colors',
                  active
                    ? 'bg-accent text-accent-foreground'
                    : 'text-sidebar-foreground hover:bg-muted hover:text-foreground',
                )}
              >
                {active && (
                  <span className="absolute inset-y-1.5 -left-3 w-[3px] rounded-r-full bg-primary" aria-hidden />
                )}
                <Icon
                  className={cn(
                    'size-[18px] shrink-0',
                    active ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground',
                  )}
                />
                <span className="flex-1 truncate">{item.label}</span>
                {item.badge !== undefined && (
                  <span className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-destructive/10 px-1.5 text-[11px] font-semibold text-destructive tabular-nums">
                    {item.badge}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
