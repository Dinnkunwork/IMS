import React from "react";
import {
  Document,
  Page,
  StyleSheet,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer";
import type { ReportDocumentData } from "@/lib/reports/types";

const styles = StyleSheet.create({
  page: {
    paddingTop: 32,
    paddingBottom: 46,
    paddingHorizontal: 28,
    fontSize: 8.5,
    fontFamily: "Helvetica",
    color: "#0f172a",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderBottomWidth: 1.5,
    borderBottomColor: "#0f172a",
    paddingBottom: 8,
    marginBottom: 12,
  },
  companyName: {
    fontSize: 13,
    fontFamily: "Helvetica-Bold",
    color: "#0f172a",
  },
  division: {
    fontSize: 8.5,
    color: "#475569",
    marginTop: 2,
  },
  docMetaBox: {
    alignItems: "flex-end",
  },
  docNumber: {
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
  },
  docMetaText: {
    fontSize: 7.5,
    color: "#475569",
    marginTop: 1.5,
  },
  titleBlock: {
    marginBottom: 10,
  },
  reportTitle: {
    fontSize: 12,
    fontFamily: "Helvetica-Bold",
    color: "#0f172a",
  },
  reportSubtitle: {
    fontSize: 8,
    color: "#64748b",
    marginTop: 2,
  },
  kpiRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginBottom: 12,
  },
  kpiCard: {
    flexGrow: 1,
    minWidth: 95,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 4,
    padding: 6,
    backgroundColor: "#f8fafc",
  },
  kpiLabel: {
    fontSize: 7,
    color: "#64748b",
  },
  kpiValue: {
    fontSize: 11,
    fontFamily: "Helvetica-Bold",
    marginTop: 2,
    color: "#0f172a",
  },
  sectionTitle: {
    fontSize: 9.5,
    fontFamily: "Helvetica-Bold",
    backgroundColor: "#f1f5f9",
    paddingVertical: 4,
    paddingHorizontal: 6,
    borderLeftWidth: 3,
    borderLeftColor: "#0f172a",
    marginTop: 8,
    marginBottom: 5,
  },
  tableHeader: {
    flexDirection: "row",
    backgroundColor: "#0f172a",
    color: "#ffffff",
    fontFamily: "Helvetica-Bold",
    fontSize: 7.5,
    paddingVertical: 4,
    paddingHorizontal: 3,
  },
  tableRow: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: "#e2e8f0",
    paddingVertical: 3.5,
    paddingHorizontal: 3,
    fontSize: 7.5,
  },
  tableRowAlt: {
    backgroundColor: "#f8fafc",
  },
  cell: {
    paddingHorizontal: 3,
    flexGrow: 1,
    flexBasis: 0,
  },
  emptyNote: {
    fontSize: 8,
    color: "#64748b",
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  markdownBox: {
    marginTop: 6,
    padding: 8,
    borderWidth: 0.75,
    borderColor: "#cbd5e1",
    borderRadius: 4,
    backgroundColor: "#ffffff",
  },
  mdHeading: {
    fontSize: 10,
    fontFamily: "Helvetica-Bold",
    marginTop: 6,
    marginBottom: 3,
    color: "#0f172a",
  },
  mdParagraph: {
    fontSize: 8.5,
    lineHeight: 1.4,
    marginBottom: 3,
    color: "#1e293b",
  },
  mdCode: {
    fontFamily: "Courier",
    fontSize: 7.5,
    backgroundColor: "#f1f5f9",
    padding: 5,
    marginVertical: 3,
    borderRadius: 2,
  },
  signatureRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 22,
    paddingTop: 10,
    borderTopWidth: 0.75,
    borderTopColor: "#cbd5e1",
  },
  sigBox: {
    width: "30%",
    alignItems: "center",
  },
  sigRole: {
    fontSize: 8,
    color: "#475569",
    marginBottom: 34,
  },
  sigLine: {
    width: "85%",
    borderBottomWidth: 0.75,
    borderBottomColor: "#0f172a",
    marginBottom: 3,
  },
  sigName: {
    fontSize: 8,
    fontFamily: "Helvetica-Bold",
  },
  footer: {
    position: "absolute",
    bottom: 18,
    left: 28,
    right: 28,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 0.5,
    borderTopColor: "#cbd5e1",
    paddingTop: 5,
    fontSize: 7,
    color: "#64748b",
  },
});

function renderMarkdownBlocks(md: string) {
  const lines = md.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let inCode = false;
  let codeBuffer: string[] = [];

  lines.forEach((line, idx) => {
    if (line.trim().startsWith("```")) {
      if (inCode) {
        elements.push(
          <Text key={`code-${idx}`} style={styles.mdCode}>
            {codeBuffer.join("\n")}
          </Text>
        );
        codeBuffer = [];
        inCode = false;
      } else {
        inCode = true;
      }
      return;
    }

    if (inCode) {
      codeBuffer.push(line);
      return;
    }

    const trimmed = line.trim();
    if (!trimmed) return;
    if (trimmed.startsWith("#")) {
      elements.push(
        <Text key={`h-${idx}`} style={styles.mdHeading}>
          {trimmed.replace(/^#+\s*/, "")}
        </Text>
      );
    } else {
      elements.push(
        <Text key={`p-${idx}`} style={styles.mdParagraph}>
          {trimmed}
        </Text>
      );
    }
  });

  if (codeBuffer.length > 0) {
    elements.push(
      <Text key="code-tail" style={styles.mdCode}>
        {codeBuffer.join("\n")}
      </Text>
    );
  }

  return elements;
}

function FormalReportPdf({ data }: { data: ReportDocumentData }) {
  const isPortrait = data.reportType === "RUNBOOK_EXPORT";

  return (
    <Document title={data.title} author={data.branding.companyName}>
      <Page
        size="A4"
        orientation={isPortrait ? "portrait" : "landscape"}
        style={styles.page}
      >
        {/* Kop Perusahaan */}
        <View style={styles.header} fixed>
          <View>
            <Text style={styles.companyName}>{data.branding.companyName}</Text>
            <Text style={styles.division}>
              {data.branding.divisionName} • {data.branding.address}
            </Text>
          </View>
          <View style={styles.docMetaBox}>
            <Text style={styles.docNumber}>{data.docNumber}</Text>
            <Text style={styles.docMetaText}>Dicetak: {data.generatedAt}</Text>
            <Text style={styles.docMetaText}>Oleh: {data.generatedBy}</Text>
          </View>
        </View>

        {/* Judul */}
        <View style={styles.titleBlock}>
          <Text style={styles.reportTitle}>{data.title}</Text>
          <Text style={styles.reportSubtitle}>
            {data.subtitle ? `${data.subtitle} • ` : ""}Filter: {data.filtersSummary}
          </Text>
        </View>

        {/* Executive KPI Cards */}
        {data.kpis.length > 0 && (
          <View style={styles.kpiRow}>
            {data.kpis.map((k, i) => (
              <View key={i} style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>{k.label}</Text>
                <Text style={styles.kpiValue}>{k.value}</Text>
              </View>
            ))}
          </View>
        )}

        {/* Table Sections */}
        {data.sections.map((section, sIdx) => (
          <View key={sIdx}>
            <Text style={styles.sectionTitle}>{section.title}</Text>
            {section.rows.length === 0 ? (
              <Text style={styles.emptyNote}>Tidak ada data untuk bagian ini.</Text>
            ) : (
              <View>
                <View style={styles.tableHeader} fixed>
                  {section.columns.map((col, cIdx) => (
                    <Text
                      key={cIdx}
                      style={[
                        styles.cell,
                        col.widthPct ? { flexGrow: col.widthPct } : {},
                      ]}
                    >
                      {col.header}
                    </Text>
                  ))}
                </View>
                {section.rows.map((row, rIdx) => (
                  <View
                    key={rIdx}
                    wrap={false}
                    style={[
                      styles.tableRow,
                      rIdx % 2 === 1 ? styles.tableRowAlt : {},
                    ]}
                  >
                    {row.map((cell, cIdx) => (
                      <Text
                        key={cIdx}
                        style={[
                          styles.cell,
                          section.columns[cIdx]?.widthPct
                            ? { flexGrow: section.columns[cIdx].widthPct }
                            : {},
                        ]}
                      >
                        {cell || "—"}
                      </Text>
                    ))}
                  </View>
                ))}
              </View>
            )}
          </View>
        ))}

        {/* Runbook Markdown Content */}
        {data.markdownContent && (
          <View style={styles.markdownBox}>
            {renderMarkdownBlocks(data.markdownContent)}
          </View>
        )}

        {/* Blok Pengesahan / Tanda Tangan */}
        <View style={styles.signatureRow} wrap={false}>
          <View style={styles.sigBox}>
            <Text style={styles.sigRole}>Disusun Oleh,</Text>
            <View style={styles.sigLine} />
            <Text style={styles.sigName}>{data.branding.signers.preparedBy}</Text>
          </View>
          <View style={styles.sigBox}>
            <Text style={styles.sigRole}>Diperiksa Oleh,</Text>
            <View style={styles.sigLine} />
            <Text style={styles.sigName}>{data.branding.signers.reviewedBy}</Text>
          </View>
          <View style={styles.sigBox}>
            <Text style={styles.sigRole}>Disetujui Oleh,</Text>
            <View style={styles.sigLine} />
            <Text style={styles.sigName}>{data.branding.signers.approvedBy}</Text>
          </View>
        </View>

        {/* Footer Otomatis */}
        <View style={styles.footer} fixed>
          <Text>CONFIDENTIAL — INTERNAL IT • {data.branding.companyName}</Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              `Halaman ${pageNumber} dari ${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
}

export async function buildFormalPdfBuffer(data: ReportDocumentData): Promise<Buffer> {
  const buf = await renderToBuffer(<FormalReportPdf data={data} />);
  return Buffer.from(buf);
}
