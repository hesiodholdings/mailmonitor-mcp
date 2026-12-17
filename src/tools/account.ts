// Read-only tools over the MailMonitor API (live) or the built-in sample account (demo).
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { MailMonitorApi } from "../api/types.js";
import { DEMO_SENDER } from "../api/demo.js";

export const PROVIDER_NAMES: Record<string, string> = {
  gmail: "Gmail (Google)",
  yahoo: "Yahoo Mail",
  aol: "AOL Mail (Yahoo-owned)",
  hotmail: "Microsoft consumer mail (Outlook.com, Hotmail, Live, MSN)",
  outlook: "Microsoft consumer mail (Outlook.com)",
  apple: "Apple iCloud Mail",
  comcast: "Comcast / Xfinity",
  roadrunner: "Spectrum / Roadrunner",
  cox: "Cox",
};

export function label(api: MailMonitorApi): string {
  return api.mode === "demo"
    ? `SAMPLE DATA: MailMonitor demo account for the fictional sender "${DEMO_SENDER}". No MailMonitor login is configured, so these are not real results. Always tell the user this is sample data. To see a real account, set MAILMONITOR_USERNAME and MAILMONITOR_PASSWORD.`
    : "Live MailMonitor data (read-only API).";
}

type Content = { content: { type: "text"; text: string }[]; isError?: boolean };

export async function respond(api: MailMonitorApi, endpoint: string, fn: () => Promise<unknown>, notes?: (data: any) => string): Promise<Content> {
  try {
    const data = await fn();
    const parts = [label(api), `Source: MailMonitor API ${endpoint}`];
    const n = notes?.(data);
    if (n) parts.push(n);
    parts.push(JSON.stringify(data, null, 2));
    return { content: [{ type: "text", text: parts.join("\n\n") }] };
  } catch (e) {
    return { isError: true, content: [{ type: "text", text: `${label(api)}\n\nMailMonitor API ${endpoint} failed: ${e instanceof Error ? e.message : String(e)}` }] };
  }
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

function providerNote(dests: { name: string }[]): string {
  const names = [...new Set(dests.map((d) => d.name))].filter((n) => PROVIDER_NAMES[n]);
  return names.length ? "Provider names: " + names.map((n) => `${n} = ${PROVIDER_NAMES[n]}`).join("; ") + "." : "";
}

export function registerAccountTools(server: McpServer, api: MailMonitorApi, clock: () => Date = () => new Date()) {
  server.registerTool("list_seed_tests", {
    title: "List seed tests (campaigns)",
    description:
      "List recent MailMonitor seed tests (one per campaign sent to the seed list), with the overall inbox rate for each. " +
      "Start here to find a campaign's reportID by subject, sender or date (for example \"Tuesday's campaign\"), then call " +
      "get_inbox_placement, get_spam_filter_scores or get_delivery_timing with that reportID. " +
      "totalInbox is a percentage of seed addresses. currentlyCollecting=1 means results are still arriving.",
    inputSchema: {
      days: z.number().int().min(1).max(90).optional().describe("How many days back to look. Default 7."),
      domain: z.string().optional().describe("Only campaigns from this sending domain."),
      campaign: z.string().optional().describe("Only this campaign ID (the X-campaignid header value). Ignored if domain is set."),
    },
    annotations: { title: "List seed tests", ...RO },
  }, async ({ days, domain, campaign }) =>
    respond(api, "GET /report/summary", () => api.reportSummary({ days: days ?? 7, domain, campaign }), (rows: { reportCreated: string }[]) => {
      const today = clock();
      const collecting = (rows as unknown as { currentlyCollecting: number }[]).some((r) => r.currentlyCollecting);
      return `Today is ${ymd(today)} (${today.toUTCString().slice(0, 3)}). ${rows.length} seed test(s) found. Dates are reportCreated (yyyy-mm-dd).` +
        (collecting ? " Tests with currentlyCollecting=1 are still receiving seeds: their totalInbox counts only copies received so far, so it will rise. Do not judge them yet." : "");
    }));

  server.registerTool("get_inbox_placement", {
    title: "Inbox placement by mailbox provider",
    description:
      "Where one campaign landed: inbox, spam folder or missing, for each mailbox provider (Gmail, Yahoo, AOL, Microsoft/Outlook.com " +
      "shown as \"hotmail\", Apple, Comcast, Spectrum/Roadrunner, Cox). Use this to answer \"where did campaign X land at Gmail and Outlook?\". " +
      "Needs a reportID from list_seed_tests. inboxCount/spamCount/lostCount are percentages; inboxNumber/spamNumber/seedNumber are seed counts.",
    inputSchema: { reportID: z.number().int().describe("Report ID from list_seed_tests.") },
    annotations: { title: "Inbox placement", ...RO },
  }, async ({ reportID }) =>
    respond(api, `GET /report/delivery/${reportID}`, () => api.delivery(reportID), (d: { destinations: { name: string }[]; currentlyCollecting: number }) =>
      [providerNote(d.destinations), d.currentlyCollecting ? "Still collecting: numbers may change. Missing seeds may not have arrived yet." : ""].filter(Boolean).join(" ")));

  server.registerTool("get_spam_filter_scores", {
    title: "Spam filter content scores",
    description:
      "How spam filters (SpamAssassin, Barracuda, Symantec, Cloudmark and others) scored one campaign's content, with the rules that fired. " +
      "Use when a campaign went to spam and you need content-side causes (subject line, image-to-text ratio, phrases, missing text part). " +
      "SpamAssassin scores of 5 or more are usually treated as spam; the rule list explains why. Needs a reportID from list_seed_tests.",
    inputSchema: { reportID: z.number().int().describe("Report ID from list_seed_tests.") },
    annotations: { title: "Spam filter scores", ...RO },
  }, async ({ reportID }) => respond(api, `GET /report/spamfilter/${reportID}`, () => api.spamfilter(reportID)));

  server.registerTool("get_delivery_timing", {
    title: "Delivery timing by provider",
    description:
      "How long one campaign took to arrive at each mailbox provider (first and last seed received, and the spread). " +
      "A long spread at one provider usually means that provider is throttling (deferring) your mail. Needs a reportID from list_seed_tests.",
    inputSchema: { reportID: z.number().int().describe("Report ID from list_seed_tests.") },
    annotations: { title: "Delivery timing", ...RO },
  }, async ({ reportID }) =>
    respond(api, `GET /report/duration/${reportID}`, () => api.duration(reportID), (d: { destinations: { name: string }[] }) => providerNote(d.destinations)));

  server.registerTool("get_gmail_tab_placement", {
    title: "Gmail tab placement",
    description:
      "Which Gmail tab (Primary, Promotions, Social, Updates) recent test emails landed in. Use for \"did our email reach the Primary tab?\". " +
      "Inbox placement (get_inbox_placement) says inbox vs spam; this says which inbox tab.",
    inputSchema: {
      days: z.number().int().min(1).max(90).optional().describe("Days back to look. Default 7."),
      fromFilter: z.string().optional().describe("Match any part of the From address."),
      subjectLineFilter: z.string().optional().describe("Match any part of the subject line."),
      campaignId: z.string().optional().describe("Only this campaign ID."),
    },
    annotations: { title: "Gmail tabs", ...RO },
  }, async ({ days, fromFilter, subjectLineFilter, campaignId }) =>
    respond(api, "GET /gmailtab/summary", () => api.gmailTabSummary({ dateFilter: days ?? 7, fromFilter, subjectLineFilter, campaignId })));

  server.registerTool("get_blocklist_status", {
    title: "Blocklist status of monitored IPs",
    description:
      "Which of the account's monitored sending IPs appeared on a blocklist (DNSBL) in the last 30 days, which list, and when last seen. " +
      "Use for \"are any of our sending IPs listed?\". Returns the monitored IP list and the hits. An IP with no hit was clean for 30 days. " +
      "For a domain or IP that is not in a MailMonitor account, use check_domain_blocklists instead.",
    inputSchema: { ip: z.string().optional().describe("Only this IP address.") },
    annotations: { title: "Blocklist status", ...RO },
  }, async ({ ip }) =>
    respond(api, "GET /blacklist/ipToMonitor + GET /blacklist/summary", async () => {
      const [monitoredIPs, hits] = await Promise.all([api.blacklistIps(), api.blacklistSummary(ip)]);
      return { monitoredIPs, hits };
    }, (d: { monitoredIPs: string[]; hits: { ipAddress: string }[] }) => {
      const listed = new Set(d.hits.map((h) => h.ipAddress));
      return `${d.monitoredIPs.length} IP(s) monitored; ${listed.size} with a blocklist hit in the last 30 days.`;
    }));

  server.registerTool("get_alert_options", {
    title: "Alert events and channels",
    description:
      "The alert events MailMonitor can watch (for example DNSBL hits and delivery rate drops) and the channels alerts can go to (email, SMS). " +
      "Use when the user asks what they can be alerted on. This read-only version does not create alerts; that is done in MailMonitor.",
    inputSchema: {},
    annotations: { title: "Alert options", ...RO },
  }, async () =>
    respond(api, "GET /alert/events + GET /alert/types", async () => ({ events: await api.alertEvents(), types: await api.alertTypes() })));

  server.registerTool("get_dmarc_summary", {
    title: "DMARC pass/fail by day",
    description:
      "Daily DMARC, SPF and DKIM pass and fail totals for each domain in the account, from DMARC aggregate reports. " +
      "Use for \"how is our DMARC doing?\" or \"did anything fail DMARC this week?\". Returns domainId for each domain; " +
      "call get_dmarc_sources with it to see which sending IPs failed.",
    inputSchema: {
      days: z.number().int().min(1).max(90).optional().describe("Days back. Default 7."),
      domain: z.string().optional().describe("Only this domain."),
      page: z.number().int().min(0).optional().describe("Page number, from 0. Default 0."),
      limit: z.number().int().min(1).max(500).optional().describe("Rows per page. Default 100."),
    },
    annotations: { title: "DMARC summary", ...RO },
  }, async ({ days, domain, page, limit }) =>
    respond(api, "GET /dmarc/summary", () => api.dmarcSummary({ days: days ?? 7, page: page ?? 0, limit: limit ?? 100, domain }), (d: { reports: { domain: string; totalDmarcFail: number; totalEmails: number }[] }) => {
      const by: Record<string, { fail: number; total: number }> = {};
      for (const r of d.reports) { by[r.domain] ??= { fail: 0, total: 0 }; by[r.domain].fail += r.totalDmarcFail; by[r.domain].total += r.totalEmails; }
      return "Totals for the rows returned: " + Object.entries(by).map(([k, v]) => `${k}: ${v.fail} of ${v.total} messages failed DMARC`).join("; ") + ".";
    }));

  server.registerTool("get_dmarc_sources", {
    title: "DMARC results by sending source",
    description:
      "For one domain, which sending IPs sent mail as that domain and whether each passed SPF, DKIM and DMARC. " +
      "Use to answer \"what failed DMARC, and from which source?\". Give a date for one day, or leave it out to get the last N days " +
      "with a per-IP total. Needs domainId from get_dmarc_summary. A source failing both SPF and DKIM is either a service you have not set up " +
      "(add it to SPF and turn on DKIM signing) or someone spoofing the domain.",
    inputSchema: {
      domainId: z.number().int().describe("domainId from get_dmarc_summary."),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("One day, yyyy-MM-dd."),
      days: z.number().int().min(1).max(14).optional().describe("If no date: how many past days to combine. Default 7."),
    },
    annotations: { title: "DMARC sources", ...RO },
  }, async ({ domainId, date, days }) => {
    if (date) return respond(api, `GET /dmarc/domain/${domainId}/details/${date}`, () => api.dmarcDomainDetails(domainId, date));
    const n = days ?? 7;
    const today = clock();
    const dates = Array.from({ length: n }, (_, i) => ymd(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - 1 - i))));
    return respond(api, `GET /dmarc/domain/${domainId}/details/{date} for ${dates[dates.length - 1]} to ${dates[0]}`, async () => {
      const perDay = await Promise.all(dates.map(async (d) => ({ date: d, ...(await api.dmarcDomainDetails(domainId, d)) })));
      const bySource: Record<string, { ipAddress: string; spfDomain: string; spfResult: string; dkimDomain: string; dkimResult: string; dmarcResult: string; totalEmails: number; days: number }> = {};
      for (const day of perDay) for (const r of day.reports) {
        const k = `${r.ipAddress}|${r.spfDomain}|${r.spfResult}|${r.dkimDomain}|${r.dkimResult}|${r.dmarcResult}`;
        bySource[k] ??= { ipAddress: r.ipAddress, spfDomain: r.spfDomain, spfResult: r.spfResult, dkimDomain: r.dkimDomain, dkimResult: r.dkimResult, dmarcResult: r.dmarcResult, totalEmails: 0, days: 0 };
        bySource[k].totalEmails += r.totalEmails; bySource[k].days++;
      }
      return { sourcesCombined: Object.values(bySource).sort((a, b) => b.totalEmails - a.totalEmails), perDay };
    }, (d: { sourcesCombined: { dmarcResult: string; ipAddress: string; totalEmails: number }[] }) => {
      const failing = d.sourcesCombined.filter((s) => s.dmarcResult !== "pass");
      return failing.length
        ? `Sources failing DMARC: ${failing.map((s) => `${s.ipAddress} (${s.totalEmails} messages)`).join(", ")}.`
        : "No source failed DMARC in this period.";
    });
  });

  server.registerTool("get_usage", {
    title: "Account usage",
    description:
      "How much the MailMonitor account has used in a date range: seed tests run, Gmail tab tests, previews, DNSBL hits and spam trap hits. " +
      "Set includeSubaccounts for agency accounts.",
    inputSchema: {
      fromdate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("Start date yyyy-MM-dd. Default: 30 days ago."),
      untildate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("End date yyyy-MM-dd (inclusive). Default: today."),
      includeSubaccounts: z.boolean().optional().describe("Also return per-sub-account usage (agency accounts only)."),
    },
    annotations: { title: "Usage", ...RO },
  }, async ({ fromdate, untildate, includeSubaccounts }) => {
    const from = fromdate ?? ymd(new Date(clock().getTime() - 30 * 86_400_000));
    return respond(api, "GET /usage/account" + (includeSubaccounts ? " + GET /usage/subaccount" : ""), async () => {
      const account = await api.usageAccount({ fromdate: from, untildate });
      if (!includeSubaccounts) return { fromdate: from, untildate: untildate ?? null, account };
      let subaccounts: unknown;
      try { subaccounts = await api.usageSubaccounts({ fromdate: from, untildate }); }
      catch (e) { subaccounts = { error: e instanceof Error ? e.message : String(e) }; }
      return { fromdate: from, untildate: untildate ?? null, account, subaccounts };
    });
  });

  server.registerTool("get_seed_list", {
    title: "Seed list (how to run a seed test)",
    description:
      "The account's seed addresses and its key address. To run a seed test, add these addresses to a campaign's send list, with the key " +
      "address last; MailMonitor then reports where each copy landed. Use when the user asks how to test a campaign before or while sending.",
    inputSchema: {},
    annotations: { title: "Seed list", ...RO },
  }, async () =>
    respond(api, "GET /setup/seedlist + GET /setup/emailkey", async () => ({ seedList: await api.seedList(), emailKey: await api.emailKey() })));

  server.registerTool("get_connection_status", {
    title: "Connection status",
    description: "Whether this server is in demo mode (sample data) or connected live to a MailMonitor account, and the API version.",
    inputSchema: {},
    annotations: { title: "Connection status", ...RO },
  }, async () =>
    respond(api, "GET /metadata/version", async () => ({ mode: api.mode, apiVersion: await api.version() })));
}
