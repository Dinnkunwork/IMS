import type { FirewallAction, FirewallVendor } from "@prisma/client";

export interface ParsedInterface {
  name: string;
  zone?: string | null;
  ipCidr?: string | null;
  vlanNumber?: number | null;
  role?: string | null;
  status: string;
  description?: string | null;
}

export interface ParsedRule {
  externalRuleId: string;
  sequence: number;
  name: string;
  chainOrType: string;
  sourceZone?: string | null;
  sourceAddress: string;
  destZone?: string | null;
  destAddress: string;
  servicePort: string;
  action: FirewallAction;
  natEnabled: boolean;
  natDetail?: string | null;
  isEnabled: boolean;
  isLogged: boolean;
  ticketNumber?: string | null;
  businessReason?: string | null;
  rawVendorMeta?: Record<string, unknown>;
}

export interface ParsedVpnTunnel {
  name: string;
  vpnType: string;
  localGateway?: string | null;
  remoteGateway?: string | null;
  localSubnets?: string | null;
  remoteSubnets?: string | null;
  encryptionInfo?: string | null;
  status: string;
  notes?: string | null;
}

export interface ParserWarning {
  line?: number;
  message: string;
}

export interface ParsedFirewallConfig {
  vendor: Exclude<FirewallVendor, "OTHER">;
  detectedVersion?: string;
  hostname?: string;
  interfaces: ParsedInterface[];
  rules: ParsedRule[];
  vpnTunnels: ParsedVpnTunnel[];
  warnings: ParserWarning[];
}

export interface FirewallConfigParser {
  readonly vendor: Exclude<FirewallVendor, "OTHER">;
  canParse(fileName: string, content: string): boolean;
  parse(content: string): ParsedFirewallConfig;
}

export function extractTicketFromComment(comment?: string | null): {
  ticketNumber: string | null;
  cleanedReason: string | null;
} {
  if (!comment) return { ticketNumber: null, cleanedReason: null };
  const trimmed = comment.trim();
  if (!trimmed) return { ticketNumber: null, cleanedReason: null };

  const match = trimmed.match(/\b((?:CR|CHG|INC|REQ|TICKET|JIRA)[-_]?\d{2,10}(?:[-_]\d{1,10})?)\b/i);
  return {
    ticketNumber: match ? match[1].toUpperCase() : null,
    cleanedReason: trimmed,
  };
}

export interface ExistingRuleSnapshot {
  id: string;
  externalRuleId: string | null;
  name: string;
  chainOrType: string;
  sourceZone: string | null;
  sourceAddress: string;
  destZone: string | null;
  destAddress: string;
  servicePort: string;
  action: FirewallAction;
  natEnabled: boolean;
  natDetail: string | null;
  isEnabled: boolean;
  isLogged: boolean;
  ticketNumber: string | null;
  businessReason: string | null;
}

export interface RuleDiffItem {
  status: "ADDED" | "MODIFIED" | "UNCHANGED" | "REMOVED";
  externalRuleId: string;
  name: string;
  changedFields?: string[];
  incoming?: ParsedRule;
  existing?: ExistingRuleSnapshot;
}

export interface FirewallConfigDiff {
  summary: {
    added: number;
    modified: number;
    unchanged: number;
    removed: number;
    interfacesCount: number;
    vpnTunnelsCount: number;
  };
  ruleDiffs: RuleDiffItem[];
}

function normalizeCmp(v: string | null | undefined): string {
  return (v ?? "").trim();
}

export function computeFirewallRuleDiff(
  existingRules: ExistingRuleSnapshot[],
  parsed: ParsedFirewallConfig
): FirewallConfigDiff {
  const existingByKey = new Map<string, ExistingRuleSnapshot>();
  for (const r of existingRules) {
    const key = r.externalRuleId || r.name;
    existingByKey.set(key, r);
  }

  const seenKeys = new Set<string>();
  const ruleDiffs: RuleDiffItem[] = [];
  let added = 0;
  let modified = 0;
  let unchanged = 0;
  let removed = 0;

  for (const incoming of parsed.rules) {
    const key = incoming.externalRuleId;
    seenKeys.add(key);
    const existing = existingByKey.get(key);

    if (!existing) {
      added++;
      ruleDiffs.push({
        status: "ADDED",
        externalRuleId: key,
        name: incoming.name,
        incoming,
      });
      continue;
    }

    const changedFields: string[] = [];
    if (normalizeCmp(existing.name) !== normalizeCmp(incoming.name)) changedFields.push("name");
    if (normalizeCmp(existing.sourceZone) !== normalizeCmp(incoming.sourceZone)) changedFields.push("sourceZone");
    if (normalizeCmp(existing.sourceAddress) !== normalizeCmp(incoming.sourceAddress)) changedFields.push("sourceAddress");
    if (normalizeCmp(existing.destZone) !== normalizeCmp(incoming.destZone)) changedFields.push("destZone");
    if (normalizeCmp(existing.destAddress) !== normalizeCmp(incoming.destAddress)) changedFields.push("destAddress");
    if (normalizeCmp(existing.servicePort) !== normalizeCmp(incoming.servicePort)) changedFields.push("servicePort");
    if (existing.action !== incoming.action) changedFields.push("action");
    if (existing.natEnabled !== incoming.natEnabled) changedFields.push("natEnabled");
    if (normalizeCmp(existing.natDetail) !== normalizeCmp(incoming.natDetail)) changedFields.push("natDetail");
    if (existing.isEnabled !== incoming.isEnabled) changedFields.push("isEnabled");
    if (existing.isLogged !== incoming.isLogged) changedFields.push("isLogged");

    if (changedFields.length > 0) {
      modified++;
      ruleDiffs.push({
        status: "MODIFIED",
        externalRuleId: key,
        name: incoming.name,
        changedFields,
        incoming,
        existing,
      });
    } else {
      unchanged++;
      ruleDiffs.push({
        status: "UNCHANGED",
        externalRuleId: key,
        name: incoming.name,
        incoming,
        existing,
      });
    }
  }

  for (const existing of existingRules) {
    const key = existing.externalRuleId || existing.name;
    if (!seenKeys.has(key)) {
      removed++;
      ruleDiffs.push({
        status: "REMOVED",
        externalRuleId: key,
        name: existing.name,
        existing,
      });
    }
  }

  return {
    summary: {
      added,
      modified,
      unchanged,
      removed,
      interfacesCount: parsed.interfaces.length,
      vpnTunnelsCount: parsed.vpnTunnels.length,
    },
    ruleDiffs,
  };
}
