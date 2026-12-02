import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "IMS — Infrastructure Management System",
  description:
    "Self-hosted Infrastructure Management System: CMDB, Rack, VM, IPAM, Firewall, Credential Vault, Runbooks & Asset Reporting.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
