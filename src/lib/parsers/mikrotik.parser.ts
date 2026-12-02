import crypto from "node:crypto";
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

const SENSITIVE_MIKROTIK_KEYS = new Set([
  "secret",
  "password",
  "preshared-key",
  "private-key",
  "passphrase",
  "wpa-pre-shared-key",
  "wpa2-pre-shared-key",
]);

function joinRouterOsLines(content: string): string[] {
  const rawLines = content.split(/\r?\n/);
  const logical: string[] = [];
  let buffer = "";

  for (const raw of rawLines) {
    const trimmedRight = raw.trimEnd();
    if (trimmedRight.endsWith("\\") && !trimmedRight.trimStart().startsWith("#")) {
      buffer += trimmedRight.slice(0, -1);
    } else {
      buffer += raw;
      logical.push(buffer.trim());
      buffer = "";
    }
  }
  if (buffer.trim()) logical.push(buffer.trim());
  return logical;
}

function parseRouterOsArgs(argsStr: string): Record<string, string> {
  const result: Record<string, string> = {};
  let i = 0;
  const len = argsStr.length;

  while (i < len) {
    while (i < len && /\s/.test(argsStr[i])) i++;
    if (i >= len) break;

    const keyStart = i;
    while (i < len && argsStr[i] !== "=" && !/\s/.test(argsStr[i])) i++;
    const key = argsStr.slice(keyStart, i).toLowerCase();

    if (i >= len || argsStr[i] !== "=") {
      // Flag tanpa '='
      continue;
    }
    i++; // skip '='

    let value = "";
    if (i < len && argsStr[i] === '"') {
      i++; // skip opening quote
      while (i < len) {
        if (argsStr[i] === "\\" && i + 1 < len) {
          value += argsStr[i + 1];
          i += 2;
        } else if (argsStr[i] === '"') {
          i++;
          break;
        } else {
          value += argsStr[i];
          i++;
        }
      }
    } else {
      const valStart = i;
      while (i < len && !/\s/.test(argsStr[i])) i++;
      value = argsStr.slice(valStart, i);
    }

    if (!SENSITIVE_MIKROTIK_KEYS.has(key)) {
      result[key] = value;
    }
  }

  return result;
}

function mapMikrotikAction(raw?: string): FirewallAction {
  switch ((raw || "accept").toLowerCase()) {
    case "accept":
    case "fasttrack-connection":
    case "passthrough":
    case "return":
    case "jump":
    case "dst-nat":
    case "src-nat":
    case "masquerade":
    case "netmap":
      return FirewallAction.ALLOW;
    case "drop":
      return FirewallAction.DROP;
    case "reject":
    case "tarpit":
      return FirewallAction.REJECT;
    default:
      return FirewallAction.DENY;
  }
}

function stableRuleId(seed: string): string {
  return "mt-" + crypto.createHash("sha1").update(seed).digest("hex").slice(0, 10);
}

export class MikroTikParser implements FirewallConfigParser {
  readonly vendor = "MIKROTIK" as const;

  canParse(fileName: string, content: string): boolean {
    if (/by RouterOS/i.test(content)) return true;
    if (/^\/ip\s+firewall\s+(filter|nat)\b/m.test(content)) return true;
    if (fileName.toLowerCase().endsWith(".rsc")) return true;
    return false;
  }

  parse(content: string): ParsedFirewallConfig {
    const warnings: ParserWarning[] = [];
    const lines = joinRouterOsLines(content);

    let detectedVersion: string | undefined;
    let hostname: string | undefined;
    let currentSection = "";

    const ifaceMap = new Map<string, ParsedInterface>();
    const addrLists = new Map<string, string[]>();
    const rules: ParsedRule[] = [];
    const vpnTunnels: ParsedVpnTunnel[] = [];
    let ruleSeq = 0;

    for (const line of lines) {
      if (!line) continue;

      if (line.startsWith("#")) {
        const verMatch = line.match(/by RouterOS\s+([^\s]+)/i);
        if (verMatch) detectedVersion = `RouterOS ${verMatch[1]}`;
        continue;
      }

      if (line.startsWith("/")) {
        // Section bisa berupa "/ip firewall filter" atau inline "/system identity set name=..."
        const cmdIdx = line.search(/\s+(add|set)\s+/);
        if (cmdIdx !== -1) {
          currentSection = line.slice(0, cmdIdx).trim().toLowerCase();
          const cmdRest = line.slice(cmdIdx).trim();
          this.processCommand(
            currentSection,
            cmdRest,
            { ifaceMap, addrLists, rules, vpnTunnels },
            () => ++ruleSeq,
            (h) => {
              hostname = h;
            }
          );
        } else {
          currentSection = line.trim().toLowerCase();
        }
        continue;
      }

      if (line.startsWith("add ") || line.startsWith("set ")) {
        this.processCommand(
          currentSection,
          line,
          { ifaceMap, addrLists, rules, vpnTunnels },
          () => ++ruleSeq,
          (h) => {
            hostname = h;
          }
        );
      }
    }

    const interfaces = Array.from(ifaceMap.values());
    if (rules.length === 0 && interfaces.length === 0) {
      warnings.push({
        message: "Tidak ditemukan perintah '/ip firewall filter', '/ip firewall nat', atau '/ip address' pada file MikroTik.",
      });
    }

    return {
      vendor: "MIKROTIK",
      detectedVersion,
      hostname,
      interfaces,
      rules,
      vpnTunnels,
      warnings,
    };
  }

  private processCommand(
    section: string,
    cmdLine: string,
    state: {
      ifaceMap: Map<string, ParsedInterface>;
      addrLists: Map<string, string[]>;
      rules: ParsedRule[];
      vpnTunnels: ParsedVpnTunnel[];
    },
    nextSeq: () => number,
    setHostname: (h: string) => void
  ) {
    const spaceIdx = cmdLine.indexOf(" ");
    if (spaceIdx === -1) return;
    const args = parseRouterOsArgs(cmdLine.slice(spaceIdx + 1));

    if (section === "/system identity" && args["name"]) {
      setHostname(args["name"]);
      return;
    }

    if (
      section === "/interface ethernet" ||
      section === "/interface vlan" ||
      section === "/interface bridge" ||
      section === "/interface wireguard"
    ) {
      const name = args["name"] || args["default-name"];
      if (!name) return;
      const existing = state.ifaceMap.get(name);
      const vlanNum = args["vlan-id"] ? Number.parseInt(args["vlan-id"], 10) : null;
      state.ifaceMap.set(name, {
        name,
        zone: section.includes("wireguard") ? "VPN" : existing?.zone || null,
        ipCidr: existing?.ipCidr || null,
        vlanNumber: vlanNum && !Number.isNaN(vlanNum) ? vlanNum : existing?.vlanNumber || null,
        role: section.replace("/interface ", "").toUpperCase(),
        status: args["disabled"] === "yes" ? "DOWN" : "UP",
        description: args["comment"] || existing?.description || null,
      });
      return;
    }

    if (section === "/ip address" && args["interface"] && args["address"]) {
      const name = args["interface"];
      const existing = state.ifaceMap.get(name);
      state.ifaceMap.set(name, {
        name,
        zone: existing?.zone || null,
        ipCidr: args["address"],
        vlanNumber: existing?.vlanNumber || null,
        role: existing?.role || null,
        status: args["disabled"] === "yes" ? "DOWN" : existing?.status || "UP",
        description: args["comment"] || existing?.description || null,
      });
      return;
    }

    if (section === "/ip firewall address-list" && args["list"] && args["address"]) {
      const arr = state.addrLists.get(args["list"]) ?? [];
      arr.push(args["address"]);
      state.addrLists.set(args["list"], arr);
      return;
    }

    if (section === "/ip firewall filter") {
      const seq = nextSeq();
      const chain = (args["chain"] || "forward").toUpperCase();
      const rawAction = args["action"] || "accept";
      const srcAddr =
        args["src-address"] ||
        (args["src-address-list"] ? `list:${args["src-address-list"]}` : "any");
      const dstAddr =
        args["dst-address"] ||
        (args["dst-address-list"] ? `list:${args["dst-address-list"]}` : "any");
      const proto = args["protocol"] || "any";
      const port = args["dst-port"] || args["port"] || "";
      const servicePort = port ? `${proto}/${port}` : proto;
      const comment = args["comment"] || null;
      const { ticketNumber, cleanedReason } = extractTicketFromComment(comment);

      const externalRuleId = stableRuleId(
        `filter|${chain}|${comment || seq}|${srcAddr}|${dstAddr}|${servicePort}|${rawAction}`
      );

      state.rules.push({
        externalRuleId,
        sequence: seq,
        name: comment || `Filter ${chain} #${seq}`,
        chainOrType: `FILTER_${chain}`,
        sourceZone: args["in-interface"] || args["in-interface-list"] || null,
        sourceAddress: srcAddr,
        destZone: args["out-interface"] || args["out-interface-list"] || null,
        destAddress: dstAddr,
        servicePort,
        action: mapMikrotikAction(rawAction),
        natEnabled: false,
        natDetail: null,
        isEnabled: args["disabled"] !== "yes",
        isLogged: args["log"] === "yes",
        ticketNumber,
        businessReason: cleanedReason,
        rawVendorMeta: { routerOsAction: rawAction, connectionState: args["connection-state"] },
      });
      return;
    }

    if (section === "/ip firewall nat") {
      const seq = nextSeq();
      const chain = (args["chain"] || "dstnat").toUpperCase();
      const rawAction = args["action"] || "masquerade";
      const srcAddr = args["src-address"] || args["src-address-list"] || "any";
      const dstAddr = args["dst-address"] || args["dst-address-list"] || "any";
      const proto = args["protocol"] || "any";
      const port = args["dst-port"] || "";
      const servicePort = port ? `${proto}/${port}` : proto;
      const toAddr = args["to-addresses"] || "";
      const toPorts = args["to-ports"] ? `:${args["to-ports"]}` : "";
      const natDetail = toAddr ? `${rawAction} -> ${toAddr}${toPorts}` : rawAction;
      const comment = args["comment"] || null;
      const { ticketNumber, cleanedReason } = extractTicketFromComment(comment);

      const externalRuleId = stableRuleId(
        `nat|${chain}|${comment || seq}|${srcAddr}|${dstAddr}|${servicePort}|${natDetail}`
      );

      state.rules.push({
        externalRuleId,
        sequence: seq,
        name: comment || `NAT ${chain} #${seq}`,
        chainOrType: `NAT_${chain}`,
        sourceZone: args["in-interface"] || args["in-interface-list"] || null,
        sourceAddress: srcAddr,
        destZone: args["out-interface"] || args["out-interface-list"] || null,
        destAddress: dstAddr,
        servicePort,
        action: FirewallAction.ALLOW,
        natEnabled: true,
        natDetail,
        isEnabled: args["disabled"] !== "yes",
        isLogged: args["log"] === "yes",
        ticketNumber,
        businessReason: cleanedReason,
        rawVendorMeta: { routerOsAction: rawAction },
      });
      return;
    }

    if (section === "/ip ipsec peer") {
      state.vpnTunnels.push({
        name: args["name"] || args["comment"] || `ipsec-${state.vpnTunnels.length + 1}`,
        vpnType: "IPSEC_S2S",
        localGateway: args["local-address"] || null,
        remoteGateway: args["address"] || null,
        encryptionInfo: args["exchange-mode"] ? `IPSec ${args["exchange-mode"]}` : "IPSec",
        status: args["disabled"] === "yes" ? "DISABLED" : "ACTIVE",
        notes: args["comment"] || null,
      });
      return;
    }

    if (section === "/interface wireguard peers") {
      state.vpnTunnels.push({
        name: args["comment"] || args["interface"] || `wg-peer-${state.vpnTunnels.length + 1}`,
        vpnType: "WIREGUARD",
        localGateway: args["interface"] || null,
        remoteGateway: args["endpoint-address"]
          ? `${args["endpoint-address"]}${args["endpoint-port"] ? `:${args["endpoint-port"]}` : ""}`
          : null,
        remoteSubnets: args["allowed-address"] || null,
        encryptionInfo: "WireGuard (ChaCha20-Poly1305)",
        status: args["disabled"] === "yes" ? "DISABLED" : "ACTIVE",
        notes: args["comment"] || null,
      });
    }
  }
}
