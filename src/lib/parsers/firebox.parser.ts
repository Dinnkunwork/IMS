import { FirewallAction } from "@prisma/client";
import { XMLParser } from "fast-xml-parser";
import {
  extractTicketFromComment,
  type FirewallConfigParser,
  type ParsedFirewallConfig,
  type ParsedInterface,
  type ParsedRule,
  type ParsedVpnTunnel,
  type ParserWarning,
} from "@/lib/parsers/types";

function asArray<T>(val: T | T[] | undefined | null): T[] {
  if (val == null) return [];
  return Array.isArray(val) ? val : [val];
}

function strVal(val: unknown): string {
  if (val == null) return "";
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
    return String(val).trim();
  }
  return "";
}

type XmlNode = Record<string, unknown>;

export class WatchGuardFireboxParser implements FirewallConfigParser {
  readonly vendor = "WATCHGUARD_FIREBOX" as const;

  canParse(fileName: string, content: string): boolean {
    const trimmed = content.trim();
    if (!trimmed.startsWith("<")) return false;
    if (/<profile[\s>]/i.test(trimmed) && (/<policy-list>/i.test(trimmed) || /<system-parameters>/i.test(trimmed))) {
      return true;
    }
    return fileName.toLowerCase().endsWith(".xml") && /firebox|watchguard/i.test(trimmed);
  }

  parse(content: string): ParsedFirewallConfig {
    const warnings: ParserWarning[] = [];

    // XXE disabled strictly: processEntities: false
    const parser = new XMLParser({
      ignoreAttributes: false,
      processEntities: false,
      allowBooleanAttributes: true,
      parseTagValue: false,
      trimValues: true,
    });

    let doc: XmlNode;
    try {
      doc = parser.parse(content) as XmlNode;
    } catch (err) {
      throw new Error(
        `XML WatchGuard Firebox tidak valid: ${err instanceof Error ? err.message : "parse error"}`
      );
    }

    const profile = (doc["profile"] as XmlNode) || doc;
    const sysParams = (profile["system-parameters"] as XmlNode) || {};
    const deviceConf = (sysParams["device-conf"] as XmlNode) || {};
    const hostname = strVal(deviceConf["system-name"]) || undefined;
    const detectedVersion =
      strVal(profile["@_for-version"] || profile["for-version"] || deviceConf["version"]) ||
      undefined;

    // 1. Interfaces
    const interfaces: ParsedInterface[] = [];
    const ifaceList = (profile["interface-list"] as XmlNode)?.["interface"];
    for (const rawIf of asArray(ifaceList as XmlNode | XmlNode[])) {
      const name = strVal(rawIf["name"]);
      if (!name) continue;
      const items = asArray(
        ((rawIf["if-item-list"] as XmlNode)?.["item"] as XmlNode | XmlNode[]) ||
          (rawIf["physical-if"] as XmlNode)
      );
      const firstItem = items[0] || rawIf;
      const phys = (firstItem["physical-if"] as XmlNode) || firstItem;
      const ip = strVal(phys["ip"] || rawIf["ip"]);
      const netmask = strVal(phys["netmask"] || rawIf["netmask"]);
      const zone = strVal(phys["if-property"] || rawIf["zone"] || rawIf["security-zone"]) || null;
      const vlanRaw = strVal(rawIf["vlan-id"] || phys["vlan-id"]);
      const vlanNum = vlanRaw ? Number.parseInt(vlanRaw, 10) : null;

      interfaces.push({
        name,
        zone,
        ipCidr: ip ? (netmask ? `${ip}/${netmask}` : ip) : null,
        vlanNumber: vlanNum && !Number.isNaN(vlanNum) ? vlanNum : null,
        role: zone,
        status: strVal(phys["enabled"] || rawIf["enabled"]) === "0" ? "DOWN" : "UP",
        description: strVal(rawIf["description"] || rawIf["alias"]) || null,
      });
    }

    // 2. Alias Lookup (mendukung nested alias dengan proteksi cycle)
    const aliasMembers = new Map<string, string[]>();
    const aliasList = (profile["alias-list"] as XmlNode)?.["alias"];
    for (const rawAlias of asArray(aliasList as XmlNode | XmlNode[])) {
      const name = strVal(rawAlias["name"]);
      if (!name) continue;
      const members = asArray(
        (rawAlias["alias-member-list"] as XmlNode)?.["alias-member"] as XmlNode | XmlNode[]
      );
      const resolved: string[] = [];
      for (const m of members) {
        const val =
          strVal(m["address"]) ||
          strVal(m["host-ip-addr"]) ||
          strVal(m["ip-network-addr"]) ||
          strVal(m["alias-name"]) ||
          strVal(m["interface"]);
        if (val) resolved.push(val);
      }
      if (resolved.length > 0) aliasMembers.set(name, resolved);
    }

    const resolveAlias = (name: string, depth = 0, visited = new Set<string>()): string => {
      if (depth > 4 || visited.has(name) || !aliasMembers.has(name)) return name;
      visited.add(name);
      const members = aliasMembers.get(name)!;
      const expanded = members.map((m) => resolveAlias(m, depth + 1, new Set(visited)));
      return `${name} (${expanded.join(", ")})`;
    };

    // 3. Service Lookup
    const serviceMap = new Map<string, string>();
    const serviceList = (profile["service-list"] as XmlNode)?.["service"];
    for (const rawSvc of asArray(serviceList as XmlNode | XmlNode[])) {
      const name = strVal(rawSvc["name"]);
      if (!name) continue;
      const items = asArray(
        (rawSvc["service-item"] as XmlNode | XmlNode[]) ||
          ((rawSvc["service-item-list"] as XmlNode)?.["service-item"] as XmlNode | XmlNode[])
      );
      const protoPorts: string[] = [];
      for (const item of items) {
        const member = (item["member"] as XmlNode) || item;
        const proto = strVal(member["protocol"] || member["type"]).toUpperCase();
        const port = strVal(member["server-port"] || member["port"]);
        if (proto && port) protoPorts.push(`${proto}/${port}`);
        else if (port) protoPorts.push(port);
        else if (proto) protoPorts.push(proto);
      }
      if (protoPorts.length > 0) serviceMap.set(name, protoPorts.join(", "));
    }

    // 4. Policies
    const rules: ParsedRule[] = [];
    const policyList = (profile["policy-list"] as XmlNode)?.["policy"];
    asArray(policyList as XmlNode | XmlNode[]).forEach((rawPol, idx) => {
      const name = strVal(rawPol["name"]) || `Firebox Policy #${idx + 1}`;
      const prop = strVal(rawPol["property"]);
      // Di WatchGuard Firebox XML: property "1" = Allow, "0" atau "2" = Deny/Drop
      const action =
        prop === "0" || prop.toLowerCase() === "deny"
          ? FirewallAction.DENY
          : prop === "2" || prop.toLowerCase() === "drop"
            ? FirewallAction.DROP
            : FirewallAction.ALLOW;

      const isEnabled = strVal(rawPol["enable"]) !== "0";
      const isLogged = strVal(rawPol["log"]) !== "0";

      const fromAliases = asArray(
        (rawPol["from-alias-list"] as XmlNode)?.["alias"] as unknown
      ).map(strVal).filter(Boolean);
      const toAliases = asArray(
        (rawPol["to-alias-list"] as XmlNode)?.["alias"] as unknown
      ).map(strVal).filter(Boolean);

      const svcName = strVal(rawPol["service"]) || "Any";
      const servicePort = serviceMap.has(svcName)
        ? `${svcName} (${serviceMap.get(svcName)})`
        : svcName;

      const natNode = rawPol["nat"] || rawPol["snat"] || rawPol["dnat"];
      const natEnabled = Boolean(natNode && strVal(natNode) !== "0");
      const natDetail = natEnabled
        ? strVal(typeof natNode === "object" ? (natNode as XmlNode)["name"] : natNode) || "NAT Enabled"
        : null;

      const description = strVal(rawPol["description"]) || null;
      const { ticketNumber, cleanedReason } = extractTicketFromComment(description);

      rules.push({
        externalRuleId: name,
        sequence: idx + 1,
        name,
        chainOrType: "POLICY",
        sourceZone: fromAliases.find((a) => /external|trusted|optional|dmz/i.test(a)) || null,
        sourceAddress: fromAliases.length > 0 ? fromAliases.join(", ") : "Any",
        destZone: toAliases.find((a) => /external|trusted|optional|dmz/i.test(a)) || null,
        destAddress: toAliases.length > 0 ? toAliases.join(", ") : "Any",
        servicePort,
        action,
        natEnabled,
        natDetail,
        isEnabled,
        isLogged,
        ticketNumber,
        businessReason: cleanedReason,
        rawVendorMeta: {
          resolvedFrom: fromAliases.map((a) => resolveAlias(a)),
          resolvedTo: toAliases.map((a) => resolveAlias(a)),
        },
      });
    });

    // 5. BOVPN Gateways & Tunnels (secret shared-key diabaikan!)
    const vpnTunnels: ParsedVpnTunnel[] = [];
    const gwMap = new Map<string, { local?: string; remote?: string }>();
    const gwList = (profile["bovpn-gateway-list"] as XmlNode)?.["gateway"];
    for (const gw of asArray(gwList as XmlNode | XmlNode[])) {
      const name = strVal(gw["name"]);
      if (!name) continue;
      gwMap.set(name, {
        local: strVal(gw["local-ip"] || gw["local-gw"]),
        remote: strVal(gw["remote-ip"] || gw["remote-gw"]),
      });
    }

    const tunnelList = (profile["bovpn-tunnel-list"] as XmlNode)?.["tunnel"];
    for (const tun of asArray(tunnelList as XmlNode | XmlNode[])) {
      const name = strVal(tun["name"]);
      if (!name) continue;
      const gwName = strVal(tun["gateway-name"] || tun["gateway"]);
      const gwInfo = gwMap.get(gwName);
      vpnTunnels.push({
        name,
        vpnType: "IPSEC_S2S",
        localGateway: gwInfo?.local || gwName || null,
        remoteGateway: gwInfo?.remote || null,
        localSubnets: strVal(tun["local-subnet"] || tun["local-ip"]) || null,
        remoteSubnets: strVal(tun["remote-subnet"] || tun["remote-ip"]) || null,
        encryptionInfo: strVal(tun["phase2-proposal"]) || "BOVPN IPSec",
        status: strVal(tun["enable"]) === "0" ? "DISABLED" : "ACTIVE",
        notes: strVal(tun["description"]) || null,
      });
    }

    if (rules.length === 0 && interfaces.length === 0) {
      warnings.push({
        message: "Tidak ditemukan node '<policy-list>' atau '<interface-list>' pada XML WatchGuard Firebox.",
      });
    }

    return {
      vendor: "WATCHGUARD_FIREBOX",
      detectedVersion,
      hostname,
      interfaces,
      rules,
      vpnTunnels,
      warnings,
    };
  }
}
