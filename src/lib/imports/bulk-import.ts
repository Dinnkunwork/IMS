import {
  AppCriticality,
  AssetCategory,
  AssetStatus,
  EnvironmentType,
  Prisma,
  VmStatus,
} from "@prisma/client";
import ExcelJS from "exceljs";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { recordAuditLog, type AuditActorContext } from "@/lib/audit";
import { parseCidr } from "@/lib/ipam/cidr";
import { ValidationError } from "@/lib/utils";

export type BulkImportModule = "assets" | "vms" | "subnets" | "applications";

export const BULK_IMPORT_MODULES: BulkImportModule[] = [
  "assets",
  "vms",
  "subnets",
  "applications",
];

interface TemplateDef {
  headers: string[];
  sampleRow: string[];
}

const TEMPLATES: Record<BulkImportModule, TemplateDef> = {
  assets: {
    headers: [
      "assetTag",
      "name",
      "hostname",
      "category",
      "status",
      "environment",
      "vendor",
      "model",
      "serialNumber",
      "siteCode",
      "picName",
    ],
    sampleRow: [
      "AST-SRV-001",
      "Proxmox Host 01",
      "pve-01.corp.local",
      "PHYSICAL_SERVER",
      "ACTIVE",
      "PRODUCTION",
      "Dell",
      "PowerEdge R750",
      "SN-DELL-001",
      "DC-JKT-01",
      "Tim Infra",
    ],
  },
  vms: {
    headers: [
      "name",
      "hostname",
      "hostAssetTag",
      "vcpu",
      "ramGb",
      "diskGb",
      "osName",
      "osVersion",
      "status",
      "environment",
      "backupPolicy",
    ],
    sampleRow: [
      "vm-erp-app-01",
      "erp-app-01.corp.local",
      "AST-SRV-001",
      "4",
      "16",
      "120",
      "Ubuntu Server",
      "24.04 LTS",
      "RUNNING",
      "PRODUCTION",
      "Daily PBS 02:00",
    ],
  },
  subnets: {
    headers: ["cidr", "name", "siteCode", "gateway", "dnsServers", "environment"],
    sampleRow: [
      "10.10.20.0/24",
      "Production App Tier",
      "DC-JKT-01",
      "10.10.20.1",
      "10.10.1.53",
      "PRODUCTION",
    ],
  },
  applications: {
    headers: [
      "code",
      "name",
      "criticality",
      "environment",
      "url",
      "ports",
      "techStack",
      "technicalPic",
    ],
    sampleRow: [
      "APP-ERP",
      "Core ERP System",
      "CRITICAL",
      "PRODUCTION",
      "https://erp.corp.local",
      "443, 8443",
      "PostgreSQL + Next.js",
      "Tim Aplikasi",
    ],
  },
};

const MAX_IMPORT_ROWS = 5000;

export async function buildImportTemplateBuffer(mod: BulkImportModule): Promise<Buffer> {
  const def = TEMPLATES[mod];
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(mod);
  const headerRow = ws.addRow(def.headers);
  headerRow.eachCell((cell) => {
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
  });
  ws.addRow(def.sampleRow);
  ws.columns.forEach((col) => {
    col.width = 22;
  });
  const buf = await wb.xlsx.writeBuffer();
  return Buffer.from(buf);
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

export async function parseSpreadsheetRows(
  buffer: Buffer,
  fileName: string
): Promise<Array<Record<string, string>>> {
  const lower = fileName.toLowerCase();
  const records: Array<Record<string, string>> = [];

  if (lower.endsWith(".csv")) {
    const lines = buffer
      .toString("utf8")
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0);
    if (lines.length < 2) return [];
    const headers = parseCsvLine(lines[0]);
    for (let i = 1; i < Math.min(lines.length, MAX_IMPORT_ROWS + 1); i++) {
      const cols = parseCsvLine(lines[i]);
      const obj: Record<string, string> = {};
      headers.forEach((h, idx) => {
        obj[h.trim()] = (cols[idx] ?? "").trim();
      });
      records.push(obj);
    }
    return records;
  }

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as ArrayBuffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];

  const headers: string[] = [];
  ws.getRow(1).eachCell((cell, colNum) => {
    headers[colNum] = String(cell.value ?? "").trim();
  });

  ws.eachRow((row, rowNum) => {
    if (rowNum === 1 || records.length >= MAX_IMPORT_ROWS) return;
    const obj: Record<string, string> = {};
    let hasAny = false;
    row.eachCell((cell, colNum) => {
      const key = headers[colNum];
      if (!key) return;
      const val = String(cell.value ?? "").trim();
      if (val) hasAny = true;
      obj[key] = val;
    });
    if (hasAny) records.push(obj);
  });

  return records;
}

export interface ValidatedImportRow {
  rowNumber: number;
  status: "VALID" | "ERROR";
  errors: string[];
  data: Record<string, unknown>;
}

const rowSchemas = {
  assets: z.object({
    assetTag: z.string().min(2),
    name: z.string().min(2),
    hostname: z.string().optional(),
    category: z.nativeEnum(AssetCategory).default(AssetCategory.PHYSICAL_SERVER),
    status: z.nativeEnum(AssetStatus).default(AssetStatus.ACTIVE),
    environment: z.nativeEnum(EnvironmentType).default(EnvironmentType.PRODUCTION),
    vendor: z.string().optional(),
    model: z.string().optional(),
    serialNumber: z.string().optional(),
    siteCode: z.string().optional(),
    picName: z.string().optional(),
  }),
  vms: z.object({
    name: z.string().min(2),
    hostname: z.string().optional(),
    hostAssetTag: z.string().optional(),
    vcpu: z.coerce.number().int().min(1).default(2),
    ramGb: z.coerce.number().int().min(1).default(4),
    diskGb: z.coerce.number().int().min(1).default(50),
    osName: z.string().optional(),
    osVersion: z.string().optional(),
    status: z.nativeEnum(VmStatus).default(VmStatus.RUNNING),
    environment: z.nativeEnum(EnvironmentType).default(EnvironmentType.PRODUCTION),
    backupPolicy: z.string().optional(),
  }),
  subnets: z.object({
    cidr: z.string().min(7),
    name: z.string().min(2),
    siteCode: z.string().optional(),
    gateway: z.string().optional(),
    dnsServers: z.string().optional(),
    environment: z.nativeEnum(EnvironmentType).default(EnvironmentType.PRODUCTION),
  }),
  applications: z.object({
    code: z.string().min(2).toUpperCase(),
    name: z.string().min(2),
    criticality: z.nativeEnum(AppCriticality).default(AppCriticality.MEDIUM),
    environment: z.nativeEnum(EnvironmentType).default(EnvironmentType.PRODUCTION),
    url: z.string().optional(),
    ports: z.string().optional(),
    techStack: z.string().optional(),
    technicalPic: z.string().optional(),
  }),
};

export function validateImportRows(
  mod: BulkImportModule,
  rawRows: Array<Record<string, string>>
): {
  summary: { total: number; valid: number; errors: number };
  rows: ValidatedImportRow[];
} {
  const schema = rowSchemas[mod];
  const seenUnique = new Set<string>();
  const rows: ValidatedImportRow[] = [];
  let valid = 0;
  let errorCount = 0;

  rawRows.forEach((raw, idx) => {
    const rowNumber = idx + 2; // +1 header, 1-indexed
    const parsed = schema.safeParse(raw);
    const errs: string[] = [];

    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errs.push(`${issue.path.join(".")}: ${issue.message}`);
      }
    } else {
      if (mod === "assets") {
        const tag = (parsed.data as { assetTag: string }).assetTag;
        if (seenUnique.has(tag)) errs.push(`Duplikat assetTag "${tag}" di dalam file.`);
        seenUnique.add(tag);
      } else if (mod === "subnets") {
        const cidr = (parsed.data as { cidr: string }).cidr;
        try {
          const info = parseCidr(cidr);
          if (seenUnique.has(info.normalizedCidr)) {
            errs.push(`Duplikat CIDR "${info.normalizedCidr}" di dalam file.`);
          }
          seenUnique.add(info.normalizedCidr);
        } catch (e) {
          errs.push(e instanceof Error ? e.message : "CIDR tidak valid.");
        }
      } else if (mod === "applications") {
        const code = (parsed.data as { code: string }).code;
        if (seenUnique.has(code)) errs.push(`Duplikat kode aplikasi "${code}" di dalam file.`);
        seenUnique.add(code);
      }
    }

    if (errs.length > 0) {
      errorCount++;
      rows.push({ rowNumber, status: "ERROR", errors: errs, data: raw });
    } else {
      valid++;
      rows.push({
        rowNumber,
        status: "VALID",
        errors: [],
        data: parsed.success ? (parsed.data as Record<string, unknown>) : raw,
      });
    }
  });

  return {
    summary: { total: rawRows.length, valid, errors: errorCount },
    rows,
  };
}

export async function commitBulkImport(
  mod: BulkImportModule,
  rawRows: Array<Record<string, string>>,
  actor: AuditActorContext
) {
  const preview = validateImportRows(mod, rawRows);
  const validRows = preview.rows.filter((r) => r.status === "VALID");
  if (validRows.length === 0) {
    throw new ValidationError("Tidak ada baris valid untuk diimpor.");
  }

  const sites = await prisma.site.findMany({ select: { id: true, code: true } });
  const siteByCode = new Map(sites.map((s) => [s.code.toUpperCase(), s.id]));

  const hostAssets =
    mod === "vms"
      ? await prisma.asset.findMany({
          where: { deletedAt: null, category: AssetCategory.PHYSICAL_SERVER },
          select: { id: true, assetTag: true },
        })
      : [];
  const hostByTag = new Map(hostAssets.map((a) => [a.assetTag.toUpperCase(), a.id]));

  let importedCount = 0;
  let skippedCount = 0;

  await prisma.$transaction(async (tx) => {
    for (const row of validRows) {
      try {
        if (mod === "assets") {
          const d = row.data as z.infer<typeof rowSchemas.assets>;
          const exists = await tx.asset.findFirst({
            where: { assetTag: d.assetTag, deletedAt: null },
            select: { id: true },
          });
          if (exists) {
            skippedCount++;
            continue;
          }
          await tx.asset.create({
            data: {
              assetTag: d.assetTag,
              name: d.name,
              hostname: d.hostname || null,
              category: d.category,
              status: d.status,
              environment: d.environment,
              vendor: d.vendor || null,
              model: d.model || null,
              serialNumber: d.serialNumber || null,
              siteId: d.siteCode ? siteByCode.get(d.siteCode.toUpperCase()) ?? null : null,
              picName: d.picName || null,
            },
          });
          importedCount++;
        } else if (mod === "vms") {
          const d = row.data as z.infer<typeof rowSchemas.vms>;
          await tx.virtualMachine.create({
            data: {
              name: d.name,
              hostname: d.hostname || null,
              hostAssetId: d.hostAssetTag
                ? hostByTag.get(d.hostAssetTag.toUpperCase()) ?? null
                : null,
              vcpu: d.vcpu,
              ramGb: d.ramGb,
              diskGb: d.diskGb,
              osName: d.osName || null,
              osVersion: d.osVersion || null,
              status: d.status,
              environment: d.environment,
              backupPolicy: d.backupPolicy || null,
            },
          });
          importedCount++;
        } else if (mod === "subnets") {
          const d = row.data as z.infer<typeof rowSchemas.subnets>;
          const info = parseCidr(d.cidr);
          const siteId = d.siteCode ? siteByCode.get(d.siteCode.toUpperCase()) ?? null : null;
          const exists = await tx.subnet.findFirst({
            where: { siteId, cidr: info.normalizedCidr },
            select: { id: true },
          });
          if (exists) {
            skippedCount++;
            continue;
          }
          await tx.subnet.create({
            data: {
              siteId,
              cidr: info.normalizedCidr,
              ipVersion: info.ipVersion,
              networkStart: new Prisma.Decimal(info.networkStart.toString()),
              networkEnd: new Prisma.Decimal(info.networkEnd.toString()),
              usableHosts: info.usableHosts,
              name: d.name,
              gateway: d.gateway || null,
              dnsServers: d.dnsServers || null,
              environment: d.environment,
            },
          });
          importedCount++;
        } else if (mod === "applications") {
          const d = row.data as z.infer<typeof rowSchemas.applications>;
          const exists = await tx.application.findFirst({
            where: { code: d.code, deletedAt: null },
            select: { id: true },
          });
          if (exists) {
            skippedCount++;
            continue;
          }
          await tx.application.create({
            data: {
              code: d.code,
              name: d.name,
              criticality: d.criticality,
              environment: d.environment,
              url: d.url || null,
              ports: d.ports || null,
              techStack: d.techStack || null,
              technicalPic: d.technicalPic || null,
            },
          });
          importedCount++;
        }
      } catch {
        skippedCount++;
      }
    }

    await recordAuditLog(
      {
        actor,
        action: "BULK_IMPORT_COMMIT",
        module: mod === "subnets" ? "IPAM" : mod === "vms" ? "VM" : mod === "applications" ? "APPLICATION" : "ASSET",
        entityLabel: `Bulk Import ${mod}`,
        metadata: {
          module: mod,
          totalRows: preview.summary.total,
          importedCount,
          skippedCount,
          invalidRows: preview.summary.errors,
        },
      },
      tx
    );
  });

  return {
    module: mod,
    importedCount,
    skippedCount,
    invalidRows: preview.summary.errors,
  };
}
