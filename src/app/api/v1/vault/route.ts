import { CredentialType, EnvironmentType } from "@prisma/client";
import { type NextRequest } from "next/server";
import { handleApiError, jsonCreated, jsonOk, parseJsonBody } from "@/lib/api-handler";
import { requirePermission } from "@/lib/auth/session";
import { createCredential, listCredentials } from "@/services/vault.service";
import { credentialCreateSchema } from "@/types/vault-runbook.schemas";

export async function GET(req: NextRequest) {
  try {
    await requirePermission("vault:read_meta", req.headers);
    const sp = req.nextUrl.searchParams;
    const type = sp.get("type") as CredentialType | null;
    const environment = sp.get("environment") as EnvironmentType | null;
    const search = sp.get("search") || undefined;

    const items = await listCredentials({
      search,
      type: type && Object.values(CredentialType).includes(type) ? type : undefined,
      environment:
        environment && Object.values(EnvironmentType).includes(environment)
          ? environment
          : undefined,
    });
    return jsonOk(items);
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const ctx = await requirePermission("vault:write", req.headers);
    const body = await parseJsonBody(req, credentialCreateSchema);
    const created = await createCredential(body, ctx.actor);
    return jsonCreated(created);
  } catch (err) {
    return handleApiError(err);
  }
}
