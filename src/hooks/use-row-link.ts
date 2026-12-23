'use client';

import type { MouseEvent } from 'react';
import { useRouter } from 'next/navigation';

/**
 * Opens a page from a click anywhere on a table row or phone card. Clicks on a
 * link, button or input inside keep their own target, and selecting text does
 * nothing. Cmd or Ctrl click opens a new tab, as a normal link would.
 */
export function useRowLink() {
  const router = useRouter();
  return (event: MouseEvent<HTMLElement>, href: string) => {
    // Clicks inside a dialog opened from the row reach it through React, not the page.
    if (!event.currentTarget.contains(event.target as Node)) return;
    if ((event.target as HTMLElement).closest('a, button, input, [role="button"]')) return;
    if (window.getSelection()?.toString()) return;
    if (event.metaKey || event.ctrlKey) window.open(href, '_blank', 'noopener');
    else router.push(href);
  };
}
