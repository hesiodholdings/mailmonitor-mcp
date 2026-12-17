import { describe, expect, it } from "vitest";
import { DemoClient, lastTuesday, DEMO_UNAUTHORISED_IP, DEMO_LISTED_IP } from "../src/api/demo.js";
import { buildUrl, LiveClient } from "../src/api/live.js";

const clock = () => new Date("2026-12-17T15:00:00Z"); // a Thursday

describe("demo account", () => {
  const demo = new DemoClient(clock);

  it("anchors campaigns on the most recent Tuesday", async () => {
    expect(lastTuesday(clock()).toISOString().slice(0, 10)).toBe("2026-12-15");
    const rows = await demo.reportSummary({ days: 7 });
    expect(rows.find((r) => r.reportCreated === "2026-12-15")?.emailSubject).toMatch(/Winter Gear Sale/);
  });

  it("delivery percentages agree with seed counts and totals", async () => {
    for (const { reportID } of await demo.reportSummary({ days: 30 })) {
      const d = await demo.delivery(reportID);
      for (const x of d.destinations) {
        expect(x.inboxCount + x.spamCount + x.lostCount).toBeCloseTo(100, 3);
        expect(x.inboxCount).toBeCloseTo((x.inboxNumber / x.seedNumber) * 100, 4);
      }
      expect(d.totalInbox + d.totalSpam + d.totalLost).toBeCloseTo(100, 6);
    }
  });

  it("has mixed placement: Gmail mostly spam on Tuesday's sale", async () => {
    const d = await demo.delivery(48211);
    const gmail = d.destinations.find((x) => x.name === "gmail")!;
    expect(gmail.spamCount).toBeGreaterThan(50);
    expect(d.destinations.find((x) => x.name === "yahoo")!.inboxCount).toBeGreaterThan(80);
  });

  it("returns the documented field names", async () => {
    const d = await demo.delivery(48211);
    expect(Object.keys(d)).toEqual(expect.arrayContaining(["reportID", "emailFrom", "emailSubject", "reportCreated", "totalInbox", "totalSpam", "totalLost", "currentlyCollecting", "destinations"]));
    expect(Object.keys(d.destinations[0]).sort()).toEqual(["inboxCount", "inboxNumber", "lostCount", "name", "seedNumber", "spamCount", "spamNumber"]);
    const dur = await demo.duration(48211);
    expect(dur.totalElapsedTime).toMatch(/^\d+h : \d+m : \d+s $/);
    const sf = await demo.spamfilter(48177);
    expect(sf.spamFilters.map((f) => f.name)).toContain("spamassassin");
  });

  it("lists exactly one IP on a blocklist", async () => {
    const hits = await demo.blacklistSummary();
    expect(hits).toHaveLength(1);
    expect(hits[0].ipAddress).toBe(DEMO_LISTED_IP);
    expect(await demo.blacklistIps()).toContain(DEMO_LISTED_IP);
    expect(await demo.blacklistSummary("198.51.100.23")).toEqual([]);
  });

  it("DMARC summary totals equal the sum of the domain details", async () => {
    const s = await demo.dmarcSummary({ days: 7, page: 0, limit: 100 });
    expect(s.totalRecords).toBe(14);
    for (const row of s.reports) {
      const det = await demo.dmarcDomainDetails(row.domainId, row.dateReport.slice(0, 10));
      expect(det.reports.reduce((a, r) => a + r.totalEmails, 0)).toBe(row.totalEmails);
      expect(det.reports.filter((r) => r.dmarcResult === "fail").reduce((a, r) => a + r.totalEmails, 0)).toBe(row.totalDmarcFail);
      expect(row.totalDmarcPass + row.totalDmarcFail).toBe(row.totalEmails);
    }
  });

  it("DMARC failures come from one unauthorised source", async () => {
    const det = await demo.dmarcDomainDetails(7, "2026-12-16");
    const failing = det.reports.filter((r) => r.dmarcResult === "fail");
    expect(failing.map((r) => r.ipAddress)).toEqual([DEMO_UNAUTHORISED_IP]);
  });

  it("paginates DMARC summary", async () => {
    const p = await demo.dmarcSummary({ days: 7, page: 1, limit: 5 });
    expect(p.reports).toHaveLength(5);
    expect(p.totalRecords).toBe(14);
  });

  it("unknown report id is a 404", async () => {
    await expect(demo.delivery(1)).rejects.toMatchObject({ status: 404 });
  });
});

describe("live client (no network: fake fetch)", () => {
  function fake(body: unknown, status = 200) {
    const calls: { url: string; headers: Record<string, string> }[] = [];
    const fetch = async (url: string, init: { headers: Record<string, string> }) => {
      calls.push({ url, headers: init.headers });
      return { ok: status < 400, status, text: async () => (typeof body === "string" ? body : JSON.stringify(body)) };
    };
    return { calls, fetch };
  }

  it("uses the documented paths, query names and Basic auth", async () => {
    const f = fake([]);
    const c = new LiveClient({ username: "u@example.com", password: "pw", fetch: f.fetch });
    await c.reportSummary({ days: 3, domain: "example.com", campaign: "ignored" });
    await c.delivery(12812);
    await c.duration(12812);
    await c.spamfilter(12812);
    await c.gmailTabSummary({ dateFilter: 5, fromFilter: "support@example.com" });
    await c.blacklistSummary("192.0.2.1");
    await c.blacklistIps();
    await c.alertEvents();
    await c.alertTypes();
    await c.dmarcSummary({ days: 7, page: 0, limit: 100 });
    await c.dmarcDomainDetails(2, "2021-09-01");
    await c.usageAccount({ fromdate: "2020-04-01", untildate: "2020-04-30" });
    await c.seedList();
    expect(f.calls.map((x) => x.url)).toEqual([
      "https://api.mailmonitorapp.com/mma/report/summary?days=3&domain=example.com",
      "https://api.mailmonitorapp.com/mma/report/delivery/12812",
      "https://api.mailmonitorapp.com/mma/report/duration/12812",
      "https://api.mailmonitorapp.com/mma/report/spamfilter/12812",
      "https://api.mailmonitorapp.com/mma/gmailtab/summary?dateFilter=5&fromFilter=support%40example.com",
      "https://api.mailmonitorapp.com/mma/blacklist/summary?IP=192.0.2.1",
      "https://api.mailmonitorapp.com/mma/blacklist/ipToMonitor",
      "https://api.mailmonitorapp.com/mma/alert/events",
      "https://api.mailmonitorapp.com/mma/alert/types",
      "https://api.mailmonitorapp.com/mma/dmarc/summary?days=7&page=0&limit=100",
      "https://api.mailmonitorapp.com/mma/dmarc/domain/2/details/2021-09-01",
      "https://api.mailmonitorapp.com/mma/usage/account?fromdate=2020-04-01&untildate=2020-04-30",
      "https://api.mailmonitorapp.com/mma/setup/seedlist",
    ]);
    expect(f.calls[0].headers.Authorization).toBe("Basic " + Buffer.from("u@example.com:pw").toString("base64"));
  });

  it("sends campaign only when no domain is given", async () => {
    const f = fake([]);
    await new LiveClient({ username: "u", password: "p", fetch: f.fetch }).reportSummary({ campaign: "camp13433xxd3" });
    expect(f.calls[0].url).toBe("https://api.mailmonitorapp.com/mma/report/summary?campaign=camp13433xxd3");
  });

  it("reads plain-text responses (version) and explains 401", async () => {
    expect(await new LiveClient({ username: "u", password: "p", fetch: fake("1.3").fetch }).version()).toBe("1.3");
    await expect(new LiveClient({ username: "u", password: "p", fetch: fake("", 401).fetch }).version()).rejects.toThrow(/enable API access/);
  });

  it("refuses non-https base URLs", () => {
    expect(() => new LiveClient({ username: "u", password: "p", baseUrl: "http://x.example" })).toThrow(/https/);
    expect(buildUrl("https://a.example/mma/", "/x", { a: undefined, b: 1 })).toBe("https://a.example/mma/x?b=1");
  });
});
