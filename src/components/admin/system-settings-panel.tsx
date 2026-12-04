"use client";

import React, { useEffect, useState } from "react";
import { Bell, Building2, Play, QrCode, Save, Send } from "lucide-react";
import { Button, Card, Field, Input, Select } from "@/components/ui/primitives";

export function SystemSettingsPanel() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [branding, setBranding] = useState({
    companyName: "PT Infrastruktur Internal",
    divisionName: "Divisi IT Infrastructure & Operations",
    address: "Data Center Pusat",
    preparedBy: "Infra Engineer",
    reviewedBy: "IT Infrastructure Lead",
    approvedBy: "Head of IT",
  });

  const [notif, setNotif] = useState({
    webhookEnabled: false,
    webhookType: "TELEGRAM" as "SLACK" | "TEAMS" | "TELEGRAM" | "GENERIC",
    webhookUrl: "",
    telegramChatId: "",
    smtpEnabled: false,
    smtpHost: "",
    smtpPort: "587",
    smtpSecure: false,
    smtpUser: "",
    smtpPass: "",
    smtpFrom: "",
    smtpTo: "",
  });

  const [labelCfg, setLabelCfg] = useState({
    assetTagPrefix: "AST",
    requirePasswordByDefault: true,
    globalLabelPassword: "",
  });

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/v1/settings");
        if (!res.ok) return;
        const json = await res.json();
        const b = json.data.company_branding;
        if (b) {
          setBranding({
            companyName: b.companyName || "",
            divisionName: b.divisionName || "",
            address: b.address || "",
            preparedBy: b.signers?.preparedBy || "",
            reviewedBy: b.signers?.reviewedBy || "",
            approvedBy: b.signers?.approvedBy || "",
          });
        }
        const n = json.data.notifications;
        if (n) {
          setNotif({
            webhookEnabled: Boolean(n.webhookEnabled),
            webhookType: n.webhookType || "TELEGRAM",
            webhookUrl: n.webhookUrl || "",
            telegramChatId: n.telegramChatId || "",
            smtpEnabled: Boolean(n.smtpEnabled),
            smtpHost: n.smtpHost || "",
            smtpPort: String(n.smtpPort || 587),
            smtpSecure: Boolean(n.smtpSecure),
            smtpUser: n.smtpUser || "",
            smtpPass: n.smtpPass || "",
            smtpFrom: n.smtpFrom || "",
            smtpTo: n.smtpTo || "",
          });
        }
        const l = json.data.asset_label_settings;
        if (l) {
          setLabelCfg({
            assetTagPrefix: l.assetTagPrefix || "AST",
            requirePasswordByDefault: l.requirePasswordByDefault ?? true,
            globalLabelPassword: l.globalLabelPassword || "",
          });
        }
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  async function saveAll(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/v1/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          company_branding: {
            companyName: branding.companyName,
            divisionName: branding.divisionName,
            address: branding.address,
            signers: {
              preparedBy: branding.preparedBy,
              reviewedBy: branding.reviewedBy,
              approvedBy: branding.approvedBy,
            },
          },
          notifications: {
            ...notif,
            smtpPort: Number(notif.smtpPort) || 587,
          },
          asset_label_settings: {
            assetTagPrefix: labelCfg.assetTagPrefix,
            requirePasswordByDefault: labelCfg.requirePasswordByDefault,
            globalLabelPassword: labelCfg.globalLabelPassword,
          },
        }),
      });
      const json = await res.json();
      setStatusMsg(
        res.ok
          ? "Pengaturan Branding & Notifikasi berhasil disimpan."
          : json.error?.message || "Gagal menyimpan pengaturan."
      );
    } finally {
      setSaving(false);
    }
  }

  async function runAlertNow() {
    setStatusMsg("Menjalankan evaluasi alert...");
    const res = await fetch("/api/v1/settings/alerts/run", { method: "POST" });
    const json = await res.json();
    setStatusMsg(
      res.ok
        ? `Evaluasi selesai: ${json.data.alertsUpserted} alert aktif diperbarui.`
        : json.error?.message || "Gagal menjalankan evaluasi alert."
    );
  }

  async function sendTest() {
    setStatusMsg("Mengirim pesan uji coba...");
    const res = await fetch("/api/v1/settings/notifications/test", { method: "POST" });
    const json = await res.json();
    if (!res.ok) {
      setStatusMsg(json.error?.message || "Gagal mengirim test notifikasi.");
      return;
    }
    const d = json.data;
    setStatusMsg(
      `Test selesai — Webhook: ${d.webhookSent ? "OK" : "-"}, SMTP: ${d.smtpSent ? "OK" : "-"}${d.errors?.length ? ` (${d.errors.join(", ")})` : ""}`
    );
  }

  if (loading) return null;

  return (
    <form onSubmit={saveAll} className="space-y-5">
      <Card className="p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-slate-700 dark:text-slate-300" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Company Branding &amp; Blok Tanda Tangan Report PDF
          </h2>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Nama Perusahaan">
            <Input value={branding.companyName} onChange={(e) => setBranding({ ...branding, companyName: e.target.value })} />
          </Field>
          <Field label="Divisi / Departemen">
            <Input value={branding.divisionName} onChange={(e) => setBranding({ ...branding, divisionName: e.target.value })} />
          </Field>
          <Field label="Alamat / Lokasi">
            <Input value={branding.address} onChange={(e) => setBranding({ ...branding, address: e.target.value })} />
          </Field>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Disusun Oleh (Default)">
            <Input value={branding.preparedBy} onChange={(e) => setBranding({ ...branding, preparedBy: e.target.value })} />
          </Field>
          <Field label="Diperiksa Oleh (Default)">
            <Input value={branding.reviewedBy} onChange={(e) => setBranding({ ...branding, reviewedBy: e.target.value })} />
          </Field>
          <Field label="Disetujui Oleh (Default)">
            <Input value={branding.approvedBy} onChange={(e) => setBranding({ ...branding, approvedBy: e.target.value })} />
          </Field>
        </div>
      </Card>

      <Card className="p-5 space-y-4">
        <div className="flex items-center gap-2">
          <QrCode className="h-4 w-4 text-slate-700 dark:text-slate-300" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Pengaturan Asset Tag &amp; Label QR / Barcode
          </h2>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label="Prefix Custom Asset Tag (2–10 huruf/angka)">
            <Input
              value={labelCfg.assetTagPrefix}
              onChange={(e) =>
                setLabelCfg({
                  ...labelCfg,
                  assetTagPrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10),
                })
              }
              placeholder="PPU"
              className="font-mono-code"
            />
          </Field>
          <Field label="Global Password Akses Label (Scan QR / Barcode)">
            <Input
              type="password"
              value={labelCfg.globalLabelPassword}
              onChange={(e) => setLabelCfg({ ...labelCfg, globalLabelPassword: e.target.value })}
              placeholder="Min 4 karakter (di-hash Argon2id)"
            />
          </Field>
          <div className="flex items-end pb-1.5">
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={labelCfg.requirePasswordByDefault}
                onChange={(e) =>
                  setLabelCfg({ ...labelCfg, requirePasswordByDefault: e.target.checked })
                }
              />
              Wajibkan password saat scan label baru
            </label>
          </div>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Contoh hasil auto-generate:{" "}
          <span className="font-mono-code font-semibold">
            {labelCfg.assetTagPrefix || "AST"}-SRV-{new Date().getFullYear()}-0001
          </span>
          ,{" "}
          <span className="font-mono-code font-semibold">
            {labelCfg.assetTagPrefix || "AST"}-RAM-{new Date().getFullYear()}-0001
          </span>
          ,{" "}
          <span className="font-mono-code font-semibold">
            {labelCfg.assetTagPrefix || "AST"}-SSD-{new Date().getFullYear()}-0001
          </span>
          . Password label juga dapat di-override per aset.
        </p>
      </Card>

      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-slate-700 dark:text-slate-300" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Notifikasi Eksternal (Webhook &amp; Email SMTP) &amp; Alert Scheduler
            </h2>
          </div>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={runAlertNow}>
              <Play className="h-3.5 w-3.5" /> Jalankan Cek Alert
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={sendTest}>
              <Send className="h-3.5 w-3.5" /> Test Notifikasi
            </Button>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3 rounded-lg border border-slate-200 p-3.5">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <input
                type="checkbox"
                checked={notif.webhookEnabled}
                onChange={(e) => setNotif({ ...notif, webhookEnabled: e.target.checked })}
              />
              Aktifkan Webhook (Telegram / Slack / Teams)
            </label>
            <Field label="Platform Webhook">
              <Select
                value={notif.webhookType}
                onChange={(e) =>
                  setNotif({
                    ...notif,
                    webhookType: e.target.value as "SLACK" | "TEAMS" | "TELEGRAM" | "GENERIC",
                  })
                }
              >
                <option value="TELEGRAM">Telegram Bot API</option>
                <option value="SLACK">Slack Incoming Webhook</option>
                <option value="TEAMS">Microsoft Teams Webhook</option>
                <option value="GENERIC">Generic JSON Webhook</option>
              </Select>
            </Field>
            <Field label="Webhook URL">
              <Input value={notif.webhookUrl} onChange={(e) => setNotif({ ...notif, webhookUrl: e.target.value })} placeholder="https://api.telegram.org/bot.../sendMessage" />
            </Field>
            {notif.webhookType === "TELEGRAM" && (
              <Field label="Telegram Chat ID">
                <Input value={notif.telegramChatId} onChange={(e) => setNotif({ ...notif, telegramChatId: e.target.value })} placeholder="-1001234567890" />
              </Field>
            )}
          </div>

          <div className="space-y-3 rounded-lg border border-slate-200 p-3.5">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <input
                type="checkbox"
                checked={notif.smtpEnabled}
                onChange={(e) => setNotif({ ...notif, smtpEnabled: e.target.checked })}
              />
              Aktifkan Email SMTP Internal
            </label>
            <div className="grid grid-cols-3 gap-2">
              <div className="col-span-2">
                <Field label="SMTP Host">
                  <Input value={notif.smtpHost} onChange={(e) => setNotif({ ...notif, smtpHost: e.target.value })} placeholder="smtp.corp.local" />
                </Field>
              </div>
              <Field label="Port">
                <Input type="number" value={notif.smtpPort} onChange={(e) => setNotif({ ...notif, smtpPort: e.target.value })} />
              </Field>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Field label="SMTP User">
                <Input value={notif.smtpUser} onChange={(e) => setNotif({ ...notif, smtpUser: e.target.value })} />
              </Field>
              <Field label="SMTP Password">
                <Input type="password" value={notif.smtpPass} onChange={(e) => setNotif({ ...notif, smtpPass: e.target.value })} />
              </Field>
            </div>
            <Field label="Email Tujuan (pisahkan koma)">
              <Input value={notif.smtpTo} onChange={(e) => setNotif({ ...notif, smtpTo: e.target.value })} placeholder="infra-team@corp.local" />
            </Field>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">{statusMsg || ""}</span>
          <Button type="submit" disabled={saving}>
            <Save className="h-3.5 w-3.5" /> {saving ? "Menyimpan..." : "Simpan Pengaturan Sistem"}
          </Button>
        </div>
      </Card>
    </form>
  );
}
