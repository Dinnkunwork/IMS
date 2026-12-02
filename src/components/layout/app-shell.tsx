"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  AppWindow,
  Building2,
  Cpu,
  FileBarChart2,
  FileText,
  HardDrive,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Network,
  Search,
  Settings,
  Shield,
  ShieldCheck,
} from "lucide-react";
import { UserRole } from "@prisma/client";
import { authClient } from "@/lib/auth/client";
import { getRoleLabel } from "@/lib/auth/rbac";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/primitives";

interface ShellUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  department: string | null;
  twoFactorEnabled: boolean;
}

interface SearchResults {
  assets: Array<{ id: string; assetTag: string; name: string; category: string }>;
  vms: Array<{ id: string; name: string; hostname: string | null; status: string }>;
  applications: Array<{ id: string; code: string; name: string; criticality: string }>;
  ips: Array<{ id: string; ipAddress: string; dnsName: string | null; subnet: { cidr: string } }>;
  sites: Array<{ id: string; code: string; name: string }>;
  runbooks: Array<{ id: string; title: string; category: string; status: string }>;
  credentials: Array<{ id: string; title: string; type: string; environment: string }>;
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  phaseBadge?: string;
  roles?: UserRole[];
}

const NAV_GROUPS: Array<{ title: string; items: NavItem[] }> = [
  {
    title: "Operasional",
    items: [{ href: "/", label: "Dashboard", icon: LayoutDashboard }],
  },
  {
    title: "CMDB & Infrastruktur",
    items: [
      { href: "/sites", label: "Site & Rack Elevation", icon: Building2 },
      { href: "/assets", label: "Aset & Lisensi", icon: HardDrive },
      { href: "/vms", label: "VM Server", icon: Cpu },
      { href: "/applications", label: "Aplikasi & Service", icon: AppWindow },
      { href: "/ipam", label: "IPAM (VLAN & Subnet)", icon: Network },
    ],
  },
  {
    title: "Keamanan & Dokumentasi",
    items: [
      { href: "/vault", label: "Credential Vault", icon: KeyRound, roles: [UserRole.SUPER_ADMIN, UserRole.INFRA_ENGINEER, UserRole.AUDITOR] },
      { href: "/runbooks", label: "Runbook Aplikasi", icon: FileText },
      { href: "/firewalls", label: "Firewall & Parser", icon: Shield, phaseBadge: "P3" },
      { href: "/reports", label: "Report Aset", icon: FileBarChart2, phaseBadge: "P4" },
    ],
  },
  {
    title: "Administrasi",
    items: [
      {
        href: "/audit-logs",
        label: "Audit Log",
        icon: Activity,
        roles: [UserRole.SUPER_ADMIN, UserRole.INFRA_ENGINEER, UserRole.AUDITOR],
      },
      { href: "/settings", label: "Pengaturan & Akun", icon: Settings },
    ],
  },
];

export function AppShell({
  user,
  children,
}: {
  user: ShellUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
      if (e.key === "Escape") {
        setSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!searchOpen || query.trim().length < 2) {
      setResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/v1/search?q=${encodeURIComponent(query.trim())}`);
        if (res.ok) {
          const json = await res.json();
          setResults(json.data);
        }
      } finally {
        setSearching(false);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [query, searchOpen]);

  async function handleLogout() {
    await authClient.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Sidebar */}
      <aside className="w-64 shrink-0 border-r border-slate-200 bg-white flex flex-col">
        <div className="flex h-14 items-center gap-2.5 border-b border-slate-200 px-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
            <ShieldCheck className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-bold tracking-tight text-slate-900">IMS Console</div>
            <div className="text-[11px] text-slate-500">Infrastructure SSoT</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter(
              (item) => !item.roles || item.roles.includes(user.role)
            );
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.title}>
                <div className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {group.title}
                </div>
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const active =
                      item.href === "/"
                        ? pathname === "/"
                        : pathname.startsWith(item.href);
                    const Icon = item.icon;
                    if (item.phaseBadge) {
                      return (
                        <div
                          key={item.href}
                          className="flex items-center justify-between rounded-md px-2.5 py-2 text-sm text-slate-400 cursor-not-allowed"
                          title={`Dijadwalkan di Phase ${item.phaseBadge.slice(1)}`}
                        >
                          <span className="flex items-center gap-2.5">
                            <Icon className="h-4 w-4" />
                            <span>{item.label}</span>
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                            {item.phaseBadge}
                          </span>
                        </div>
                      );
                    }
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={cn(
                          "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
                          active
                            ? "bg-slate-900 text-white"
                            : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                        )}
                      >
                        <Icon className="h-4 w-4" />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-3">
          <div className="rounded-lg bg-slate-50 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900">{user.name}</p>
                <p className="truncate text-[11px] text-slate-500">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Keluar"
                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900 cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2 flex items-center gap-1.5">
              <Badge tone="blue">{getRoleLabel(user.role)}</Badge>
              {user.twoFactorEnabled && <Badge tone="green">2FA</Badge>}
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-6 backdrop-blur">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex w-full max-w-md items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-500 hover:border-slate-300 hover:bg-white cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Search className="h-3.5 w-3.5" />
              <span>Cari aset, VM, hostname, serial number, IP...</span>
            </span>
            <kbd className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono-code text-[10px] text-slate-500">
              Ctrl+K
            </kbd>
          </button>
          <div className="text-xs text-slate-500 hidden sm:block">
            Phase 2 — CMDB, IPAM, Credential Vault &amp; Runbooks
          </div>
        </header>

        <main className="flex-1 p-6">{children}</main>
      </div>

      {/* Global Search Modal */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/50 pt-20 p-4"
          onClick={() => setSearchOpen(false)}
        >
          <div
            className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 border-b border-slate-200 px-4 py-3">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ketik minimal 2 karakter (mis. 10.10.20, SRV-01, ERP)..."
                className="w-full text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              <kbd className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-400">
                ESC
              </kbd>
            </div>
            <div className="max-h-96 overflow-y-auto p-3 text-sm">
              {searching && (
                <p className="py-6 text-center text-xs text-slate-500">Mencari...</p>
              )}
              {!searching && query.trim().length < 2 && (
                <p className="py-6 text-center text-xs text-slate-400">
                  Pencarian lintas Aset, VM, Aplikasi, IP Address, dan Site (tidak pernah mencari secret Vault).
                </p>
              )}
              {!searching && results && (
                <div className="space-y-3">
                  {results.assets.length > 0 && (
                    <div>
                      <div className="px-2 pb-1 text-[11px] font-semibold uppercase text-slate-400">
                        Aset Infrastruktur
                      </div>
                      {results.assets.map((a) => (
                        <Link
                          key={a.id}
                          href="/assets"
                          onClick={() => setSearchOpen(false)}
                          className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-slate-100"
                        >
                          <span className="font-medium text-slate-900">{a.name}</span>
                          <span className="font-mono-code text-xs text-slate-500">{a.assetTag}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                  {results.vms.length > 0 && (
                    <div>
                      <div className="px-2 pb-1 text-[11px] font-semibold uppercase text-slate-400">
                        VM Server
                      </div>
                      {results.vms.map((v) => (
                        <Link
                          key={v.id}
                          href="/vms"
                          onClick={() => setSearchOpen(false)}
                          className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-slate-100"
                        >
                          <span className="font-medium text-slate-900">{v.name}</span>
                          <span className="font-mono-code text-xs text-slate-500">
                            {v.hostname || v.status}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                  {results.ips.length > 0 && (
                    <div>
                      <div className="px-2 pb-1 text-[11px] font-semibold uppercase text-slate-400">
                        IP Allocation
                      </div>
                      {results.ips.map((ip) => (
                        <Link
                          key={ip.id}
                          href="/ipam"
                          onClick={() => setSearchOpen(false)}
                          className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-slate-100"
                        >
                          <span className="font-mono-code font-medium text-slate-900">
                            {ip.ipAddress}
                          </span>
                          <span className="text-xs text-slate-500">
                            {ip.dnsName || ip.subnet.cidr}
                          </span>
                        </Link>
                      ))}
                    </div>
                  )}
                  {results.applications.length > 0 && (
                    <div>
                      <div className="px-2 pb-1 text-[11px] font-semibold uppercase text-slate-400">
                        Aplikasi
                      </div>
                      {results.applications.map((app) => (
                        <Link
                          key={app.id}
                          href="/applications"
                          onClick={() => setSearchOpen(false)}
                          className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-slate-100"
                        >
                          <span className="font-medium text-slate-900">{app.name}</span>
                          <span className="font-mono-code text-xs text-slate-500">{app.code}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                  {results.runbooks?.length > 0 && (
                    <div>
                      <div className="px-2 pb-1 text-[11px] font-semibold uppercase text-slate-400">
                        Runbook Aplikasi
                      </div>
                      {results.runbooks.map((rb) => (
                        <Link
                          key={rb.id}
                          href="/runbooks"
                          onClick={() => setSearchOpen(false)}
                          className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-slate-100"
                        >
                          <span className="font-medium text-slate-900">{rb.title}</span>
                          <span className="text-xs text-slate-500">{rb.status}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                  {results.credentials?.length > 0 && (
                    <div>
                      <div className="px-2 pb-1 text-[11px] font-semibold uppercase text-slate-400">
                        Credential Vault (Metadata)
                      </div>
                      {results.credentials.map((cr) => (
                        <Link
                          key={cr.id}
                          href="/vault"
                          onClick={() => setSearchOpen(false)}
                          className="flex items-center justify-between rounded-md px-2 py-1.5 hover:bg-slate-100"
                        >
                          <span className="font-medium text-slate-900">{cr.title}</span>
                          <span className="font-mono-code text-xs text-slate-500">{cr.type}</span>
                        </Link>
                      ))}
                    </div>
                  )}
                  {results.assets.length === 0 &&
                    results.vms.length === 0 &&
                    results.ips.length === 0 &&
                    results.applications.length === 0 &&
                    results.sites.length === 0 &&
                    (results.runbooks?.length ?? 0) === 0 &&
                    (results.credentials?.length ?? 0) === 0 && (
                      <p className="py-6 text-center text-xs text-slate-500">
                        Tidak ada hasil ditemukan untuk &ldquo;{query}&rdquo;.
                      </p>
                    )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
