import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth/session";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await getCurrentSession();
  if (!ctx) {
    redirect("/login");
  }

  return <AppShell user={ctx.user}>{children}</AppShell>;
}
