import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { DemoClient } from "../src/api/demo.js";
import { Dns, type DnsLike } from "../src/public/dns.js";
import { activeDnsbls, checkIp } from "../src/public/dnsbl.js";
import { apiFromEnv, createServer } from "../src/server.js";
import { cleanDomain, CTA } from "../src/tools/public.js";

const notFound = () => Object.assign(new Error("nx"), { code: "ENOTFOUND" });

function fakeDns(txt: Record<string, string[]>, a: Record<string, string[]> = {}, mx: Record<string, { exchange: string; priority: number }[]> = {}): DnsLike {
  return {
    async resolveTxt(n) { if (txt[n]) return txt[n].map((t) => [t]); throw notFound(); },
    async resolve4(n) { if (a[n]) return a[n]; throw notFound(); },
    async resolveMx(n) { if (mx[n]) return mx[n]; throw notFound(); },
  };
}

async function connect(dns: DnsLike) {
  const server = createServer(new DemoClient(() => new Date("2026-12-17T15:00:00Z")), { dns: new Dns(dns), clock: () => new Date("2026-12-17T15:00:00Z") });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: "test", version: "0" });
  await client.connect(b);
  return client;
}
const textOf = (r: any) => r.content.map((c: any) => c.text).join("\n");

describe("server", () => {
  it("lists read-only tools with descriptions", async () => {
    const c = await connect(fakeDns({}));
    const { tools } = await c.listTools();
    expect(tools.length).toBe(14);
    for (const t of tools) {
      expect(t.description!.length).toBeGreaterThan(60);
      expect(t.annotations?.readOnlyHint).toBe(true);
    }
  });

  it("labels every demo response as sample data", async () => {
    const c = await connect(fakeDns({}));
    for (const [name, args] of [
      ["list_seed_tests", {}], ["get_inbox_placement", { reportID: 48211 }], ["get_spam_filter_scores", { reportID: 48177 }],
      ["get_delivery_timing", { reportID: 48211 }], ["get_gmail_tab_placement", {}], ["get_blocklist_status", {}],
      ["get_alert_options", {}], ["get_dmarc_summary", {}], ["get_dmarc_sources", { domainId: 7 }], ["get_usage", {}],
      ["get_seed_list", {}], ["get_connection_status", {}], ["get_usage", { includeSubaccounts: true }],
    ] as const) {
      const r = await c.callTool({ name, arguments: args });
      expect(textOf(r), name).toMatch(/^SAMPLE DATA/);
      expect(r.isError, name).toBeFalsy();
    }
  });

  it("returns errors as tool errors, still labelled", async () => {
    const c = await connect(fakeDns({}));
    const r = await c.callTool({ name: "get_inbox_placement", arguments: { reportID: 1 } });
    expect(r.isError).toBe(true);
    expect(textOf(r)).toMatch(/SAMPLE DATA[\s\S]*Not found/);
  });

  it("domain check explains problems and ends with the seed-test line", async () => {
    const c = await connect(fakeDns({
      "acme-mail.co": ["v=spf1 include:_spf.example.net +all", "google-site-verification=x"],
      "_spf.example.net": ["v=spf1 ip4:192.0.2.0/24 -all"],
      "_dmarc.acme-mail.co": ["v=DMARC1; p=none"],
    }, {}, { "acme-mail.co": [{ exchange: "mx.acme-mail.co", priority: 10 }] }));
    const t = textOf(await c.callTool({ name: "check_domain_authentication", arguments: { domain: "https://www.Acme-Mail.co/path" } }));
    expect(t).toMatch(/Domain: www\.acme-mail\.co/);
    const t2 = textOf(await c.callTool({ name: "check_domain_authentication", arguments: { domain: "someone@acme-mail.co" } }));
    expect(t2).toMatch(/\+all/);
    expect(t2).toMatch(/monitoring only/);
    expect(t2).toMatch(/1 of the 10/);
    expect(t2.trim().endsWith(CTA)).toBe(true);
  });

  it("blocklist check finds self-hosted IPs, skips shared MX, and reads listings", async () => {
    const dns = fakeDns(
      { "acme-mail.co": ["v=spf1 ip4:8.8.4.4 ip4:1.2.3.0/24 mx -all"] },
      { "4.4.8.8.bl.spamcop.net": ["127.0.0.2"], "aspmx.l.google.com": ["142.250.1.27"] },
      { "acme-mail.co": [{ exchange: "aspmx.l.google.com", priority: 1 }] },
    );
    const c = await connect(dns);
    const t = textOf(await c.callTool({ name: "check_domain_blocklists", arguments: { domain: "acme-mail.co" } }));
    expect(t).toMatch(/8\.8\.4\.4 \(SPF ip4\): LISTED on 1 list/);
    expect(t).not.toMatch(/142\.250/);
    expect(t).not.toMatch(/1\.2\.3\.0/);
    expect(t.trim().endsWith(CTA)).toBe(true);
  });

  it("does not check reserved demo domains", async () => {
    const c = await connect(fakeDns({}));
    const t = textOf(await c.callTool({ name: "check_domain_authentication", arguments: { domain: "northwindoutfitters.example" } }));
    expect(t).toMatch(/reserved example domain/);
    expect(t).not.toMatch(/FAIL/);
  });

  it("rejects bad input", async () => {
    expect(() => cleanDomain("not a domain")).toThrow();
    const c = await connect(fakeDns({}));
    const r = await c.callTool({ name: "check_domain_blocklists", arguments: { ips: ["10.0.0.1"] } });
    expect(textOf(r)).toMatch(/Skipped: 10\.0\.0\.1/);
  });
});

describe("dnsbl", () => {
  it("treats Spamhaus refusal codes as 'could not check'", async () => {
    const lists = activeDnsbls({ SPAMHAUS_DQS_KEY: "abcdefghijklmnopqrstuvwxyz" });
    expect(lists[0].id).toBe("spamhaus-zen");
    const dns = new Dns(fakeDns({}, { "4.4.8.8.abcdefghijklmnopqrstuvwxyz.zen.dq.spamhaus.net": ["127.255.255.254"] }));
    const r = await checkIp(dns, "8.8.4.4", lists.slice(0, 1));
    expect(r[0].status).toBe("could not check");
    expect(r[0].zone).toBe("zen.dq.spamhaus.net");
  });
  it("leaves Spamhaus off without a key", () => {
    expect(activeDnsbls({}).some((l) => l.id === "spamhaus-zen")).toBe(false);
  });
});

describe("mode", () => {
  it("is demo without credentials and live with them", () => {
    expect(apiFromEnv({}).mode).toBe("demo");
    expect(apiFromEnv({ MAILMONITOR_USERNAME: "u", MAILMONITOR_PASSWORD: "p" }).mode).toBe("live");
    expect(apiFromEnv({ MAILMONITOR_USERNAME: "u", MAILMONITOR_PASSWORD: "p", MAILMONITOR_MODE: "demo" }).mode).toBe("demo");
  });
});
