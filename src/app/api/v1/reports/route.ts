import { ReportFormat, ReportType } from "@prisma/client";
import { type NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, jsonCreated, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { hasPermission } from "@/lib/auth/rbac";
import { requirePermission } from "@/lib/auth/session";
import { ForbiddenError } from "@/lib/utils";
import {
  generateAndArchiveReport,
  listReportHistory,
} from "@/services/report.service";

const generateReportSchema = z.object({
  reportType: z.nativeEnum(ReportType),
  format: z.nativeEnum(ReportFormat).default(ReportFormat.PDF),
  siteId: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  status: z.string().nullable().optional(),
  environment: z.string().nullable().optional(),
  expiryDays: z.coerce.number().int().min(7).max(365).optional(),
  runbookId: z.string().nullable().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const ctx = await requirePermission("reports:read_basic", req.headers);
    const items = await listReportHistory({
      canReadAll: hasPermission(ctx.user.role, "reports:read_all"),
    });
    return jsonOk(items);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("reports:generate", req.headers);
    const body = await parseJsonBody(req, generateReportSchema);

    if (
      (body.reportType === ReportType.FIREWALL_AUDIT ||
        body.reportType === ReportType.EXPIRY_COMPLIANCE) &&
      !hasPermission(ctx.user.role, "reports:read_all")
    ) {
      throw new ForbiddenError("Role Anda tidak memiliki izin untuk menghasilkan report audit sensitif.");
    }

    const result = await generateAndArchiveReport(body, ctx.actor, {
      includeUnpublishedRunbooks: hasPermission(ctx.user.role, "runbooks:read_all"),
    });
    return jsonCreated({
      id: result.history.id,
      title: result.history.title,
      format: result.history.format,
      fileSizeBytes: result.history.fileSizeBytes,
      downloadUrl: `/api/v1/reports/${result.history.id}/download`,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
