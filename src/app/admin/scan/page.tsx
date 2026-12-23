'use client';

import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Barcode,
  Camera,
  ChevronRight,
  History,
  Loader2,
  Package,
  PackageSearch,
  ScanLine,
  SearchX,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/page-header';
import { CameraScanDialog } from '@/components/scan/camera-scan-dialog';
import { UnitStatusBadge } from '@/components/scan/unit-status-badge';
import { useBarcodeScanner } from '@/hooks/use-barcode-scanner';
import { useScanCode, useSerialSuggestions } from '@/hooks/use-product-units';
import { HighlightedSerial } from '@/components/scan/highlighted-serial';
import { SECONDARY_ACTION } from '@/lib/action-classes';
import { getErrorMessage } from '@/lib/api/error';
import type { SerialScanResult } from '@/lib/api/types';
import { cleanSerial, scanBeep } from '@/lib/serial';
import { cn } from '@/lib/utils';

const RECENT_KEY = 'electromart-recent-scans';

interface RecentScan {
  code: string;
  label: string;
  href: string | null;
  at: number;
}

// Per-browser list of recent scans (a convenience only; storage may be unavailable).
const RECENT_EVENT = 'electromart-recent-scans-changed';

function readRecentRaw(): string {
  try {
    return window.localStorage.getItem(RECENT_KEY) ?? '[]';
  } catch {
    return '[]';
  }
}

function parseRecent(raw: string): RecentScan[] {
  try {
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? (list as RecentScan[]) : [];
  } catch {
    return [];
  }
}

function writeRecent(list: RecentScan[]) {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 12)));
  } catch {
    // Remembering scans is a convenience only.
  }
  window.dispatchEvent(new Event(RECENT_EVENT));
}

/** Puts a scan at the top of the recent list, once per code. */
function remember(entry: Omit<RecentScan, 'at'>) {
  writeRecent([{ ...entry, at: Date.now() }, ...parseRecent(readRecentRaw()).filter((r) => r.code !== entry.code)]);
}

function subscribeRecent(onChange: () => void) {
  window.addEventListener(RECENT_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(RECENT_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

const TONE: Record<string, string> = {
  success: 'border-success/30 bg-success/5',
  info: 'border-info/30 bg-info/5',
  warning: 'border-warning/40 bg-warning/10',
  purple: 'border-purple/30 bg-purple/5',
  muted: 'border-border bg-muted/40',
};

export default function ScanPage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [result, setResult] = useState<SerialScanResult | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const recentRaw = useSyncExternalStore(subscribeRecent, readRecentRaw, () => '[]');
  const recent = useMemo(() => parseRecent(recentRaw), [recentRaw]);
  const inputRef = useRef<HTMLInputElement>(null);
  const scan = useScanCode();
  // Suggestions while typing: part of a serial is enough, case and spaces ignored.
  const [focused, setFocused] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const typed = useDebouncedValue(code.trim(), 150);
  const suggestions = useSerialSuggestions(typed);
  const typedKey = code.replace(/\s+/g, '').toUpperCase();
  const showSuggestions = focused && typedKey.length >= 2;
  const units = showSuggestions ? (suggestions.data?.units ?? []) : [];
  const products = showSuggestions ? (suggestions.data?.products ?? []) : [];
  const options = [
    ...units.map((unit) => ({ kind: 'unit' as const, unit })),
    ...products.map((product) => ({ kind: 'product' as const, product })),
  ];
  const searching = showSuggestions && (suggestions.isFetching || typed !== code.trim());
  // The list is for exactly what is in the box, not an older search still on screen.
  const fresh = !searching && suggestions.data?.query === typedKey;

  function openUnit(unit: { id: string; serialNumber: string; product: { name: string } }) {
    setCode('');
    setHighlight(-1);
    remember({ code: unit.serialNumber, label: unit.product.name, href: `/admin/units/${unit.id}` });
    router.push(`/admin/units/${unit.id}`);
  }

  function pick(index: number) {
    const option = options[index];
    if (!option) return;
    if (option.kind === 'unit') openUnit(option.unit);
    else {
      setCode('');
      router.push(`/admin/products?q=${encodeURIComponent(option.product.productCode)}`);
    }
  }

  function lookup(raw: string) {
    const value = cleanSerial(raw);
    if (!value) return;
    setCode('');
    scan.mutate(value, {
      onSuccess: (data) => {
        setResult(data);
        if (data.kind === 'UNIT' && data.units.length === 1) {
          const unit = data.units[0];
          scanBeep(true);
          remember({
            code: value,
            label: `${unit.product.name} · ${unit.statusSummary.headline}`,
            href: `/admin/units/${unit.id}`,
          });
          router.push(`/admin/units/${unit.id}`);
          return;
        }
        if (data.kind === 'UNIT') {
          scanBeep(true);
          remember({ code: value, label: `${data.units.length} products use this serial`, href: null });
        } else if (data.kind === 'PRODUCT') {
          scanBeep(false);
          remember({ code: value, label: `Model barcode of ${data.product?.name ?? 'a product'}`, href: null });
        } else {
          scanBeep(false);
          remember({ code: value, label: 'Not registered', href: null });
        }
        inputRef.current?.focus();
      },
      onError: (error) => {
        scanBeep(false);
        toast.error(getErrorMessage(error));
      },
    });
  }

  // Scans land here even when the box isn't focused.
  useBarcodeScanner(lookup, { enabled: !cameraOpen });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Scan a unit"
        description="Find any unit by its serial"
        actions={
          <Button variant="outline" asChild className={SECONDARY_ACTION}>
            <Link href="/admin/units">
              <Barcode />
              All serial units
            </Link>
          </Button>
        }
      />

      <Card>
        <CardContent className="space-y-3 p-4 sm:p-6">
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (highlight >= 0 && options[highlight]) pick(highlight);
              else if (fresh && options.length === 1) pick(0);
              else lookup(code);
            }}
          >
            <div className="relative flex-1">
              <ScanLine className="pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={inputRef}
                autoFocus
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  setHighlight(-1);
                }}
                onFocus={() => setFocused(true)}
                // A short delay lets a tap on a suggestion land first.
                onBlur={() => setTimeout(() => setFocused(false), 150)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown' && options.length) {
                    e.preventDefault();
                    setHighlight((h) => (h + 1) % options.length);
                  } else if (e.key === 'ArrowUp' && options.length) {
                    e.preventDefault();
                    setHighlight((h) => (h <= 0 ? options.length - 1 : h - 1));
                  } else if (e.key === 'Escape') {
                    setFocused(false);
                  }
                }}
                placeholder="Type part of a serial or scan it"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                role="combobox"
                aria-expanded={showSuggestions}
                aria-controls="serial-suggestions"
                aria-autocomplete="list"
                className="h-12 pl-10 pr-10 font-mono text-base"
              />
              {code && (
                <button
                  type="button"
                  onClick={() => {
                    setCode('');
                    inputRef.current?.focus();
                  }}
                  className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                  aria-label="Clear"
                >
                  <X className="size-4" />
                </button>
              )}

              {showSuggestions && (
                <div
                  id="serial-suggestions"
                  role="listbox"
                  className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-[60vh] overflow-y-auto rounded-xl border border-border bg-popover shadow-lg"
                >
                  {units.length > 0 && (
                    <p className="px-3 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Serials
                    </p>
                  )}
                  {units.map((unit, i) => (
                    <button
                      key={unit.id}
                      type="button"
                      role="option"
                      aria-selected={highlight === i}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setHighlight(i)}
                      onClick={() => pick(i)}
                      className={cn(
                        'flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors',
                        highlight === i ? 'bg-primary/[0.07]' : 'hover:bg-muted/60',
                      )}
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted">
                        <Barcode className="size-4 text-muted-foreground" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-mono text-sm text-foreground">
                          <HighlightedSerial serial={unit.serialNumber} search={typedKey} />
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {unit.product.name}
                          {unit.order && ` · ${unit.order.dealer.businessName}`}
                        </span>
                      </span>
                      <UnitStatusBadge status={unit.status} condition={unit.condition} />
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                  ))}

                  {products.length > 0 && (
                    <p className="border-t border-border px-3 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Products
                    </p>
                  )}
                  {products.map((product, j) => {
                    const i = units.length + j;
                    return (
                      <button
                        key={product.id}
                        type="button"
                        role="option"
                        aria-selected={highlight === i}
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setHighlight(i)}
                        onClick={() => pick(i)}
                        className={cn(
                          'flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors',
                          highlight === i ? 'bg-primary/[0.07]' : 'hover:bg-muted/60',
                        )}
                      >
                        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10">
                          <Package className="size-4 text-primary" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-foreground">{product.name}</span>
                          <span className="block truncate font-mono text-xs text-muted-foreground">
                            <HighlightedSerial serial={`Code ${product.productCode}`} search={typedKey} />
                            {product.barcode && (
                              <>
                                {' · '}
                                <HighlightedSerial serial={product.barcode} search={typedKey} />
                              </>
                            )}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                          {product.currentStock} in stock
                        </span>
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                      </button>
                    );
                  })}

                  {options.length === 0 && (
                    <div className="flex items-center gap-2 px-3 py-4 text-sm text-muted-foreground">
                      {searching ? (
                        <>
                          <Loader2 className="size-4 animate-spin" /> Searching
                        </>
                      ) : (
                        <>
                          <SearchX className="size-4" /> No serial or product matches {code.trim()}
                        </>
                      )}
                    </div>
                  )}
                  {options.length > 0 && (
                    <p className="hidden border-t border-border px-3 py-2 text-[11px] text-muted-foreground sm:block">
                      Arrow keys to move, Enter to open
                    </p>
                  )}
                </div>
              )}
            </div>
            <Button type="submit" className="h-12 sm:w-32" disabled={!code.trim() || scan.isPending}>
              {scan.isPending ? <Loader2 className="animate-spin" /> : 'Look up'}
            </Button>
            <Button type="button" variant="outline" className="h-12 sm:w-36" onClick={() => setCameraOpen(true)}>
              <Camera />
              Camera
            </Button>
          </form>
          <ul className="space-y-0.5 text-xs text-muted-foreground">
            <li>Type a few letters or numbers from anywhere in the serial. Capitals do not matter.</li>
            <li>A barcode scanner works anywhere on this page. On a phone, tap Camera.</li>
          </ul>
        </CardContent>
      </Card>

      {cameraOpen && (
        <CameraScanDialog open={cameraOpen} onOpenChange={setCameraOpen} mode="single" onDetect={lookup} />
      )}

      {result?.kind === 'UNIT' && result.units.length > 1 && (
        <Card>
          <CardHeader>
            <CardTitle>
              {result.units.length} products use serial {result.code}
            </CardTitle>
            <CardDescription>Brands sometimes print the same serial. Pick the right one.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {result.units.map((unit) => (
              <Link
                key={unit.id}
                href={`/admin/units/${unit.id}`}
                className={cn('block rounded-lg border p-3 hover:border-primary/40', TONE[unit.statusSummary.tone])}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-medium text-foreground">{unit.product.name}</p>
                  <UnitStatusBadge status={unit.status} condition={unit.condition} />
                </div>
                <p className="mt-1 text-sm text-foreground">{unit.statusSummary.headline}</p>
                <p className="text-xs text-muted-foreground">{unit.statusSummary.subline}</p>
              </Link>
            ))}
          </CardContent>
        </Card>
      )}

      {result?.kind === 'PRODUCT' && (
        <Card className="border-warning/40">
          <CardContent className="flex items-start gap-3 p-4 sm:p-6">
            <PackageSearch className="mt-0.5 size-5 shrink-0 text-warning-foreground dark:text-warning" />
            <div className="space-y-1">
              <p className="font-medium text-foreground">This is the model barcode of {result.product?.name}</p>
              <p className="text-sm text-muted-foreground">
                Every box of this model has it. Scan the label marked S/N or Serial instead.
                {result.product && ` ${result.product.currentStock} in stock.`}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {result?.kind === 'NONE' && (
        <Card>
          <CardContent className="flex items-start gap-3 p-4 sm:p-6">
            <SearchX className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
            <div className="space-y-1">
              <p className="font-medium text-foreground">No unit with serial {result.code}</p>
              <p className="text-sm text-muted-foreground">
                It was never added. Serials are added when a purchase arrives, when an order is packed, or with Add
                serials on the purchase or serial units page.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {recent.length > 0 && (
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="size-4" /> Recent scans
            </CardTitle>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                writeRecent([]);
              }}
            >
              Clear
            </Button>
          </CardHeader>
          <CardContent className="p-0 sm:p-0">
            <ul className="divide-y divide-border border-t border-border">
              {recent.map((entry) => (
                <li key={`${entry.code}-${entry.at}`}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-muted/50 sm:px-6"
                    onClick={() => (entry.href ? router.push(entry.href) : lookup(entry.code))}
                  >
                    <span className="min-w-0">
                      <span className="block font-mono text-sm text-foreground">{entry.code}</span>
                      <span className="block truncate text-xs text-muted-foreground">{entry.label}</span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {new Date(entry.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
