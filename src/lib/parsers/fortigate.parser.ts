import { FirewallAction } from "@prisma/client";
import {
  extractTicketFromComment,
  type FirewallConfigParser,
  type ParsedFirewallConfig,
  type ParsedInterface,
  type ParsedRule,
  type ParsedVpnTunnel,
  type ParserWarning,
} from "@/lib/parsers/types";

const SENSITIVE_FORTI_KEYS = new Set([
  "password",
  "psksecret",
  "private-key",
  "secret",
  "auth-pwd",
  "priv-pwd",
  "passwd",
  "key",
]);

function tokenizeFortiValues(raw: string): string[] {
  const tokens: string[] = [];
  const regex = /"((?:[^"\\]|\\.)*)"|(\S+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(raw)) !== null) {
    tokens.push(match[1] !== undefined ? match[1].replace(/\\"/g, '"') : match[2]);
  }
  return tokens;
}

function subnetMaskToPrefix(mask: string): number | null {
  const parts = mask.split(".").map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return null;
  }
  let bits = 0;
  for (const p of parts) {
    bits += p.toString(2).split("1").length - 1;
  }
  return bits;
}

function formatFortiIpMask(tokens: string[]): string | null {
  if (tokens.length >= 2) {
    const prefix = subnetMaskToPrefix(tokens[1]);
    if (prefix !== null) return `${tokens[0]}/${prefix}`;
  }
  return tokens[0] || null;
}

interface FortiEntry {
  id: string;
  fields: Record<string, string[]>;
}

export class FortiGateParser implements FirewallConfigParser {
  readonly vendor = "FORTIGATE" as const;

  canParse(fileName: string, content: string): boolean {
    if (/^#config-version=/m.test(content)) return true;
    if (/^\s*config\s+firewall\s+policy\b/m.test(content)) return true;
    if (fileName.toLowerCase().endsWith(".conf") && /^\s*config\s+system\s+/m.test(content)) {
      return true;
    }
    return false;
  }

  parse(content: string): ParsedFirewallConfig {
    const warnings: ParserWarning[] = [];
    const lines = content.split(/\r?\n/);

    let detectedVersion: string | undefined;
    let hostname: string | undefined;

    const blocks = new Map<string, FortiEntry[]>();
    const configStack: string[] = [];
    let currentEntry: FortiEntry | null = null;
    let currentGlobalSection: string | null = null;

    for (let idx = 0; idx < lines.length; idx++) {
      const line = lines[idx].trim();
      if (!line) continue;

      if (line.startsWith("#config-version=")) {
        detectedVersion = line.replace("#config-version=", "").trim();
        continue;
      }
      if (line.startsWith("#")) continue;

      if (line.startsWith("config ")) {
        const section = line.slice(7).trim();
        configStack.push(section);
        currentEntry = null;
        currentGlobalSection = section;
        continue;
      }

      if (line === "end") {
        configStack.pop();
        currentEntry = null;
        currentGlobalSection = configStack[configStack.length - 1] ?? null;
        continue;
      }

      if (line.startsWith("edit ")) {
        const entryId = tokenizeFortiValues(line.slice(5))[0] || "";
        currentEntry = { id: entryId, fields: {} };
        continue;
      }

      if (line === "next") {
        if (currentEntry && configStack.length > 0) {
          const sectionKey = configStack.join(" > ");
          const list = blocks.get(sectionKey) ?? [];
          list.push(currentEntry);
          blocks.set(sectionKey, list);
        }
        currentEntry = null;
        continue;
      }

      if (line.startsWith("set ")) {
        const rest = line.slice(4).trim();
        const firstSpace = rest.indexOf(" ");
        if (firstSpace === -1) continue;
        const key = rest.slice(0, firstSpace).toLowerCase();
        const valRaw = rest.slice(firstSpace + 1).trim();

        // Redaksi keras untuk secret/password/PSK vendor
        if (SENSITIVE_FORTI_KEYS.has(key) || valRaw.startsWith("ENC ")) {
          continue;
        }

        const values = tokenizeFortiValues(valRaw);

        if (currentGlobalSection === "system global" && key === "hostname") {
          hostname = values[0];
        } else if (currentEntry) {
          currentEntry.fields[key] = values;
        }
      }
    }

    // 1. Address & Addrgrp lookup
    const addrMap = new Map<string, string>();
    for (const entry of blocks.get("firewall address") ?? []) {
      const subnet = entry.fields["subnet"];
      if (subnet) {
        const cidr = formatFortiIpMask(subnet);
        if (cidr) addrMap.set(entry.id, cidr);
      } else if (entry.fields["fqdn"]?.[0]) {
        addrMap.set(entry.id, entry.fields["fqdn"][0]);
      }
    }
    for (const entry of blocks.get("firewall addrgrp") ?? []) {
      const members = entry.fields["member"] ?? [];
      if (members.length > 0) {
        addrMap.set(entry.id, members.join(", "));
      }
    }

    // 2. VIP (DNAT) lookup
    const vipMap = new Map<string, string>();
    for (const entry of blocks.get("firewall vip") ?? []) {
      const extip = entry.fields["extip"]?.[0];
      const mappedip = entry.fields["mappedip"]?.[0];
      const extport = entry.fields["extport"]?.[0];
      const mappedport = entry.fields["mappedport"]?.[0];
      if (extip && mappedip) {
        const portPart = extport && mappedport ? ` (${extport}->${mappedport})` : "";
        vipMap.set(entry.id, `VIP ${extip} -> ${mappedip}${portPart}`);
      }
    }

    // 3. Interfaces
    const interfaces: ParsedInterface[] = [];
    for (const entry of blocks.get("system interface") ?? []) {
      const ipTokens = entry.fields["ip"];
      const ipCidr = ipTokens ? formatFortiIpMask(ipTokens) : null;
      const vlanRaw = entry.fields["vlanid"]?.[0];
      const vlanNumber = vlanRaw ? Number.parseInt(vlanRaw, 10) : null;
      const status = entry.fields["status"]?.[0]?.toLowerCase() === "down" ? "DOWN" : "UP";

      interfaces.push({
        name: entry.id,
        zone: entry.fields["role"]?.[0]?.toUpperCase() || null,
        ipCidr: ipCidr && !ipCidr.startsWith("0.0.0.0") ? ipCidr : null,
        vlanNumber: vlanNumber && !Number.isNaN(vlanNumber) ? vlanNumber : null,
        role: entry.fields["role"]?.[0]?.toUpperCase() || null,
        status,
        description: entry.fields["alias"]?.[0] || entry.fields["description"]?.[0] || null,
      });
    }

    // 4. Firewall Policies
    const rules: ParsedRule[] = [];
    const policyEntries = blocks.get("firewall policy") ?? [];
    policyEntries.forEach((entry, index) => {
      const srcIntf = (entry.fields["srcintf"] ?? []).join(", ");
      const dstIntf = (entry.fields["dstintf"] ?? []).join(", ");
      const srcAddrTokens = entry.fields["srcaddr"] ?? ["all"];
      const dstAddrTokens = entry.fields["dstaddr"] ?? ["all"];
      const services = (entry.fields["service"] ?? ["ALL"]).join(", ");
      const rawAction = (entry.fields["action"]?.[0] || "deny").toLowerCase();
      const action =
        rawAction === "accept" ? FirewallAction.ALLOW : FirewallAction.DENY;

      const natEnabled =
        entry.fields["nat"]?.[0]?.toLowerCase() === "enable" ||
        dstAddrTokens.some((d) => vipMap.has(d));

      const vipDetails = dstAddrTokens
        .map((d) => vipMap.get(d))
        .filter((v): v is string => Boolean(v));
      const poolName = entry.fields["poolname"]?.join(", ");
      const natParts = [
        entry.fields["nat"]?.[0]?.toLowerCase() === "enable"
          ? poolName
            ? `SNAT Pool: ${poolName}`
            : "SNAT (Outgoing Interface)"
          : null,
        ...vipDetails,
      ].filter(Boolean);

      const isEnabled = entry.fields["status"]?.[0]?.toLowerCase() !== "disable";
      const logTraffic = (entry.fields["logtraffic"]?.[0] || "utm").toLowerCase();
      const isLogged = logTraffic !== "disable";

      const comments = entry.fields["comments"]?.join(" ") || null;
      const { ticketNumber, cleanedReason } = extractTicketFromComment(comments);

      const resolvedSrc = srcAddrTokens.map((a) =>
        addrMap.has(a) ? `${a} (${addrMap.get(a)})` : a
      );
      const resolvedDst = dstAddrTokens.map((a) =>
        addrMap.has(a) ? `${a} (${addrMap.get(a)})` : a
      );

      rules.push({
        externalRuleId: entry.id || String(index + 1),
        sequence: index + 1,
        name: entry.fields["name"]?.[0] || `Policy #${entry.id || index + 1}`,
        chainOrType: "POLICY",
        sourceZone: srcIntf || null,
        sourceAddress: srcAddrTokens.join(", "),
        destZone: dstIntf || null,
        destAddress: dstAddrTokens.join(", "),
        servicePort: services,
        action,
        natEnabled,
        natDetail: natParts.length > 0 ? natParts.join(" | ") : null,
        isEnabled,
        isLogged,
        ticketNumber,
        businessReason: cleanedReason,
        rawVendorMeta: {
          resolvedSrc,
          resolvedDst,
          schedule: entry.fields["schedule"]?.[0] || "always",
        },
      });
    });

    // 5. IPSec VPN Tunnels
    const vpnTunnels: ParsedVpnTunnel[] = [];
    const phase2ByP1 = new Map<string, { src: string[]; dst: string[]; proposals: string[] }>();
    for (const p2 of blocks.get("vpn ipsec phase2-interface") ?? []) {
      const p1Name = p2.fields["phase1name"]?.[0];
      if (!p1Name) continue;
      const bucket = phase2ByP1.get(p1Name) ?? { src: [], dst: [], proposals: [] };
      const srcSub = p2.fields["src-subnet"] ? formatFortiIpMask(p2.fields["src-subnet"]) : null;
      const dstSub = p2.fields["dst-subnet"] ? formatFortiIpMask(p2.fields["dst-subnet"]) : null;
      if (srcSub) bucket.src.push(srcSub);
      if (dstSub) bucket.dst.push(dstSub);
      if (p2.fields["proposal"]) bucket.proposals.push(p2.fields["proposal"].join(" "));
      phase2ByP1.set(p1Name, bucket);
    }

    for (const p1 of blocks.get("vpn ipsec phase1-interface") ?? []) {
      const p2 = phase2ByP1.get(p1.id);
      vpnTunnels.push({
        name: p1.id,
        vpnType: "IPSEC_S2S",
        localGateway: p1.fields["interface"]?.[0] || null,
        remoteGateway: p1.fields["remote-gw"]?.[0] || null,
        localSubnets: p2 && p2.src.length > 0 ? p2.src.join(", ") : null,
        remoteSubnets: p2 && p2.dst.length > 0 ? p2.dst.join(", ") : null,
        encryptionInfo: [
          p1.fields["ike-version"]?.[0] ? `IKEv${p1.fields["ike-version"][0]}` : null,
          p1.fields["proposal"]?.join(" ") || null,
        ]
          .filter(Boolean)
          .join(" ") || null,
        status: "ACTIVE",
        notes: p1.fields["comments"]?.join(" ") || null,
      });
    }

    if (rules.length === 0 && interfaces.length === 0) {
      warnings.push({
        message: "Tidak ditemukan blok 'config firewall policy' atau 'config system interface' pada file FortiGate.",
      });
    }

    return {
      vendor: "FORTIGATE",
      detectedVersion,
      hostname,
      interfaces,
      rules,
      vpnTunnels,
      warnings,
    };
  }
}
