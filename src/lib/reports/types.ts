import type { ReportFormat, ReportType } from "@prisma/client";

export interface CompanyBrandingConfig {
  companyName: string;
  divisionName: string;
  address: string;
  logoObjectKey: string | null;
  signers: {
    preparedBy: string;
    reviewedBy: string;
    approvedBy: string;
  };
}

export const DEFAULT_BRANDING: CompanyBrandingConfig = {
  companyName: "PT Infrastruktur Internal",
  divisionName: "Divisi IT Infrastructure & Operations",
  address: "Data Center Pusat",
  logoObjectKey: null,
  signers: {
    preparedBy: "Infra Engineer",
    reviewedBy: "IT Infrastructure Lead",
    approvedBy: "Head of IT",
  },
};

export interface ReportKpiItem {
  label: string;
  value: string;
}

export interface ReportTableSection {
  title: string;
  sheetName: string;
  columns: Array<{ header: string; widthPct?: number }>;
  rows: string[][];
}

export interface ReportDocumentData {
  docNumber: string;
  reportType: ReportType;
  title: string;
  subtitle?: string;
  generatedAt: string;
  generatedBy: string;
  filtersSummary: string;
  branding: CompanyBrandingConfig;
  kpis: ReportKpiItem[];
  sections: ReportTableSection[];
  markdownContent?: string;
}

export interface GenerateReportInput {
  reportType: ReportType;
  format: ReportFormat;
  siteId?: string | null;
  category?: string | null;
  status?: string | null;
  environment?: string | null;
  expiryDays?: number;
  runbookId?: string | null;
}
