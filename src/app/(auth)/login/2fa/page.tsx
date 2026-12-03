"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { authClient } from "@/lib/auth/client";
import { Button, Card, Field, Input } from "@/components/ui/primitives";

export default function TwoFactorVerifyPage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [useBackup, setUseBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = useBackup
        ? await authClient.twoFactor.verifyBackupCode({ code: code.trim() })
        : await authClient.twoFactor.verifyTotp({ code: code.trim() });

      if (result.error) {
        setError(result.error.message || "Kode 2FA tidak valid.");
        return;
      }

      router.push("/");
      router.refresh();
    } catch {
      setError("Verifikasi 2FA gagal.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 p-4">
      <Card className="w-full max-w-md p-6">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 text-white">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100">Verifikasi 2FA</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {useBackup
                ? "Masukkan salah satu Recovery Code Anda"
                : "Masukkan 6 digit kode dari Authenticator app"}
            </p>
          </div>
        </div>

        <form onSubmit={handleVerify} className="space-y-4">
          <Field label={useBackup ? "Recovery Code" : "Kode TOTP (6 Digit)"} required>
            <Input
              required
              autoFocus
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder={useBackup ? "xxxx-xxxx" : "123456"}
              className="font-mono-code text-center tracking-widest"
            />
          </Field>

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          )}

          <Button type="submit" disabled={loading} className="w-full">
            {loading ? "Memverifikasi..." : "Verifikasi & Masuk"}
          </Button>
        </form>

        <div className="mt-4 text-center">
          <button
            type="button"
            onClick={() => {
              setUseBackup((v) => !v);
              setCode("");
              setError(null);
            }}
            className="text-xs text-slate-600 dark:text-slate-400 underline hover:text-slate-900 cursor-pointer"
          >
            {useBackup ? "Gunakan kode Authenticator (TOTP)" : "Gunakan Recovery Code"}
          </button>
        </div>
      </Card>
    </div>
  );
}
