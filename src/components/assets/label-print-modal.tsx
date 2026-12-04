"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Lock, Printer } from "lucide-react";
import { renderCode128Svg } from "@/lib/assets/code128";
import { Button, Modal } from "@/components/ui/primitives";

export interface LabelPrintableAsset {
  id: string;
  assetTag: string;
  name: string;
  category: string;
  siteCode?: string | null;
  rackCode?: string | null;
  uStart?: number | null;
  serialNumber?: string | null;
}

interface RenderedLabel extends LabelPrintableAsset {
  qrDataUrl: string;
  barcodeSvg: string;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function LabelPrintModal({
  open,
  onClose,
  items,
  companyName,
}: {
  open: boolean;
  onClose: () => void;
  items: LabelPrintableAsset[];
  companyName: string;
}) {
  const [rendered, setRendered] = useState<RenderedLabel[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || items.length === 0) {
      setRendered([]);
      return;
    }
    let active = true;
    async function buildLabels() {
      setLoading(true);
      try {
        const origin = typeof window !== "undefined" ? window.location.origin : "";
        const next: RenderedLabel[] = [];
        for (const item of items) {
          const scanUrl = `${origin}/scan/${encodeURIComponent(item.assetTag)}`;
          const qrDataUrl = await QRCode.toDataURL(scanUrl, {
            width: 140,
            margin: 1,
            errorCorrectionLevel: "M",
          });
          const barcodeSvg = renderCode128Svg(item.assetTag, { height: 34, barWidth: 1.3 });
          next.push({ ...item, qrDataUrl, barcodeSvg });
        }
        if (active) setRendered(next);
      } finally {
        if (active) setLoading(false);
      }
    }
    buildLabels();
    return () => {
      active = false;
    };
  }, [open, items]);

  function handlePrintA4() {
    if (rendered.length === 0) return;
    const win = window.open("", "_blank", "width=900,height=1000");
    if (!win) return;

    const cardsHtml = rendered
      .map((item) => {
        const loc = [item.siteCode, item.rackCode, item.uStart ? `U${item.uStart}` : null]
          .filter(Boolean)
          .join(" / ");
        return `
          <div class="label-card">
            <div class="label-top">
              <div class="label-meta">
                <div class="company">${escapeHtml(companyName)} • ${escapeHtml(item.category.replace("COMPONENT_", "").replaceAll("_", " "))}</div>
                <div class="tag">${escapeHtml(item.assetTag)}</div>
                <div class="name">${escapeHtml(item.name)}</div>
                <div class="sub">${escapeHtml(loc || "IT Infrastructure")}${item.serialNumber ? ` • SN: ${escapeHtml(item.serialNumber)}` : ""}</div>
                <div class="lock-note">Password Protected QR &amp; Barcode</div>
              </div>
              <img class="qr" src="${item.qrDataUrl}" alt="QR ${escapeHtml(item.assetTag)}" />
            </div>
            <div class="barcode-wrap">${item.barcodeSvg}</div>
          </div>
        `;
      })
      .join("");

    win.document.write(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <title>Cetak Label Aset A4 — ${escapeHtml(companyName)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Arial, Helvetica, sans-serif; background: #fff; color: #0f172a; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6mm; }
    .label-card {
      border: 1px dashed #64748b;
      border-radius: 4px;
      padding: 4mm;
      break-inside: avoid;
      page-break-inside: avoid;
      background: #fff;
    }
    .label-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 3mm; }
    .label-meta { flex: 1; min-width: 0; }
    .company { font-size: 7pt; font-weight: 700; text-transform: uppercase; color: #475569; letter-spacing: 0.04em; }
    .tag { font-family: monospace; font-size: 12pt; font-weight: 800; margin-top: 1mm; color: #0f172a; }
    .name { font-size: 9pt; font-weight: 600; margin-top: 0.5mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .sub { font-size: 7.5pt; color: #475569; margin-top: 0.5mm; font-family: monospace; }
    .lock-note { font-size: 6.5pt; color: #b45309; margin-top: 1.5mm; font-weight: 600; }
    .qr { width: 22mm; height: 22mm; border: 1px solid #e2e8f0; padding: 1mm; background: #fff; }
    .barcode-wrap { margin-top: 2mm; padding-top: 1.5mm; border-top: 1px solid #e2e8f0; }
  </style>
</head>
<body>
  <div class="grid">${cardsHtml}</div>
  <script>window.onload = function() { window.print(); };</script>
</body>
</html>`);
    win.document.close();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Cetak Label Aset — Lembar A4 (${items.length} Label)`}
      description="Format siap cetak ke printer A4 biasa (2 kolom × 5 baris per halaman, lengkap dengan garis potong putus-putus, QR Code, dan Barcode Code128)."
      maxWidth="max-w-4xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
          <span className="flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            Password tidak pernah tercetak di stiker. Scan QR maupun Barcode wajib verifikasi Password Label.
          </span>
          <Button size="sm" onClick={handlePrintA4} disabled={loading || rendered.length === 0}>
            <Printer className="h-3.5 w-3.5" aria-hidden="true" /> Cetak / Save PDF A4
          </Button>
        </div>

        {loading ? (
          <p className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
            Menghasilkan QR Code &amp; Barcode Code128...
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[60vh] overflow-y-auto pr-1">
            {rendered.map((item) => (
              <div
                key={item.id}
                className="rounded-lg border border-dashed border-slate-400 bg-white p-3 text-slate-900"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      {companyName} • {item.category.replace("COMPONENT_", "").replaceAll("_", " ")}
                    </div>
                    <div className="mt-0.5 font-mono-code text-sm font-extrabold text-slate-900">
                      {item.assetTag}
                    </div>
                    <div className="truncate text-xs font-semibold text-slate-800">{item.name}</div>
                    <div className="mt-0.5 font-mono-code text-[10px] text-slate-600">
                      {[item.siteCode, item.rackCode, item.uStart ? `U${item.uStart}` : null]
                        .filter(Boolean)
                        .join(" / ") || "IT Infrastructure"}
                    </div>
                  </div>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.qrDataUrl}
                    alt={`QR ${item.assetTag}`}
                    className="h-16 w-16 shrink-0 rounded border border-slate-200 bg-white p-0.5"
                  />
                </div>
                <div
                  className="mt-2 border-t border-slate-200 pt-1.5"
                  dangerouslySetInnerHTML={{ __html: item.barcodeSvg }}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
