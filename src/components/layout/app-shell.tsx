"use client";

import React, { useEffect, useMemo, useState } from "react";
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
  Menu,
  Moon,
  Network,
  QrCode,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Sun,
  X,
} from "lucide-react";
import { UserRole } from "@prisma/client";
import { authClient } from "@/lib/auth/client";
import { getRoleLabel } from "@/lib/auth/rbac";
import { cn } from "@/lib/utils";
import { Badge, FOCUS_RING_CLASS, ToastProvider } from "@/components/ui/primitives";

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
  ips: Array<{
    id: string;
    ipAddress: string;
    dnsName: string | null;
    subnetId: string;
    subnet: { cidr: string };
  }>;
  sites: Array<{ id: string; code: string; name: string }>;
  runbooks: Array<{ id: string; title: string; category: string; status: string }>;
  credentials: Array<{ id: string; title: string; type: string; environment: string }>;
}

interface FlatSearchItem {
  key: string;
  group: string;
  href: string;
  title: string;
  meta: string;
  monoTitle?: boolean;
  monoMeta?: boolean;
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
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
      { href: "/assets", label: "Aset, Komponen & Lisensi", icon: HardDrive },
      { href: "/scan", label: "Scan QR / Barcode", icon: QrCode },
      { href: "/vms", label: "VM Server", icon: Cpu },
      { href: "/applications", label: "Aplikasi & Service", icon: AppWindow },
      { href: "/ipam", label: "IPAM (VLAN & Subnet)", icon: Network },
    ],
  },
  {
    title: "Keamanan & Dokumentasi",
    items: [
      {
        href: "/vault",
        label: "Credential Vault",
        icon: KeyRound,
        roles: [UserRole.SUPER_ADMIN, UserRole.INFRA_ENGINEER, UserRole.AUDITOR],
      },
      { href: "/runbooks", label: "Runbook Aplikasi", icon: FileText },
      { href: "/firewalls", label: "Firewall & Parser", icon: Shield },
      { href: "/reports", label: "Report Aset", icon: FileBarChart2 },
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
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults | null>(null);
  const [searching, setSearching] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  // Sync theme state from documentElement on mount
  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  // Auto-close mobile nav drawer on route change
  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  function toggleTheme() {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("ims-theme", next ? "dark" : "light");
    } catch {
      // ignore storage errors
    }
  }

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
      if (e.key === "Escape") {
        setSearchOpen(false);
        setMobileNavOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!searchOpen || query.trim().length < 2) {
      setResults(null);
      setActiveIndex(0);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(`/api/v1/search?q=${encodeURIComponent(query.trim())}`, {
          signal: controller.signal,
        });
        if (res.ok) {
          const json = await res.json();
          setResults(json.data);
          setActiveIndex(0);
        }
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setResults(null);
        }
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, searchOpen]);

  const flatResults = useMemo<FlatSearchItem[]>(() => {
    if (!results) return [];
    const items: FlatSearchItem[] = [];
    for (const a of results.assets) {
      items.push({
        key: `asset-${a.id}`,
        group: "Aset Infrastruktur",
        href: `/assets?q=${encodeURIComponent(a.assetTag)}`,
        title: a.name,
        meta: a.assetTag,
        monoMeta: true,
      });
    }
    for (const v of results.vms) {
      items.push({
        key: `vm-${v.id}`,
        group: "VM Server",
        href: `/vms?q=${encodeURIComponent(v.name)}`,
        title: v.name,
        meta: v.hostname || v.status,
        monoMeta: true,
      });
    }
    for (const ip of results.ips) {
      items.push({
        key: `ip-${ip.id}`,
        group: "IP Allocation",
        href: `/ipam?subnetId=${encodeURIComponent(ip.subnetId)}`,
        title: ip.ipAddress,
        meta: ip.dnsName || ip.subnet.cidr,
        monoTitle: true,
      });
    }
    for (const app of results.applications) {
      items.push({
        key: `app-${app.id}`,
        group: "Aplikasi",
        href: "/applications",
        title: app.name,
        meta: app.code,
        monoMeta: true,
      });
    }
    for (const rb of results.runbooks ?? []) {
      items.push({
        key: `rb-${rb.id}`,
        group: "Runbook Aplikasi",
        href: `/runbooks?id=${encodeURIComponent(rb.id)}`,
        title: rb.title,
        meta: rb.status,
      });
    }
    for (const cr of results.credentials ?? []) {
      items.push({
        key: `cr-${cr.id}`,
        group: "Credential Vault (Metadata)",
        href: `/vault?q=${encodeURIComponent(cr.title)}`,
        title: cr.title,
        meta: cr.type,
        monoMeta: true,
      });
    }
    return items;
  }, [results]);

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (flatResults.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % flatResults.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + flatResults.length) % flatResults.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = flatResults[activeIndex];
      if (target) {
        setSearchOpen(false);
        router.push(target.href);
      }
    }
  }

  async function handleLogout() {
    await authClient.signOut();
    router.push("/login");
    router.refresh();
  }

  function renderSidebarContent(onNavigate?: () => void) {
    return (
      <>
        <div className="flex h-14 items-center justify-between gap-2.5 border-b border-slate-200 px-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="leading-tight">
              <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
                IMS Console
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Infrastructure SSoT
              </div>
            </div>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={onNavigate}
              aria-label="Tutup menu navigasi"
              className={cn(
                "rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:hidden cursor-pointer dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100",
                FOCUS_RING_CLASS
              )}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <nav
          aria-label="Navigasi utama"
          className="flex-1 overflow-y-auto px-3 py-4 space-y-5"
        >
          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter(
              (item) => !item.roles || item.roles.includes(user.role)
            );
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.title}>
                <div className="mb-1.5 px-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {group.title}
                </div>
                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const active =
                      item.href === "/"
                        ? pathname === "/"
                        : pathname.startsWith(item.href);
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={onNavigate}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium transition-colors",
                          FOCUS_RING_CLASS,
                          active
                            ? "bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900"
                            : "text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                        )}
                      >
                        <Icon className="h-4 w-4 shrink-0" aria-hidden={true} />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-3 dark:border-slate-800">
          <div className="rounded-lg bg-slate-50 p-2.5 dark:bg-slate-800/70">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {user.name}
                </p>
                <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                  {user.email}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Keluar"
                aria-label="Keluar dari akun"
                className={cn(
                  "rounded-md p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900 cursor-pointer dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100",
                  FOCUS_RING_CLASS
                )}
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="mt-2 flex items-center gap-1.5">
              <Badge tone="blue">{getRoleLabel(user.role)}</Badge>
              {user.twoFactorEnabled && <Badge tone="green">2FA</Badge>}
            </div>
          </div>
        </div>
      </>
    );
  }

  return (
    <ToastProvider>
      <div className="flex min-h-screen bg-slate-50 dark:bg-slate-950">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex w-64 shrink-0 border-r border-slate-200 bg-white flex-col dark:border-slate-800 dark:bg-slate-900">
          {renderSidebarContent()}
        </aside>

        {/* Mobile Slide-Over Drawer */}
        {mobileNavOpen && (
          <div
            className="fixed inset-0 z-40 flex lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Menu navigasi"
          >
            <div
              className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px]"
              onClick={() => setMobileNavOpen(false)}
            />
            <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
              {renderSidebarContent(() => setMobileNavOpen(false))}
            </aside>
          </div>
        )}

        {/* Main Content */}
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 sm:px-6 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileNavOpen(true)}
                aria-label="Buka menu navigasi"
                aria-expanded={mobileNavOpen}
                className={cn(
                  "rounded-md p-2 text-slate-600 hover:bg-slate-100 hover:text-slate-900 lg:hidden cursor-pointer dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100",
                  FOCUS_RING_CLASS
                )}
              >
                <Menu className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Buka pencarian global (Ctrl+K)"
                className={cn(
                  "flex w-full max-w-md items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600 hover:border-slate-300 hover:bg-white cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:bg-slate-800/80",
                  FOCUS_RING_CLASS
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">Cari aset, VM, hostname, serial number, IP...</span>
                </span>
                <kbd className="hidden sm:inline-block shrink-0 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono-code text-[10px] text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                  Ctrl+K
                </kbd>
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-3">
              <span className="hidden xl:inline text-xs text-slate-500 dark:text-slate-400">
                IMS Production Console
              </span>
              <button
                type="button"
                onClick={toggleTheme}
                title={isDark ? "Ganti ke mode terang" : "Ganti ke mode gelap"}
                aria-label={isDark ? "Ganti ke mode terang" : "Ganti ke mode gelap"}
                className={cn(
                  "rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100",
                  FOCUS_RING_CLASS
                )}
              >
                {isDark ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
          </header>

          <main className="flex-1 p-4 sm:p-6">{children}</main>
        </div>

        {/* Global Search Modal */}
        {searchOpen && (
          <div
            className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 pt-16 sm:pt-20 p-4 backdrop-blur-[1px]"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setSearchOpen(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Pencarian global"
              className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden dark:border-slate-700 dark:bg-slate-900"
            >
              <div className="flex items-center gap-2.5 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
                <Search className="h-4 w-4 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  aria-label="Kata kunci pencarian global"
                  placeholder="Ketik minimal 2 karakter (mis. 10.10.20, SRV-01, ERP)..."
                  className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-400"
                />
                <kbd className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
                  ESC
                </kbd>
              </div>
              <div className="max-h-96 overflow-y-auto p-3 text-sm" role="listbox" aria-label="Hasil pencarian">
                {searching && (
                  <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Mencari...
                  </p>
                )}
                {!searching && query.trim().length < 2 && (
                  <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Pencarian lintas Aset, VM, Aplikasi, IP Address, Runbook, dan Site (tidak pernah mencari secret Vault).
                  </p>
                )}
                {!searching && results && flatResults.length === 0 && (
                  <p className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                    Tidak ada hasil ditemukan untuk &ldquo;{query}&rdquo;.
                  </p>
                )}
                {!searching && flatResults.length > 0 && (
                  <div className="space-y-1">
                    {flatResults.map((item, idx) => {
                      const prevGroup = idx > 0 ? flatResults[idx - 1].group : null;
                      const isActive = idx === activeIndex;
                      return (
                        <React.Fragment key={item.key}>
                          {item.group !== prevGroup && (
                            <div className="px-2 pt-2 pb-1 text-[11px] font-semibold uppercase text-slate-500 dark:text-slate-400 first:pt-0">
                              {item.group}
                            </div>
                          )}
                          <Link
                            href={item.href}
                            role="option"
                            aria-selected={isActive}
                            onMouseEnter={() => setActiveIndex(idx)}
                            onClick={() => setSearchOpen(false)}
                            className={cn(
                              "flex items-center justify-between gap-2 rounded-md px-2.5 py-1.5 transition-colors",
                              isActive
                                ? "bg-slate-100 dark:bg-slate-800"
                                : "hover:bg-slate-100 dark:hover:bg-slate-800"
                            )}
                          >
                            <span
                              className={cn(
                                "truncate font-medium text-slate-900 dark:text-slate-100",
                                item.monoTitle && "font-mono-code"
                              )}
                            >
                              {item.title}
                            </span>
                            <span
                              className={cn(
                                "shrink-0 text-xs text-slate-500 dark:text-slate-400",
                                item.monoMeta && "font-mono-code"
                              )}
                            >
                              {item.meta}
                            </span>
                          </Link>
                        </React.Fragment>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </ToastProvider>
  );
}
