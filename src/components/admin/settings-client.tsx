"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { Plus, ShieldCheck, UserCheck, UserX } from "lucide-react";
import { UserRole } from "@prisma/client";
import { authClient } from "@/lib/auth/client";
import { getRoleLabel } from "@/lib/auth/rbac";
import { formatDateTimeId } from "@/lib/utils";
import { Badge, Button, Card, Field, Input, Modal, Select, useToast } from "@/components/ui/primitives";
import { SystemSettingsPanel } from "@/components/admin/system-settings-panel";

export interface AdminUserRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string | null;
  isActive: boolean;
  twoFactorEnabled: boolean;
  lastLoginAt: string | null;
}

export function SettingsClient({
  currentUser,
  users,
  canManageUsers,
}: {
  currentUser: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    twoFactorEnabled: boolean;
  };
  users: AdminUserRow[];
  canManageUsers: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 2FA TOTP Setup State
  const [totpPassword, setTotpPassword] = useState("");
  const [totpQrDataUrl, setTotpQrDataUrl] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [totpCode, setTotpCode] = useState("");
  const [totpMsg, setTotpMsg] = useState<string | null>(null);

  const [userForm, setUserForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "INFRA_ENGINEER",
    department: "IT Infrastructure",
  });

  async function handleEnable2fa(e: React.FormEvent) {
    e.preventDefault();
    setTotpMsg(null);
    const res = await authClient.twoFactor.enable({ password: totpPassword });
    if (res.error || !res.data || !("totpURI" in res.data)) {
      setTotpMsg(res.error?.message || "Password salah atau gagal mengaktifkan 2FA.");
      return;
    }
    const qr = await QRCode.toDataURL(res.data.totpURI);
    setTotpQrDataUrl(qr);
    setBackupCodes(res.data.backupCodes || []);
    setTotpMsg("Scan QR code dengan Authenticator app, lalu masukkan 6 digit kode untuk konfirmasi.");
  }

  async function handleVerify2fa(e: React.FormEvent) {
    e.preventDefault();
    const res = await authClient.twoFactor.verifyTotp({ code: totpCode.trim() });
    if (res.error) {
      setTotpMsg(res.error.message || "Kode TOTP tidak cocok.");
      return;
    }
    setTotpQrDataUrl(null);
    setTotpPassword("");
    setTotpCode("");
    setTotpMsg("2FA TOTP berhasil diaktifkan!");
    router.refresh();
  }

  async function handleDisable2fa(e: React.FormEvent) {
    e.preventDefault();
    const res = await authClient.twoFactor.disable({ password: totpPassword });
    if (res.error) {
      setTotpMsg(res.error.message || "Password salah.");
      return;
    }
    setTotpPassword("");
    setTotpMsg("2FA TOTP dinonaktifkan.");
    router.refresh();
  }

  async function submitNewUser(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/v1/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(userForm),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error?.message || "Gagal menambah user.");
        return;
      }
      setUserModalOpen(false);
      setUserForm({ name: "", email: "", password: "", role: "INFRA_ENGINEER", department: "IT Infrastructure" });
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function toggleUserActive(u: AdminUserRow) {
    const res = await fetch(`/api/v1/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    if (!res.ok) {
      const json = await res.json();
      toast.error(json.error?.message || "Gagal mengubah status pengguna.");
      return;
    }
    toast.success(`Status pengguna ${u.name} diperbarui.`);
    router.refresh();
  }

  async function changeUserRole(u: AdminUserRow, newRole: string) {
    const res = await fetch(`/api/v1/users/${u.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role: newRole }),
    });
    if (!res.ok) {
      const json = await res.json();
      toast.error(json.error?.message || "Gagal mengubah role.");
      return;
    }
    toast.success(`Role ${u.name} berhasil diubah.`);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Pengaturan Akun, 2FA &amp; Manajemen RBAC
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Kelola keamanan 2FA TOTP akun Anda dan hak akses pengguna internal tim IT.
        </p>
      </div>

      {/* 2FA Card */}
      <Card className="p-5 max-w-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-5 w-5 text-slate-800" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Two-Factor Authentication (2FA TOTP)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Akun: {currentUser.email} ({getRoleLabel(currentUser.role)})
              </p>
            </div>
          </div>
          <Badge tone={currentUser.twoFactorEnabled ? "green" : "amber"}>
            {currentUser.twoFactorEnabled ? "Aktif" : "Belum Aktif"}
          </Badge>
        </div>

        {!currentUser.twoFactorEnabled ? (
          !totpQrDataUrl ? (
            <form onSubmit={handleEnable2fa} className="flex flex-wrap items-end gap-3">
              <div className="flex-1 min-w-56">
                <Field label="Konfirmasi Password Saat Ini" required>
                  <Input
                    type="password"
                    required
                    value={totpPassword}
                    onChange={(e) => setTotpPassword(e.target.value)}
                    placeholder="Masukkan password akun Anda"
                  />
                </Field>
              </div>
              <Button type="submit">Aktifkan 2FA TOTP</Button>
            </form>
          ) : (
            <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60 p-4">
              <div className="flex flex-wrap items-start gap-5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={totpQrDataUrl} alt="QR Code 2FA TOTP" className="h-40 w-40 rounded border bg-white p-1" />
                <div className="flex-1 space-y-2 text-xs">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">Simpan Recovery Codes (sekali pakai):</div>
                  <div className="grid grid-cols-2 gap-1 font-mono-code text-[11px] bg-white p-2 rounded border">
                    {backupCodes.map((c) => (
                      <span key={c}>{c}</span>
                    ))}
                  </div>
                </div>
              </div>
              <form onSubmit={handleVerify2fa} className="flex items-end gap-3">
                <div className="w-52">
                  <Field label="Kode 6 Digit Authenticator" required>
                    <Input
                      required
                      value={totpCode}
                      onChange={(e) => setTotpCode(e.target.value)}
                      placeholder="123456"
                      className="font-mono-code"
                    />
                  </Field>
                </div>
                <Button type="submit">Konfirmasi &amp; Aktifkan</Button>
              </form>
            </div>
          )
        ) : (
          <form onSubmit={handleDisable2fa} className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-56">
              <Field label="Password untuk menonaktifkan 2FA" required>
                <Input
                  type="password"
                  required
                  value={totpPassword}
                  onChange={(e) => setTotpPassword(e.target.value)}
                />
              </Field>
            </div>
            <Button type="submit" variant="danger">Nonaktifkan 2FA</Button>
          </form>
        )}

        {totpMsg && (
          <p className="text-xs font-medium text-slate-700 dark:text-slate-300">{totpMsg}</p>
        )}
      </Card>

      {/* System Settings: Company Branding & Alerts (Super Admin only) */}
      {canManageUsers && <SystemSettingsPanel />}

      {/* User Management (Super Admin only) */}
      {canManageUsers && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Manajemen Pengguna &amp; Role ({users.length})
            </h2>
            <Button size="sm" onClick={() => { setError(null); setUserModalOpen(true); }}>
              <Plus className="h-4 w-4" /> Tambah Pengguna
            </Button>
          </div>

          <Card className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                <tr>
                  <th className="px-4 py-3 font-semibold">Nama / Email</th>
                  <th className="px-4 py-3 font-semibold">Role RBAC</th>
                  <th className="px-4 py-3 font-semibold">2FA</th>
                  <th className="px-4 py-3 font-semibold">Login Terakhir</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 text-right font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{u.name}</div>
                      <div className="text-slate-500">{u.email}</div>
                    </td>
                    <td className="px-4 py-3">
                      <Select
                        value={u.role}
                        disabled={u.id === currentUser.id}
                        onChange={(e) => changeUserRole(u, e.target.value)}
                        className="h-8 w-44 text-xs"
                      >
                        <option value="SUPER_ADMIN">Super Admin</option>
                        <option value="INFRA_ENGINEER">Infra Engineer</option>
                        <option value="VIEWER">Viewer / Operator</option>
                        <option value="AUDITOR">Auditor</option>
                      </Select>
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={u.twoFactorEnabled ? "green" : "neutral"}>
                        {u.twoFactorEnabled ? "On" : "Off"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono-code text-slate-500">
                      {formatDateTimeId(u.lastLoginAt)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={u.isActive ? "green" : "red"}>
                        {u.isActive ? "Aktif" : "Nonaktif"}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {u.id !== currentUser.id && (
                        <Button
                          size="sm"
                          variant={u.isActive ? "secondary" : "primary"}
                          onClick={() => toggleUserActive(u)}
                        >
                          {u.isActive ? (
                            <>
                              <UserX className="h-3.5 w-3.5" /> Nonaktifkan
                            </>
                          ) : (
                            <>
                              <UserCheck className="h-3.5 w-3.5" /> Aktifkan
                            </>
                          )}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
      )}

      <Modal open={userModalOpen} onClose={() => setUserModalOpen(false)} title="Tambah Pengguna Internal">
        <form onSubmit={submitNewUser} className="space-y-3">
          <Field label="Nama Lengkap" required>
            <Input required value={userForm.name} onChange={(e) => setUserForm({ ...userForm, name: e.target.value })} />
          </Field>
          <Field label="Email" required>
            <Input type="email" required value={userForm.email} onChange={(e) => setUserForm({ ...userForm, email: e.target.value })} placeholder="engineer@corp.local" />
          </Field>
          <Field label="Password Awal (Min 12 karakter)" required>
            <Input type="password" minLength={12} required value={userForm.password} onChange={(e) => setUserForm({ ...userForm, password: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Role RBAC" required>
              <Select value={userForm.role} onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}>
                <option value="SUPER_ADMIN">Super Admin</option>
                <option value="INFRA_ENGINEER">Infra Engineer</option>
                <option value="VIEWER">Viewer / Operator</option>
                <option value="AUDITOR">Auditor</option>
              </Select>
            </Field>
            <Field label="Departemen">
              <Input value={userForm.department} onChange={(e) => setUserForm({ ...userForm, department: e.target.value })} />
            </Field>
          </div>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setUserModalOpen(false)}>Batal</Button>
            <Button type="submit" disabled={saving}>{saving ? "Menyimpan..." : "Buat Pengguna"}</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
