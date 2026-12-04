"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Cpu, KeyRound, Lock, QrCode, Server, ShieldCheck } from "lucide-react";
import { formatDateId } from "@/lib/utils";
import { Badge, Button, Card, Field, Input, StatusBadge } from "@/components/ui/primitives";

interface ScannedAsset {
  id: string;
  assetTag: string;
  name: string;
  hostname: string | null;
  category: string;
  status: string;
  environment: string;
  vendor: string | null;
  model: string | null;
  serialNumber: string | null;
  uStart: number | null;
  uHeight: number | null;
  warrantyExpiry: string | null;
  eolDate: string | null;
  picName: string | null;
  componentSpec: Record<string, unknown> | null;
  site: { code: string; name: string } | null;
  rack: { code: string; name: string } | null;
  parentAsset: { id: string; assetTag: string; name: string } | null;
  components: Array<{
    id: string;
    assetTag: string;
    name: string;
    category: string;
    status: string;
    vendor: string | null;
    model: string | null;
    serialNumber: string | null;
    componentSpec: Record<string, unknown> | null;
  }>;
  physicalServer: {
    cpuCoresTotal: number | null;
    ramTotalGb: number | null;
    storageTotalGb: number | null;
    hypervisorType: string | null;
    mgmtInterface: string | null;
  } | null;
  ipAllocations: Array<{
    id: string;
    ipAddress: string;
    role: string;
    interfaceName: string | null;
    subnet: { cidr: string };
  }>;
  licenses: Array<{
    id: string;
    name: string;
    vendor: string;
    category: string;
    version: string | null;
    expiryDate: string | null;
  }>;
  applications: Array<{ id: string; code: string; name: string; criticality: string }>;
  credentialsCount: number;
  isAuthenticatedSession: boolean;
}

export function ScanAssetClient({ initialTag = "" }: { initialTag?: string }) {
  const [assetTag, setAssetTag] = useState(initialTag);
  const [labelPassword, setLabelPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [asset, setAsset] = useState<ScannedAsset | null>(null);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/scan/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assetTag: assetTag.trim(),
          labelPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || "Verifikasi gagal.");
        return;
      }
      setAsset(json.data);
      setLabelPassword("");
    } catch {
      setError("Gagal terhubung ke server IMS.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 px-4 py-8 dark:bg-slate-950">
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
              <QrCode className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 dark:text-slate-100">
                IMS Asset Tag Scanner (QR &amp; Barcode)
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Akses terproteksi password ganda — tercatat di Immutable Audit Log.
              </p>
            </div>
          </div>
          <Link
            href="/assets"
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:underline dark:text-slate-300"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" /> Console IMS
          </Link>
        </div>

        {!asset ? (
          <Card className="p-6 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <Lock className="h-4 w-4 text-amber-600" aria-hidden="true" />
              Verifikasi Asset Tag &amp; Password Label
            </div>
            <form onSubmit={handleVerify} className="space-y-4">
              <Field label="Asset Tag (Scan Barcode Handheld atau Ketik Manual)" required>
                <Input
                  required
                  autoFocus={!initialTag}
                  value={assetTag}
                  onChange={(e) => setAssetTag(e.target.value)}
                  placeholder="Mis. PPU-SRV-2026-0001"
                  className="font-mono-code"
                />
              </Field>
              <Field label="Password Akses Label (QR / Barcode)" required>
                <Input
                  type="password"
                  required
                  autoFocus={Boolean(initialTag)}
                  value={labelPassword}
                  onChange={(e) => setLabelPassword(e.target.value)}
                  placeholder="Masukkan password akses label"
                />
              </Field>
              {error && (
                <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
                  {error}
                </div>
              )}
              <Button type="submit" disabled={loading} className="w-full">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                {loading ? "Memverifikasi..." : "Buka Detail Aset"}
              </Button>
            </form>
          </Card>
        ) : (
          <Card className="p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4 dark:border-slate-800">
              <div>
                <div className="font-mono-code text-xs font-bold text-slate-500 dark:text-slate-400">
                  {asset.assetTag}
                </div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Server className="h-4 w-4" aria-hidden="true" /> {asset.name}
                </h2>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  <Badge tone="neutral">{asset.category.replaceAll("_", " ")}</Badge>
                  <StatusBadge status={asset.status} />
                  <StatusBadge status={asset.environment} />
                </div>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setAsset(null);
                  setAssetTag("");
                }}
              >
                Scan Aset Lain
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs dark:border-slate-800 dark:bg-slate-800/60">
              <div><span className="text-slate-500 dark:text-slate-400">Hostname:</span> <strong className="font-mono-code text-slate-900 dark:text-slate-100">{asset.hostname || "—"}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">Serial Number:</span> <strong className="font-mono-code text-slate-900 dark:text-slate-100">{asset.serialNumber || "—"}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">Vendor / Model:</span> <strong className="text-slate-900 dark:text-slate-100">{[asset.vendor, asset.model].filter(Boolean).join(" ") || "—"}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">Lokasi / Rack:</span> <strong className="text-slate-900 dark:text-slate-100">{asset.site?.code || "—"}{asset.rack ? ` / ${asset.rack.code}${asset.uStart ? ` (U${asset.uStart}, ${asset.uHeight || 1}U)` : ""}` : ""}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">Garansi:</span> <strong className="text-slate-900 dark:text-slate-100">{formatDateId(asset.warrantyExpiry)}</strong></div>
              <div><span className="text-slate-500 dark:text-slate-400">PIC:</span> <strong className="text-slate-900 dark:text-slate-100">{asset.picName || "—"}</strong></div>
            </div>

            {asset.parentAsset && (
              <div className="rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
                Terpasang pada Parent Device:{" "}
                <strong className="font-mono-code">{asset.parentAsset.assetTag}</strong> — {asset.parentAsset.name}
              </div>
            )}

            {asset.components.length > 0 && (
              <div className="space-y-2 text-xs">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Cpu className="h-3.5 w-3.5" aria-hidden="true" /> Komponen Terpasang ({asset.components.length})
                </h3>
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-800">
                  {asset.components.map((c) => (
                    <div key={c.id} className="flex items-center justify-between px-3 py-2">
                      <div>
                        <span className="font-mono-code font-semibold text-slate-900 dark:text-slate-100">{c.assetTag}</span>
                        <span className="ml-2 text-slate-700 dark:text-slate-300">{c.name}</span>
                      </div>
                      <Badge tone="neutral">{c.category.replace("COMPONENT_", "")}</Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-slate-200 p-3 space-y-1 dark:border-slate-800">
                <div className="font-semibold text-slate-900 dark:text-slate-100">IP Allocations ({asset.ipAllocations.length})</div>
                {asset.ipAllocations.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">—</p>
                ) : (
                  asset.ipAllocations.map((ip) => (
                    <div key={ip.id} className="font-mono-code text-slate-700 dark:text-slate-300">
                      {ip.ipAddress} <span className="text-slate-500 dark:text-slate-400">({ip.role})</span>
                    </div>
                  ))
                )}
              </div>
              <div className="rounded-lg border border-slate-200 p-3 space-y-1 dark:border-slate-800">
                <div className="font-semibold text-slate-900 dark:text-slate-100">Software &amp; Lisensi ({asset.licenses.length})</div>
                {asset.licenses.length === 0 ? (
                  <p className="text-slate-500 dark:text-slate-400">—</p>
                ) : (
                  asset.licenses.map((l) => (
                    <div key={l.id} className="text-slate-700 dark:text-slate-300">
                      {l.name} {l.version ? `v${l.version}` : ""}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Level 2 Protection Callout for Credentials */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs dark:border-amber-800/60 dark:bg-amber-950/30">
              <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200">
                <KeyRound className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {asset.credentialsCount} Kredensial Vault tertaut (Proteksi Lapis 2: wajib login akun IMS + RBAC).
                </span>
              </div>
              <Link
                href={`/vault?q=${encodeURIComponent(asset.name)}`}
                className="font-semibold text-amber-950 underline dark:text-amber-100"
              >
                Buka Vault →
              </Link>
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
