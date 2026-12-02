import { FirewallAction } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { parseFirewallConfig } from "@/lib/parsers";
import { computeFirewallRuleDiff } from "@/lib/parsers/types";

const FORTIGATE_FIXTURE = `#config-version=FG200F-7.4.5-FW-build2662
config system global
    set hostname "FG-DC-JKT-01"
end
config system interface
    edit "wan1"
        set ip 203.0.113.10 255.255.255.248
        set role wan
        set alias "ISP Primary"
    next
    edit "vlan20"
        set ip 10.10.20.1 255.255.255.0
        set vlanid 20
        set role lan
    next
end
config firewall address
    edit "SRV_ERP"
        set subnet 10.10.20.15 255.255.255.255
    next
end
config firewall vip
    edit "VIP_ERP_HTTPS"
        set extip 203.0.113.11
        set mappedip "10.10.20.15"
        set extport 443
        set mappedport 8443
    next
end
config firewall policy
    edit 12
        set name "Allow-ERP-Inbound"
        set srcintf "wan1"
        set dstintf "vlan20"
        set srcaddr "all"
        set dstaddr "VIP_ERP_HTTPS"
        set action accept
        set service "HTTPS"
        set logtraffic all
        set comments "Publikasi ERP sesuai CR-2026-101"
    next
    edit 99
        set name "Block-Legacy"
        set srcintf "vlan20"
        set dstintf "wan1"
        set srcaddr "SRV_ERP"
        set dstaddr "all"
        set action deny
        set status disable
        set service "TELNET"
    next
end
config vpn ipsec phase1-interface
    edit "VPN-HQ-DR"
        set interface "wan1"
        set ike-version 2
        set proposal aes256-sha256
        set remote-gw 198.51.100.20
        set psksecret ENC SUPER_SECRET_DO_NOT_LEAK_123
    next
end
config vpn ipsec phase2-interface
    edit "VPN-HQ-DR-P2"
        set phase1name "VPN-HQ-DR"
        set src-subnet 10.10.20.0 255.255.255.0
        set dst-subnet 10.20.20.0 255.255.255.0
    next
end
`;

const MIKROTIK_FIXTURE = `# 2026-12-02 by RouterOS 7.16.1
/system identity
set name=MT-CORE-EDGE-01
/interface vlan
add interface=ether2 name=vlan10-mgmt vlan-id=10
/ip address
add address=10.10.10.1/24 interface=vlan10-mgmt comment="Management Subnet"
/ip firewall filter
add action=accept chain=forward comment="Allow ERP DB CHG-889" \\
    dst-address=10.10.20.50 dst-port=5432 protocol=tcp \\
    src-address=10.10.20.15 log=yes
add action=drop chain=input comment="Drop External Winbox" \\
    dst-port=8291 in-interface=ether1 protocol=tcp disabled=no
/ip firewall nat
add action=dst-nat chain=dstnat comment="Port Forward HTTPS" \\
    dst-port=443 in-interface=ether1 protocol=tcp \\
    to-addresses=10.10.20.15 to-ports=8443
/ip ipsec peer
add address=198.51.100.30/32 exchange-mode=ike2 name=peer-branch-sby secret=SUPER_SECRET_PSK
/interface wireguard peers
add allowed-address=10.99.0.2/32 comment="Admin Laptop" endpoint-address=198.51.100.50 interface=wg0 private-key=DO_NOT_LEAK_WG
`;

const FIREBOX_FIXTURE = `<?xml version="1.0" encoding="UTF-8"?>
<profile for-version="12.10.4">
  <system-parameters>
    <device-conf>
      <system-name>WG-M390-DC01</system-name>
    </device-conf>
  </system-parameters>
  <interface-list>
    <interface>
      <name>External</name>
      <physical-if>
        <ip>203.0.113.50</ip>
        <netmask>255.255.255.248</netmask>
        <if-property>External</if-property>
        <enabled>1</enabled>
      </physical-if>
    </interface>
  </interface-list>
  <alias-list>
    <alias>
      <name>HOST_ERP</name>
      <alias-member-list>
        <alias-member><host-ip-addr>10.10.20.15</host-ip-addr></alias-member>
      </alias-member-list>
    </alias>
    <alias>
      <name>GRP_APP</name>
      <alias-member-list>
        <alias-member><alias-name>HOST_ERP</alias-name></alias-member>
      </alias-member-list>
    </alias>
  </alias-list>
  <service-list>
    <service>
      <name>ERP-HTTPS</name>
      <service-item><member><protocol>TCP</protocol><server-port>8443</server-port></member></service-item>
    </service>
  </service-list>
  <policy-list>
    <policy>
      <name>Allow-ERP-Web</name>
      <property>1</property>
      <enable>1</enable>
      <log>1</log>
      <service>ERP-HTTPS</service>
      <from-alias-list><alias>Any-Trusted</alias></from-alias-list>
      <to-alias-list><alias>GRP_APP</alias></to-alias-list>
      <description>Akses aplikasi ERP tiket INC-402</description>
    </policy>
    <policy>
      <name>Deny-SMB-Out</name>
      <property>0</property>
      <enable>1</enable>
      <service>SMB</service>
      <from-alias-list><alias>Any-Trusted</alias></from-alias-list>
      <to-alias-list><alias>Any-External</alias></to-alias-list>
    </policy>
  </policy-list>
  <bovpn-gateway-list>
    <gateway>
      <name>GW-BRANCH-BDG</name>
      <local-ip>203.0.113.50</local-ip>
      <remote-ip>198.51.100.77</remote-ip>
      <shared-key>FIREBOX_SECRET_KEY_DO_NOT_LEAK</shared-key>
    </gateway>
  </bovpn-gateway-list>
  <bovpn-tunnel-list>
    <tunnel>
      <name>TUN-DC-BDG</name>
      <gateway-name>GW-BRANCH-BDG</gateway-name>
      <local-subnet>10.10.0.0/16</local-subnet>
      <remote-subnet>10.30.0.0/16</remote-subnet>
      <enable>1</enable>
    </tunnel>
  </bovpn-tunnel-list>
</profile>
`;

describe("Firewall Config Parsers (FortiGate, MikroTik, WatchGuard Firebox)", () => {
  it("parses FortiGate .conf including interfaces, VIP NAT, policies, IPSec VPN, ticket, and strips secrets", () => {
    const parsed = parseFirewallConfig("fg-dc.conf", FORTIGATE_FIXTURE);
    expect(parsed.vendor).toBe("FORTIGATE");
    expect(parsed.hostname).toBe("FG-DC-JKT-01");
    expect(parsed.detectedVersion).toContain("7.4.5");
    expect(parsed.interfaces).toHaveLength(2);
    expect(parsed.interfaces[1].vlanNumber).toBe(20);
    expect(parsed.rules).toHaveLength(2);

    const r1 = parsed.rules[0];
    expect(r1.externalRuleId).toBe("12");
    expect(r1.action).toBe(FirewallAction.ALLOW);
    expect(r1.natEnabled).toBe(true);
    expect(r1.natDetail).toContain("203.0.113.11 -> 10.10.20.15");
    expect(r1.ticketNumber).toBe("CR-2026-101");

    const r2 = parsed.rules[1];
    expect(r2.action).toBe(FirewallAction.DENY);
    expect(r2.isEnabled).toBe(false);

    expect(parsed.vpnTunnels).toHaveLength(1);
    expect(parsed.vpnTunnels[0].remoteSubnets).toBe("10.20.20.0/24");

    // Pastikan tidak ada secret vendor bocor ke hasil parse
    expect(JSON.stringify(parsed)).not.toContain("SUPER_SECRET_DO_NOT_LEAK_123");
  });

  it("parses MikroTik .rsc with multi-line continuations, filter, NAT, VPN, and strips secrets", () => {
    const parsed = parseFirewallConfig("edge.rsc", MIKROTIK_FIXTURE);
    expect(parsed.vendor).toBe("MIKROTIK");
    expect(parsed.hostname).toBe("MT-CORE-EDGE-01");
    expect(parsed.detectedVersion).toBe("RouterOS 7.16.1");
    expect(parsed.interfaces).toHaveLength(1);
    expect(parsed.interfaces[0].ipCidr).toBe("10.10.10.1/24");
    expect(parsed.interfaces[0].vlanNumber).toBe(10);

    expect(parsed.rules).toHaveLength(3);
    expect(parsed.rules[0].ticketNumber).toBe("CHG-889");
    expect(parsed.rules[0].servicePort).toBe("tcp/5432");
    expect(parsed.rules[1].action).toBe(FirewallAction.DROP);
    expect(parsed.rules[2].natEnabled).toBe(true);
    expect(parsed.rules[2].natDetail).toContain("10.10.20.15:8443");

    expect(parsed.vpnTunnels).toHaveLength(2);
    expect(JSON.stringify(parsed)).not.toContain("SUPER_SECRET_PSK");
    expect(JSON.stringify(parsed)).not.toContain("DO_NOT_LEAK_WG");
  });

  it("parses WatchGuard Firebox .xml with nested alias resolution, service ports, BOVPN, and strips secrets", () => {
    const parsed = parseFirewallConfig("firebox.xml", FIREBOX_FIXTURE);
    expect(parsed.vendor).toBe("WATCHGUARD_FIREBOX");
    expect(parsed.hostname).toBe("WG-M390-DC01");
    expect(parsed.detectedVersion).toBe("12.10.4");
    expect(parsed.interfaces).toHaveLength(1);
    expect(parsed.rules).toHaveLength(2);

    const r1 = parsed.rules[0];
    expect(r1.action).toBe(FirewallAction.ALLOW);
    expect(r1.servicePort).toContain("TCP/8443");
    expect(r1.ticketNumber).toBe("INC-402");
    expect(JSON.stringify(r1.rawVendorMeta)).toContain("10.10.20.15");

    expect(parsed.rules[1].action).toBe(FirewallAction.DENY);
    expect(parsed.vpnTunnels).toHaveLength(1);
    expect(parsed.vpnTunnels[0].remoteGateway).toBe("198.51.100.77");
    expect(JSON.stringify(parsed)).not.toContain("FIREBOX_SECRET_KEY_DO_NOT_LEAK");
  });

  it("computes accurate Dry-Run Diff (ADDED, MODIFIED, UNCHANGED, REMOVED)", () => {
    const parsed = parseFirewallConfig("fg-dc.conf", FORTIGATE_FIXTURE);
    const diff = computeFirewallRuleDiff(
      [
        {
          id: "db-1",
          externalRuleId: "12",
          name: "Allow-ERP-Inbound",
          chainOrType: "POLICY",
          sourceZone: "wan1",
          sourceAddress: "all",
          destZone: "vlan20",
          destAddress: "VIP_ERP_HTTPS",
          servicePort: "HTTP", // berbeda dari HTTPS -> MODIFIED
          action: FirewallAction.ALLOW,
          natEnabled: true,
          natDetail: "VIP 203.0.113.11 -> 10.10.20.15 (443->8443)",
          isEnabled: true,
          isLogged: true,
          ticketNumber: "MANUAL-CR-999",
          businessReason: "Manual reason preserved",
        },
        {
          id: "db-old",
          externalRuleId: "777",
          name: "Legacy-Removed-Rule",
          chainOrType: "POLICY",
          sourceZone: "lan",
          sourceAddress: "10.0.0.0/8",
          destZone: "wan1",
          destAddress: "any",
          servicePort: "ALL",
          action: FirewallAction.DENY,
          natEnabled: false,
          natDetail: null,
          isEnabled: true,
          isLogged: true,
          ticketNumber: null,
          businessReason: null,
        },
      ],
      parsed
    );

    expect(diff.summary.added).toBe(1); // policy 99
    expect(diff.summary.modified).toBe(1); // policy 12
    expect(diff.summary.removed).toBe(1); // policy 777
    const mod = diff.ruleDiffs.find((d) => d.externalRuleId === "12");
    expect(mod?.changedFields).toContain("servicePort");
  });
});
