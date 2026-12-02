import { ReportType } from "@prisma/client";
import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import {
  buildImportTemplateBuffer,
  parseSpreadsheetRows,
  validateImportRows,
} from "@/lib/imports/bulk-import";
import { buildMultiSheetExcelBuffer } from "@/lib/reports/excel-builder";
import { buildFormalPdfBuffer } from "@/lib/reports/pdf-builder";
import { DEFAULT_BRANDING, type ReportDocumentData } from "@/lib/reports/types";

const SAMPLE_REPORT: ReportDocumentData = {
  docNumber: "IMS-RPT-20261202-ABCD",
  reportType: ReportType.ASSET_INVENTORY,
  title: "Laporan Rekapitulasi Aset Infrastruktur TI",
  subtitle: "Unit Test Report",
  generatedAt: "02 Des 2026, 16:00",
  generatedBy: "admin@ims.local",
  filtersSummary: "Semua Data",
  branding: DEFAULT_BRANDING,
  kpis: [
    { label: "Total Aset", value: "2" },
    { label: "Active", value: "2" },
  ],
  sections: [
    {
      title: "1. Aset Infrastruktur",
      sheetName: "Aset Infrastruktur",
      columns: [
        { header: "Asset Tag", widthPct: 20 },
        { header: "Nama", widthPct: 40 },
        { header: "Status", widthPct: 40 },
      ],
      rows: [
        ["AST-SRV-001", "Proxmox Host 01", "ACTIVE"],
        ["AST-FW-001", "FortiGate 200F", "ACTIVE"],
      ],
    },
  ],
};

describe("Formal Report Engine (PDF & Excel)", () => {
  it("generates a valid PDF binary with %PDF- header for Asset Report and Runbook Export", async () => {
    const pdfBuf = await buildFormalPdfBuffer(SAMPLE_REPORT);
    expect(pdfBuf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(pdfBuf.length).toBeGreaterThan(1000);

    const runbookPdf = await buildFormalPdfBuffer({
      ...SAMPLE_REPORT,
      reportType: ReportType.RUNBOOK_EXPORT,
      markdownContent: "# SOP Deployment\n\n```bash\nsystemctl restart app\n```",
    });
    expect(runbookPdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });

  it("generates a valid multi-sheet Excel .xlsx workbook", async () => {
    const xlsxBuf = await buildMultiSheetExcelBuffer(SAMPLE_REPORT);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsxBuf as unknown as ArrayBuffer);

    expect(wb.worksheets.map((w) => w.name)).toEqual([
      "Ringkasan",
      "Aset Infrastruktur",
    ]);
    expect(wb.getWorksheet("Aset Infrastruktur")?.rowCount).toBe(3); // 1 header + 2 rows
  });
});

describe("Bulk Import Templates & Validator", () => {
  it("round-trips generated .xlsx template through parseSpreadsheetRows and validates cleanly", async () => {
    const tplBuf = await buildImportTemplateBuffer("assets");
    const rows = await parseSpreadsheetRows(tplBuf, "template-assets.xlsx");
    expect(rows).toHaveLength(1);

    const preview = validateImportRows("assets", rows);
    expect(preview.summary.valid).toBe(1);
    expect(preview.summary.errors).toBe(0);
  });

  it("parses CSV and flags invalid CIDR and duplicate asset tags", async () => {
    const csv = Buffer.from(
      "cidr,name,environment\n10.10.20.0/24,Prod App,PRODUCTION\nnot-a-cidr,Broken,PRODUCTION\n10.10.20.15/24,Dup Subnet,PRODUCTION\n",
      "utf8"
    );
    const rows = await parseSpreadsheetRows(csv, "subnets.csv");
    const preview = validateImportRows("subnets", rows);

    expect(preview.summary.total).toBe(3);
    expect(preview.summary.valid).toBe(1);
    expect(preview.summary.errors).toBe(2);
  });
});
