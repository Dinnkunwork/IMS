import { AssetCategory } from "@prisma/client";
import { prisma } from "@/lib/db";

export const COMPONENT_CATEGORIES: readonly AssetCategory[] = [
  AssetCategory.COMPONENT_RAM,
  AssetCategory.COMPONENT_STORAGE,
  AssetCategory.COMPONENT_NIC_SFP,
  AssetCategory.COMPONENT_PSU,
  AssetCategory.COMPONENT_CPU,
];

export const CATEGORY_SHORT_CODE: Record<AssetCategory, string> = {
  PHYSICAL_SERVER: "SRV",
  FIREWALL: "FW",
  SWITCH: "SW",
  ROUTER: "RTR",
  ACCESS_POINT: "AP",
  STORAGE: "STR",
  UPS: "UPS",
  KVM: "KVM",
  LOAD_BALANCER: "LB",
  WORKSTATION: "WKS",
  PERIPHERAL: "PER",
  COMPONENT_RAM: "RAM",
  COMPONENT_STORAGE: "SSD",
  COMPONENT_NIC_SFP: "NIC",
  COMPONENT_PSU: "PSU",
  COMPONENT_CPU: "CPU",
  OTHER: "OTH",
};

export const CATEGORY_LABELS: Record<AssetCategory, string> = {
  PHYSICAL_SERVER: "Physical Server",
  FIREWALL: "Firewall",
  SWITCH: "Switch",
  ROUTER: "Router",
  ACCESS_POINT: "Access Point",
  STORAGE: "Storage (SAN/NAS)",
  UPS: "UPS",
  KVM: "KVM",
  LOAD_BALANCER: "Load Balancer",
  WORKSTATION: "Workstation / Laptop",
  PERIPHERAL: "Peripheral",
  COMPONENT_RAM: "Komponen — RAM",
  COMPONENT_STORAGE: "Komponen — SSD / NVMe / HDD",
  COMPONENT_NIC_SFP: "Komponen — NIC / SFP+",
  COMPONENT_PSU: "Komponen — PSU",
  COMPONENT_CPU: "Komponen — CPU",
  OTHER: "Lainnya",
};

export function isComponentCategory(category: AssetCategory | string): boolean {
  return (COMPONENT_CATEGORIES as readonly string[]).includes(category);
}

export function sanitizeTagPrefix(raw: string | null | undefined): string {
  const cleaned = (raw || "AST")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 10);
  return cleaned.length >= 2 ? cleaned : "AST";
}

export function formatAssetTag(
  prefix: string,
  category: AssetCategory,
  year: number,
  sequence: number
): string {
  const p = sanitizeTagPrefix(prefix);
  const code = CATEGORY_SHORT_CODE[category] || "OTH";
  const seq = String(sequence).padStart(4, "0");
  return `${p}-${code}-${year}-${seq}`;
}

export async function getAssetTagPrefix(): Promise<string> {
  const row = await prisma.systemSetting.findUnique({
    where: { key: "asset_label_settings" },
  });
  const val = row?.value as { assetTagPrefix?: string } | null | undefined;
  return sanitizeTagPrefix(val?.assetTagPrefix);
}

/**
 * Menghasilkan Asset Tag unik berikutnya berdasarkan prefix custom di Settings, kategori, dan tahun berjalan.
 */
export async function generateNextAssetTag(category: AssetCategory): Promise<string> {
  const prefix = await getAssetTagPrefix();
  const year = new Date().getFullYear();
  const code = CATEGORY_SHORT_CODE[category] || "OTH";
  const base = `${prefix}-${code}-${year}-`;

  const existing = await prisma.asset.findMany({
    where: { assetTag: { startsWith: base } },
    select: { assetTag: true },
  });

  let maxSeq = 0;
  for (const row of existing) {
    const tail = row.assetTag.slice(base.length);
    const num = Number.parseInt(tail, 10);
    if (Number.isInteger(num) && num > maxSeq) {
      maxSeq = num;
    }
  }

  return formatAssetTag(prefix, category, year, maxSeq + 1);
}
