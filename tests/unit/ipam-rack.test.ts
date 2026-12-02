import { describe, expect, it } from "vitest";
import {
  bigIntToIp,
  doCidrsOverlap,
  ipToBigInt,
  isIpInCidr,
  parseCidr,
  validateRackPlacement,
} from "@/lib/ipam/cidr";

describe("IPAM CIDR Engine", () => {
  it("parses IPv4 /24 accurately and normalizes non-network host input", () => {
    const info = parseCidr("10.10.20.55/24");
    expect(info.normalizedCidr).toBe("10.10.20.0/24");
    expect(info.ipVersion).toBe(4);
    expect(info.networkAddress).toBe("10.10.20.0");
    expect(info.broadcastAddress).toBe("10.10.20.255");
    expect(info.firstUsable).toBe("10.10.20.1");
    expect(info.lastUsable).toBe("10.10.20.254");
    expect(info.usableHosts).toBe(254);
  });

  it("handles RFC 3021 /31 and /32 edge cases", () => {
    const p2p = parseCidr("192.168.100.0/31");
    expect(p2p.usableHosts).toBe(2);
    expect(p2p.firstUsable).toBe("192.168.100.0");
    expect(p2p.lastUsable).toBe("192.168.100.1");

    const host = parseCidr("172.16.0.10/32");
    expect(host.usableHosts).toBe(1);
    expect(host.firstUsable).toBe("172.16.0.10");
  });

  it("sorts IP addresses numerically via BigInt round-trip", () => {
    const ips = ["10.0.0.100", "10.0.0.2", "10.0.0.10", "10.0.0.1"];
    const sorted = ips
      .map((ip) => ipToBigInt(ip))
      .sort((a, b) => (a.value < b.value ? -1 : a.value > b.value ? 1 : 0))
      .map((x) => bigIntToIp(x.value, x.version));

    expect(sorted).toEqual(["10.0.0.1", "10.0.0.2", "10.0.0.10", "10.0.0.100"]);
  });

  it("validates IP containment and subnet overlap", () => {
    expect(isIpInCidr("10.10.20.15", "10.10.20.0/24")).toBe(true);
    expect(isIpInCidr("10.10.21.15", "10.10.20.0/24")).toBe(false);

    expect(doCidrsOverlap("10.10.0.0/16", "10.10.20.0/24")).toBe(true);
    expect(doCidrsOverlap("10.10.20.0/24", "10.10.21.0/24")).toBe(false);
  });

  it("supports IPv6 CIDR parsing and containment", () => {
    const v6 = parseCidr("2001:db8:abcd::/64");
    expect(v6.ipVersion).toBe(6);
    expect(isIpInCidr("2001:db8:abcd::1", "2001:db8:abcd::/64")).toBe(true);
    expect(isIpInCidr("2001:db8:ffff::1", "2001:db8:abcd::/64")).toBe(false);
  });
});

describe("Rack Elevation Placement Validation", () => {
  const existing = [
    { id: "a1", name: "Core Switch", uStart: 40, uHeight: 2 }, // U40-U41
    { id: "a2", name: "Proxmox Host 1", uStart: 10, uHeight: 4 }, // U10-U13
  ];

  it("accepts non-overlapping slot within rack height", () => {
    const res = validateRackPlacement({
      uStart: 14,
      uHeight: 2,
      totalUnits: 42,
      existingAssets: existing,
    });
    expect(res.valid).toBe(true);
  });

  it("rejects overlapping U slot", () => {
    const res = validateRackPlacement({
      uStart: 12,
      uHeight: 2,
      totalUnits: 42,
      existingAssets: existing,
    });
    expect(res.valid).toBe(false);
    if (!res.valid) {
      expect(res.conflictAsset?.id).toBe("a2");
    }
  });

  it("rejects placement exceeding rack capacity", () => {
    const res = validateRackPlacement({
      uStart: 41,
      uHeight: 3,
      totalUnits: 42,
      existingAssets: existing,
    });
    expect(res.valid).toBe(false);
  });

  it("allows updating existing asset in place when ignoreAssetId is set", () => {
    const res = validateRackPlacement({
      uStart: 10,
      uHeight: 4,
      totalUnits: 42,
      existingAssets: existing,
      ignoreAssetId: "a2",
    });
    expect(res.valid).toBe(true);
  });
});
