import ExcelJS from "exceljs";
import type { ReportDocumentData } from "@/lib/reports/types";

function sanitizeSheetName(name: string): string {
  return name.replace(/[\\/?*[\]:]/g, "_").slice(0, 31) || "Data";
}

export async function buildMultiSheetExcelBuffer(
  data: ReportDocumentData
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = data.branding.companyName;
  workbook.created = new Date();

  // Sheet 1: Ringkasan Eksekutif
  const summary = workbook.addWorksheet("Ringkasan");
  summary.columns = [
    { header: "Item", key: "k", width: 32 },
    { header: "Nilai", key: "v", width: 55 },
  ];

  summary.addRow([data.branding.companyName, data.branding.divisionName]);
  summary.addRow(["Nomor Dokumen", data.docNumber]);
  summary.addRow(["Judul Laporan", data.title]);
  summary.addRow(["Tanggal Cetak", data.generatedAt]);
  summary.addRow(["Dibuat Oleh", data.generatedBy]);
  summary.addRow(["Filter", data.filtersSummary]);
  summary.addRow([]);
  summary.addRow(["Ringkasan KPI", ""]);

  for (const kpi of data.kpis) {
    summary.addRow([kpi.label, kpi.value]);
  }

  summary.getRow(1).font = { bold: true, size: 12 };
  summary.getRow(8).font = { bold: true };

  // Sheet per Report Section
  for (const section of data.sections) {
    const ws = workbook.addWorksheet(sanitizeSheetName(section.sheetName));
    ws.views = [{ state: "frozen", ySplit: 1 }];

    const headerRow = ws.addRow(section.columns.map((c) => c.header));
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FF0F172A" },
      };
      cell.alignment = { vertical: "middle", horizontal: "left" };
    });

    for (const row of section.rows) {
      ws.addRow(row);
    }

    // Auto-width kolom berdasarkan isi
    ws.columns.forEach((col, colIdx) => {
      let maxLen = section.columns[colIdx]?.header.length ?? 12;
      for (const r of section.rows) {
        const cellLen = (r[colIdx] ?? "").length;
        if (cellLen > maxLen) maxLen = cellLen;
      }
      col.width = Math.min(50, Math.max(12, maxLen + 3));
    });

    ws.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: Math.max(1, section.rows.length + 1), column: section.columns.length },
    };
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
