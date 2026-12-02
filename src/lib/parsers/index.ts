import type { FirewallVendor } from "@prisma/client";
import { ValidationError } from "@/lib/utils";
import { WatchGuardFireboxParser } from "@/lib/parsers/firebox.parser";
import { FortiGateParser } from "@/lib/parsers/fortigate.parser";
import { MikroTikParser } from "@/lib/parsers/mikrotik.parser";
import type { FirewallConfigParser, ParsedFirewallConfig } from "@/lib/parsers/types";

const PARSERS: FirewallConfigParser[] = [
  new FortiGateParser(),
  new MikroTikParser(),
  new WatchGuardFireboxParser(),
];

export function parseFirewallConfig(
  fileName: string,
  content: string,
  vendorHint?: FirewallVendor
): ParsedFirewallConfig {
  if (!content.trim()) {
    throw new ValidationError("File konfigurasi firewall kosong.");
  }

  if (vendorHint && vendorHint !== "OTHER") {
    const hinted = PARSERS.find((p) => p.vendor === vendorHint);
    if (hinted) {
      return hinted.parse(content);
    }
  }

  const matched = PARSERS.find((p) => p.canParse(fileName, content));
  if (!matched) {
    throw new ValidationError(
      `Format file "${fileName}" tidak dikenali. Vendor yang didukung: FortiGate (.conf), MikroTik (.rsc), WatchGuard Firebox (.xml).`
    );
  }

  return matched.parse(content);
}
