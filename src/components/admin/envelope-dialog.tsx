'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Download, FileCheck2, Mail, Minus, Plus, Printer, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  ENVELOPES,
  buildEnvelopePdf,
  layoutEnvelope,
  loadEnvelopeLogo,
  type EnvelopeLogo,
  type EnvelopeSize,
  type Receiver,
} from '@/lib/envelope-pdf';
import { cn } from '@/lib/utils';

const SIZES: EnvelopeSize[] = ['DL', 'C5', 'COM10', 'MONARCH'];
const SIZE_SHORT: Record<EnvelopeSize, string> = { DL: 'DL', C5: 'C5', COM10: '#10', MONARCH: 'Monarch' };
const FONT: Record<string, { weight: number; style: string }> = {
  F1: { weight: 400, style: 'normal' },
  F2: { weight: 700, style: 'normal' },
  F3: { weight: 400, style: 'italic' },
};

/**
 * Makes the shop's envelope for a customer, the same layout the Brother
 * DCP-T230 envelope script prints: logo and shop details top left, the
 * customer bottom right. Opens a PDF to print, or downloads it.
 */
export function EnvelopeDialog({
  open,
  onOpenChange,
  receiver,
  fileName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  receiver: Receiver;
  /** Without .pdf. */
  fileName: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Envelope" className="max-w-2xl" mobileFullScreen>
        {open && (
          <EnvelopeBody key={fileName} receiver={receiver} fileName={fileName} onClose={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EnvelopeBody({ receiver, fileName, onClose }: { receiver: Receiver; fileName: string; onClose: () => void }) {
  const [name, setName] = useState(receiver.name);
  const [address, setAddress] = useState(receiver.address.join('\n'));
  const [phone, setPhone] = useState(receiver.phone ?? '');
  const [size, setSize] = useState<EnvelopeSize>('DL');
  const [copies, setCopies] = useState(1);
  const [turn, setTurn] = useState(false);
  const [logo, setLogo] = useState<EnvelopeLogo | null>(null);
  const [busy, setBusy] = useState<'print' | 'download' | 'test' | null>(null);

  useEffect(() => {
    let live = true;
    loadEnvelopeLogo()
      .then((l) => live && setLogo(l))
      .catch(() => toast.error("Couldn't load the logo"));
    return () => {
      live = false;
    };
  }, []);

  const current: Receiver = {
    name: name.trim(),
    address: address
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean),
    phone: phone.trim(),
  };
  const env = ENVELOPES[size];
  const layout = logo ? layoutEnvelope(size, current, logo) : null;

  async function make(action: 'print' | 'download' | 'test') {
    if (!logo || !current.name) return;
    setBusy(action);
    // Open the tab now, while the click still counts, so it isn't blocked as a popup.
    const tab = action === 'download' ? null : window.open('', '_blank');
    try {
      const blob = buildEnvelopePdf(size, current, logo, {
        copies: action === 'test' ? 1 : copies,
        rotate: turn ? 270 : 90,
        test: action === 'test',
      });
      const url = URL.createObjectURL(blob);
      if (action === 'download' || !tab) {
        const a = document.createElement('a');
        a.href = url;
        a.download = `${fileName}${action === 'test' ? '-a4-test' : ''}.pdf`;
        a.click();
        if (action !== 'download') toast.message('Pop-ups are blocked, so the PDF was downloaded instead');
      } else {
        tab.location.href = url;
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      tab?.close();
      toast.error("Couldn't make the envelope, try again");
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="inline-flex items-center gap-2">
          <Mail className="size-4" /> Envelope
        </DialogTitle>
        <DialogDescription>The shop&apos;s envelope for this customer, ready for the Brother printer</DialogDescription>
      </DialogHeader>

      {/* Preview, the same layout as the PDF. */}
      <div className="rounded-xl border border-border bg-muted/40 p-3">
        <svg
          viewBox={`0 0 ${env.w} ${env.h}`}
          className="w-full rounded-md bg-white shadow-sm ring-1 ring-black/5"
          role="img"
          aria-label={`Envelope preview, ${env.label}`}
        >
          {layout?.items.map((it, i) =>
            it.kind === 'logo' ? (
              logo && <image key={i} href={logo.dataUrl} x={it.x} y={env.h - it.y - it.h} width={it.w} height={it.h} />
            ) : it.kind === 'line' ? (
              <line
                key={i}
                x1={it.x1}
                y1={env.h - it.y1}
                x2={it.x2}
                y2={env.h - it.y2}
                stroke="#000"
                strokeWidth={it.width}
              />
            ) : (
              <text
                key={i}
                x={it.x}
                y={env.h - it.y}
                fontSize={it.size}
                fontFamily="Helvetica, Arial, sans-serif"
                fontWeight={FONT[it.font].weight}
                fontStyle={FONT[it.font].style}
                fill="#000"
              >
                {it.text}
              </text>
            ),
          )}
        </svg>
        <p className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>{env.label}</span>
          {layout?.clipped && <span className="font-medium text-warning-foreground">Long address, it may be cut</span>}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="env-name">To</Label>
          <Input id="env-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Customer name" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="env-address">Address, one line each</Label>
          <Textarea
            id="env-address"
            rows={3}
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder={'No 12, Main Street\nKalmunai'}
          />
        </div>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="env-phone">Phone</Label>
            <Input id="env-phone" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
          </div>
          <div className="space-y-1.5">
            <Label>Copies</Label>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-9"
                aria-label="One less"
                disabled={copies <= 1}
                onClick={() => setCopies((c) => Math.max(1, c - 1))}
              >
                <Minus />
              </Button>
              <span className="w-10 text-center text-sm font-semibold tabular-nums">{copies}</span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="size-9"
                aria-label="One more"
                disabled={copies >= 20}
                onClick={() => setCopies((c) => Math.min(20, c + 1))}
              >
                <Plus />
              </Button>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label>Envelope size</Label>
        <div role="radiogroup" aria-label="Envelope size" className="grid grid-cols-4 gap-1 rounded-xl bg-muted p-1">
          {SIZES.map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={size === s}
              title={`${ENVELOPES[s].label}, ${ENVELOPES[s].note}`}
              onClick={() => setSize(s)}
              className={cn(
                'rounded-lg px-2 py-1.5 text-sm font-medium transition-colors',
                size === s ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {SIZE_SHORT[s]}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">{env.note}</p>
      </div>

      <label className="flex items-center justify-between gap-3 rounded-xl border border-border px-3 py-2.5">
        <span className="min-w-0">
          <span className="flex items-center gap-1.5 text-sm font-medium">
            <RotateCw className="size-3.5" /> Turn the other way
          </span>
          <span className="block text-xs text-muted-foreground">Use this if the envelope prints upside down</span>
        </span>
        <Switch checked={turn} onCheckedChange={setTurn} />
      </label>

      <p className="rounded-xl bg-primary/5 px-3 py-2 text-xs text-muted-foreground">
        Load the envelope print side down with the flap closed. In the print dialog pick the Brother DCP-T230, paper
        size Envelope {SIZE_SHORT[size]}, media type Envelopes, and scale 100%.
      </p>

      <DialogFooter className="sticky bottom-0 -mx-5 -mb-5 border-t border-border bg-card px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 max-sm:flex-col-reverse sm:static sm:mx-0 sm:mb-0 sm:border-0 sm:p-0">
        <Button type="button" variant="ghost" onClick={onClose}>
          Close
        </Button>
        <Button
          type="button"
          variant="outline"
          loading={busy === 'test'}
          disabled={!logo || !current.name || !!busy}
          onClick={() => make('test')}
          title="Print the layout on plain A4 to check it first"
        >
          {busy !== 'test' && <FileCheck2 />}
          Test on A4
        </Button>
        <Button
          type="button"
          variant="outline"
          loading={busy === 'download'}
          disabled={!logo || !current.name || !!busy}
          onClick={() => make('download')}
        >
          {busy !== 'download' && <Download />}
          PDF
        </Button>
        <Button
          type="button"
          loading={busy === 'print'}
          disabled={!logo || !current.name || !!busy}
          onClick={() => make('print')}
        >
          {busy !== 'print' && <Printer />}
          Print envelope{copies > 1 ? `s (${copies})` : ''}
        </Button>
      </DialogFooter>
    </>
  );
}
