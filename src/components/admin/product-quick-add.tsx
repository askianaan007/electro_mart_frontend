'use client';

import { useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import { Barcode, Camera, CornerDownLeft, Loader2, Package, ScanLine, SearchX, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { HighlightedSerial } from '@/components/scan/highlighted-serial';
import { UnitStatusBadge } from '@/components/scan/unit-status-badge';
import { productSearchText } from '@/components/admin/product-line-parts';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useProductUnits } from '@/hooks/use-product-units';
import type { Product, SerialSuggestions } from '@/lib/api/types';
import { serialKey } from '@/lib/serial';
import { cn, formatCurrency } from '@/lib/utils';

type SuggestedUnit = SerialSuggestions['units'][number];
type Option = { kind: 'product'; product: Product } | { kind: 'unit'; unit: SuggestedUnit; product?: Product };

const compact = (text: string) => text.replace(/\s+/g, '').toUpperCase();

/**
 * Products that match what was typed: every word must appear somewhere in the
 * name, code, brand, model, SKU or barcode. An exact code comes first, then
 * names and codes that start with it.
 */
function matchProducts(products: Product[], text: string) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const key = compact(text);
  const rank = (p: Product) => {
    const codes = [p.productCode, p.barcode, p.sku].filter(Boolean).map((c) => compact(c as string));
    if (codes.includes(key)) return 0;
    if (codes.some((c) => c.startsWith(key)) || p.name.toLowerCase().startsWith(words[0])) return 1;
    return 2;
  };
  return products
    .filter((p) => {
      const hay = productSearchText(p).toLowerCase();
      const hayCompact = compact(hay);
      return words.every((w) => hay.includes(w)) || hayCompact.includes(key);
    })
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
    .slice(0, 6);
}

/**
 * One box to add products: type part of a name, code, barcode or serial and pick
 * a suggestion, or scan and press Enter. Serials match on any part, capitals and
 * spaces ignored.
 */
export function ProductQuickAdd({
  products,
  loading,
  takenSerials,
  busy,
  onProduct,
  onUnit,
  onCode,
  onCamera,
}: {
  products: Product[];
  loading?: boolean;
  /** Serials already on this order, shown as added. */
  takenSerials: string[];
  /** A full code is being looked up. */
  busy?: boolean;
  onProduct: (product: Product) => void;
  onUnit: (unit: SuggestedUnit, product: Product) => void;
  /** Enter with nothing picked: look the whole code up, as a scanner would. */
  onCode: (code: string) => void;
  onCamera: () => void;
}) {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  const [highlight, setHighlight] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const typed = useDebouncedValue(text.trim(), 150);
  const key = compact(text);
  const open = focused && key.length >= 1;

  const productMatches = useMemo(() => (open ? matchProducts(products, text) : []), [open, products, text]);
  // Only units that can be sold: a plain serial search fills up with sold units first.
  const typedKey = compact(typed);
  const serials = useProductUnits(
    { status: 'IN_STOCK', condition: 'GOOD', search: typed, limit: 20 },
    typedKey.length >= 3,
  );
  const fresh = !serials.isFetching && typed === text.trim();
  const taken = new Set(takenSerials.map(serialKey));
  const rank = (k: string) => (k === key ? 0 : k.startsWith(key) ? 1 : 2);
  const unitMatches: { unit: SuggestedUnit; product?: Product }[] =
    key.length >= 3
      ? (serials.data?.data ?? [])
          .filter((unit) => unit.serialKey.includes(key))
          .sort((a, b) => rank(a.serialKey) - rank(b.serialKey) || a.serialKey.localeCompare(b.serialKey))
          .slice(0, 8)
          .map((unit) => ({ unit, product: products.find((p) => p.id === unit.product.id) }))
      : [];

  const options: Option[] = [
    ...productMatches.map((product) => ({ kind: 'product' as const, product })),
    ...unitMatches.map(({ unit, product }) => ({ kind: 'unit' as const, unit, product })),
  ];
  const usable = (option: Option) =>
    option.kind === 'product' ||
    (!!option.product &&
      option.unit.status === 'IN_STOCK' &&
      option.unit.condition === 'GOOD' &&
      !taken.has(serialKey(option.unit.serialNumber)));
  const searchingSerials = key.length >= 3 && !fresh;

  function reset() {
    setText('');
    setHighlight(-1);
    inputRef.current?.focus();
  }

  function pick(option: Option | undefined) {
    if (!option || !usable(option)) return;
    if (option.kind === 'product') onProduct(option.product);
    else if (option.product) onUnit(option.unit, option.product);
    reset();
  }

  function submit() {
    if (highlight >= 0) return pick(options[highlight]);
    const usableOptions = options.filter(usable);
    // A typed full code goes through the same lookup as a scanner.
    const exactCode = productMatches.some((p) =>
      [p.productCode, p.barcode, p.sku].some((c) => c && compact(c) === key),
    );
    if (!exactCode && fresh && usableOptions.length === 1) return pick(usableOptions[0]);
    if (!text.trim()) return;
    onCode(text);
    reset();
  }

  return (
    <div className="relative">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <ScanLine className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            ref={inputRef}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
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
              } else if (e.key === 'Enter' || (e.key === 'Tab' && text.trim())) {
                e.preventDefault();
                submit();
              } else if (e.key === 'Escape') {
                setFocused(false);
              }
            }}
            placeholder="Product, code or serial"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="go"
            role="combobox"
            aria-expanded={open}
            aria-controls="product-quick-add"
            aria-autocomplete="list"
            className="h-12 w-full rounded-lg border border-input bg-card pl-9 pr-10 text-base shadow-xs outline-none transition-colors focus:border-primary focus:ring-[3px] focus:ring-primary/15 sm:text-sm"
          />
          {busy || loading ? (
            <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />
          ) : (
            text && (
              <button
                type="button"
                onClick={reset}
                aria-label="Clear"
                className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted"
              >
                <X className="size-4" />
              </button>
            )
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          className="h-12 shrink-0"
          onClick={onCamera}
          aria-label="Scan with camera"
        >
          <Camera />
          <span className="hidden sm:inline">Camera</span>
        </Button>
      </div>

      {open && (
        <div
          id="product-quick-add"
          role="listbox"
          className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-[min(60vh,28rem)] overflow-y-auto rounded-xl border border-border bg-popover shadow-lg"
        >
          {productMatches.length > 0 && <GroupLabel>Products</GroupLabel>}
          {productMatches.map((product, i) => (
            <Row
              key={product.id}
              active={highlight === i}
              onHover={() => setHighlight(i)}
              onPick={() => pick(options[i])}
            >
              <Thumb product={product} />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 text-sm font-medium text-foreground">{product.name}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  Code <span className="font-mono">{product.productCode}</span>
                  {product.brand && ` · ${product.brand}`}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-sm font-semibold tabular-nums text-foreground">
                  {formatCurrency(product.wholesalePrice)}
                </span>
                <span
                  className={cn(
                    'block text-[11px] tabular-nums',
                    product.currentStock <= 0 ? 'font-medium text-destructive' : 'text-success',
                  )}
                >
                  {product.currentStock <= 0 ? 'Out of stock' : `${product.currentStock} in stock`}
                </span>
              </span>
            </Row>
          ))}

          {unitMatches.length > 0 && (
            <GroupLabel className={productMatches.length > 0 ? 'border-t border-border' : undefined}>
              In-stock serials
            </GroupLabel>
          )}
          {unitMatches.map(({ unit, product }, j) => {
            const i = productMatches.length + j;
            const option = options[i];
            const already = taken.has(serialKey(unit.serialNumber));
            const ok = usable(option);
            return (
              <Row
                key={unit.id}
                active={highlight === i}
                disabled={!ok}
                onHover={() => setHighlight(i)}
                onPick={() => pick(option)}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted">
                  <Barcode className="size-4 text-muted-foreground" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-sm text-foreground">
                    <HighlightedSerial serial={unit.serialNumber} search={key} />
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {already
                      ? 'Already on this order'
                      : !product
                        ? `${unit.product.name} · not for sale`
                        : unit.product.name}
                  </span>
                </span>
                <UnitStatusBadge status={unit.status} condition={unit.condition} />
              </Row>
            );
          })}

          {options.length === 0 && (
            <div className="flex items-center gap-2 px-3 py-4 text-sm text-muted-foreground">
              {searchingSerials ? (
                <>
                  <Loader2 className="size-4 animate-spin" /> Searching serials
                </>
              ) : (
                <>
                  <SearchX className="size-4" /> No product or in-stock serial matches {text.trim()}
                </>
              )}
            </div>
          )}
          <p className="hidden items-center gap-1 border-t border-border px-3 py-2 text-[11px] text-muted-foreground sm:flex">
            Arrow keys to move, <CornerDownLeft className="size-3" /> Enter to add
          </p>
        </div>
      )}
    </div>
  );
}

function GroupLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        'px-3 pb-1 pt-2.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground',
        className,
      )}
    >
      {children}
    </p>
  );
}

function Row({
  active,
  disabled,
  onHover,
  onPick,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onHover: () => void;
  onPick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      aria-disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onMouseEnter={onHover}
      onClick={onPick}
      className={cn(
        'flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors',
        disabled ? 'cursor-not-allowed opacity-55' : active ? 'bg-primary/[0.07]' : 'hover:bg-muted/60',
      )}
    >
      {children}
    </button>
  );
}

export function Thumb({ product, className }: { product?: Product; className?: string }) {
  const src = product?.images?.[0]?.url ?? product?.imageUrl;
  return (
    <span
      className={cn(
        'relative grid size-9 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-muted',
        className,
      )}
    >
      {src ? (
        <Image src={src} alt="" fill sizes="48px" className="object-cover" unoptimized />
      ) : (
        <Package className="size-4 text-muted-foreground" />
      )}
    </span>
  );
}
