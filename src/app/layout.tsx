import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "IMS — Infrastructure Management System",
  description:
    "Self-hosted Infrastructure Management System: CMDB, Rack, VM, IPAM, Firewall, Credential Vault, Runbooks & Asset Reporting.",
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('ims-theme');var d=t==='dark'||(!t&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
