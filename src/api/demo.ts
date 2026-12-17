// Demo mode: a built-in sample MailMonitor account for a fictional sender, "Northwind Outfitters".
// Every response uses the same shape as the real API. Dates are relative to "now" so questions like
// "Tuesday's campaign" or "this week" always land on sample data. IPs are from documentation ranges
// (RFC 5737) and domains use the reserved .example TLD, so nothing here points at a real sender.
import { MailMonitorApiError } from "./live.js";
import type {
  AlertEvent, AlertType, BlacklistHit, CampaignSummary, DeliveryDestination, DeliveryReport,
  DmarcDomainDetails, DmarcSummary, DmarcSummaryParams, DurationReport, GmailTabParams, GmailTabResult,
  MailMonitorApi, ReportSummaryParams, SpamFilterReport, SubaccountUsage, UsageParams, UsageSummary,
} from "./types.js";

export const DEMO_SENDER = "Northwind Outfitters";
export const DEMO_DOMAIN = "northwindoutfitters.example";
export const DEMO_FROM = `deals@${DEMO_DOMAIN}`;
export const DEMO_NEWS_FROM = `news@${DEMO_DOMAIN}`;

const DAY = 86_400_000;
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const round = (n: number, dp = 6) => Math.round(n * 10 ** dp) / 10 ** dp;

/** The most recent Tuesday on or before `now`, at 00:00 UTC. */
export function lastTuesday(now: Date): Date {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const back = (d.getUTCDay() - 2 + 7) % 7;
  return new Date(d.getTime() - back * DAY);
}

// [inbox, spam] per destination; lost = seeds - inbox - spam.
type Placement = Record<string, [number, number]>;
const SEEDS: Record<string, number> = { gmail: 26, yahoo: 26, aol: 26, hotmail: 26, apple: 12, comcast: 12, roadrunner: 12, cox: 12 };

interface DemoCampaign {
  reportID: number;
  campaignID: string;
  subject: string;
  from: string;
  dayOffset: number; // days relative to last Tuesday
  sendHourUtc: number;
  collecting: boolean;
  placement: Placement;
  gmailTab: string;
  gmailTabEmailID: number;
  spam: { sa: string; saRules: string; barracuda: string; cloudmark: string; symantec: string; symantecRules: string };
  slow: Record<string, number>; // minutes of spread per destination (others default small)
}

const CAMPAIGNS: DemoCampaign[] = [
  {
    reportID: 48233, campaignID: "nw-2026-base-layers", subject: "New arrivals: merino base layers", from: DEMO_NEWS_FROM,
    dayOffset: 99, sendHourUtc: 14, collecting: true, gmailTab: "Promotions", gmailTabEmailID: 141602311,
    placement: { gmail: [13, 2], yahoo: [11, 0], aol: [9, 1], hotmail: [6, 3], apple: [5, 0], comcast: [4, 0], roadrunner: [4, 0], cox: [3, 0] },
    spam: { sa: "1.2", saRules: "HTML_MESSAGE=0.001,HTML_IMAGE_RATIO_06=0.001,DKIM_SIGNED=0.1,DKIM_VALID=-0.1,DKIM_VALID_AU=-0.1,SPF_PASS=-0.001,T_REMOTE_IMAGE=0.01", barracuda: "0.00", cloudmark: "PASS", symantec: "0.9", symantecRules: "SpamReason: No, hits=0.9 required=7.0 tests=HTML_MESSAGE" },
    slow: {},
  },
  {
    reportID: 48211, campaignID: "nw-2026-winter-sale", subject: "Winter Gear Sale: 30% off parkas", from: DEMO_FROM,
    dayOffset: 0, sendHourUtc: 15, collecting: false, gmailTab: "Promotions", gmailTabEmailID: 141601877,
    placement: { gmail: [9, 16], yahoo: [23, 3], aol: [22, 4], hotmail: [14, 11], apple: [12, 0], comcast: [11, 1], roadrunner: [12, 0], cox: [11, 0] },
    spam: { sa: "3.4", saRules: "HTML_MESSAGE=0.001,HTML_IMAGE_RATIO_02=0.805,MIME_HTML_ONLY=0.1,HTML_FONT_LOW_CONTRAST=0.001,MONEY_BACK=2.486,DKIM_SIGNED=0.1,DKIM_VALID=-0.1,SPF_PASS=-0.001", barracuda: "1.12", cloudmark: "PASS", symantec: "2.1", symantecRules: "SpamReason: No, hits=2.1 required=7.0 tests=MONEY_BACK,HTML_IMAGE_RATIO_02" },
    slow: { hotmail: 186, gmail: 41 },
  },
  {
    reportID: 48190, campaignID: "nw-2026-dec-trail-guide", subject: "Your December trail guide", from: DEMO_NEWS_FROM,
    dayOffset: -5, sendHourUtc: 13, collecting: false, gmailTab: "Primary", gmailTabEmailID: 141600940,
    placement: { gmail: [25, 1], yahoo: [26, 0], aol: [25, 1], hotmail: [23, 3], apple: [12, 0], comcast: [12, 0], roadrunner: [12, 0], cox: [12, 0] },
    spam: { sa: "0.4", saRules: "HTML_MESSAGE=0.001,DKIM_SIGNED=0.1,DKIM_VALID=-0.1,DKIM_VALID_AU=-0.1,SPF_PASS=-0.001", barracuda: "0.00", cloudmark: "PASS", symantec: "0.2", symantecRules: "SpamReason: No, hits=0.2 required=7.0 tests=HTML_MESSAGE" },
    slow: {},
  },
  {
    reportID: 48177, campaignID: "nw-2026-flash-sale", subject: "LAST CHANCE!!! Flash sale ends tonight", from: DEMO_FROM,
    dayOffset: -7, sendHourUtc: 22, collecting: false, gmailTab: "Promotions", gmailTabEmailID: 141600402,
    placement: { gmail: [4, 21], yahoo: [15, 11], aol: [12, 14], hotmail: [6, 19], apple: [9, 3], comcast: [7, 5], roadrunner: [8, 4], cox: [6, 5] },
    spam: { sa: "6.3", saRules: "HTML_MESSAGE=0.001,HTML_IMAGE_RATIO_02=0.805,MIME_HTML_ONLY=0.1,SUBJ_ALL_CAPS=0.5,MONEY_BACK=2.486,HTML_FONT_LOW_CONTRAST=0.001,T_REMOTE_IMAGE=0.01,URIBL_GREY=0.424,DKIM_SIGNED=0.1,DKIM_VALID=-0.1", barracuda: "3.86", cloudmark: "SUSPECT", symantec: "5.8", symantecRules: "SpamReason: No, hits=5.8 required=7.0 tests=SUBJ_ALL_CAPS,MONEY_BACK,HTML_IMAGE_RATIO_02" },
    slow: { hotmail: 240, gmail: 95, yahoo: 70 },
  },
  {
    reportID: 48160, campaignID: "nw-2026-order-confirm-test", subject: "Your Northwind order is confirmed (template test)", from: `orders@${DEMO_DOMAIN}`,
    dayOffset: -9, sendHourUtc: 16, collecting: false, gmailTab: "Primary", gmailTabEmailID: 141599980,
    placement: { gmail: [26, 0], yahoo: [26, 0], aol: [26, 0], hotmail: [25, 1], apple: [12, 0], comcast: [12, 0], roadrunner: [12, 0], cox: [12, 0] },
    spam: { sa: "-0.1", saRules: "HTML_MESSAGE=0.001,DKIM_SIGNED=0.1,DKIM_VALID=-0.1,DKIM_VALID_AU=-0.1,SPF_PASS=-0.001", barracuda: "0.00", cloudmark: "PASS", symantec: "0.0", symantecRules: "SpamReason: No, hits=0.0 required=7.0 tests=" },
    slow: {},
  },
  {
    reportID: 48145, campaignID: "nw-2026-gift-guide", subject: "Early access: the holiday gift guide", from: DEMO_FROM,
    dayOffset: -14, sendHourUtc: 15, collecting: false, gmailTab: "Promotions", gmailTabEmailID: 141599012,
    placement: { gmail: [22, 4], yahoo: [24, 2], aol: [22, 4], hotmail: [17, 8], apple: [12, 0], comcast: [10, 2], roadrunner: [11, 1], cox: [11, 1] },
    spam: { sa: "2.0", saRules: "HTML_MESSAGE=0.001,HTML_IMAGE_RATIO_04=0.61,MIME_HTML_ONLY=0.1,DKIM_SIGNED=0.1,DKIM_VALID=-0.1,SPF_PASS=-0.001", barracuda: "0.40", cloudmark: "PASS", symantec: "1.1", symantecRules: "SpamReason: No, hits=1.1 required=7.0 tests=HTML_IMAGE_RATIO_04" },
    slow: { hotmail: 75 },
  },
];

export const DEMO_MONITORED_IPS = ["198.51.100.23", "198.51.100.24", "203.0.113.40"];
export const DEMO_LISTED_IP = "198.51.100.24";
export const DEMO_UNAUTHORISED_IP = "203.0.113.77";

const DMARC_DOMAINS = [
  { domainId: 7, domain: DEMO_DOMAIN },
  { domainId: 8, domain: `news.${DEMO_DOMAIN}` },
];

function mulberry32(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad2 = (n: number) => String(n).padStart(2, "0");
const stamp = (ms: number) => {
  const d = new Date(ms);
  return `${ymd(d)} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`;
};
export function elapsed(ms: number): string {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 3600)}h : ${Math.floor((s % 3600) / 60)}m : ${s % 60}s `;
}

export class DemoClient implements MailMonitorApi {
  readonly mode = "demo" as const;
  constructor(private readonly clock: () => Date = () => new Date()) {}

  private today(): Date {
    const n = this.clock();
    return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()));
  }

  private campaignDate(c: DemoCampaign): Date {
    // dayOffset 99 = "today" (the campaign still collecting); otherwise relative to last Tuesday.
    if (c.dayOffset === 99) return this.today();
    return new Date(lastTuesday(this.clock()).getTime() + c.dayOffset * DAY);
  }

  private find(reportId: number): DemoCampaign {
    const c = CAMPAIGNS.find((x) => x.reportID === reportId);
    if (!c) throw new MailMonitorApiError(`Not found. No seed test with reportID ${reportId} in the sample account.`, 404);
    return c;
  }

  private destinations(c: DemoCampaign): DeliveryDestination[] {
    return Object.entries(SEEDS).map(([name, seedNumber]) => {
      const [inboxNumber, spamNumber] = c.placement[name];
      const lost = seedNumber - inboxNumber - spamNumber;
      return {
        name,
        inboxCount: round((inboxNumber / seedNumber) * 100),
        spamCount: round((spamNumber / seedNumber) * 100),
        lostCount: round((lost / seedNumber) * 100),
        seedNumber, inboxNumber, spamNumber,
      };
    });
  }

  private totals(c: DemoCampaign) {
    const d = this.destinations(c);
    const seeds = d.reduce((a, x) => a + x.seedNumber, 0);
    const inbox = d.reduce((a, x) => a + x.inboxNumber, 0);
    const spam = d.reduce((a, x) => a + x.spamNumber, 0);
    return {
      totalInbox: round((inbox / seeds) * 100, 10),
      totalSpam: round((spam / seeds) * 100, 10),
      totalLost: round(((seeds - inbox - spam) / seeds) * 100, 10),
    };
  }

  async version() { return "1.3"; }

  async reportSummary(p: ReportSummaryParams): Promise<CampaignSummary[]> {
    const days = p.days ?? 7;
    const cutoff = this.today().getTime() - days * DAY;
    return CAMPAIGNS
      .filter((c) => this.campaignDate(c).getTime() >= cutoff)
      .filter((c) => !p.domain || c.from.endsWith("@" + p.domain) || c.from.endsWith("." + p.domain))
      .filter((c) => p.domain || !p.campaign || c.campaignID === p.campaign)
      .map((c) => ({
        reportID: c.reportID, emailFrom: c.from, emailSubject: c.subject, reportCreated: ymd(this.campaignDate(c)),
        totalInbox: this.totals(c).totalInbox, currentlyCollecting: c.collecting ? 1 : 0, campaignID: c.campaignID,
      }));
  }

  async delivery(id: number): Promise<DeliveryReport> {
    const c = this.find(id);
    return {
      reportID: c.reportID, emailFrom: c.from, emailSubject: c.subject, reportCreated: ymd(this.campaignDate(c)),
      ...this.totals(c), currentlyCollecting: c.collecting ? 1 : 0, destinations: this.destinations(c),
    };
  }

  async duration(id: number): Promise<DurationReport> {
    const c = this.find(id);
    const rnd = mulberry32(c.reportID);
    const start = this.campaignDate(c).getTime() + c.sendHourUtc * 3_600_000;
    const dests = Object.keys(SEEDS).map((name) => {
      const min = start + Math.floor(rnd() * 240) * 1000;
      const spreadMin = c.slow[name] ?? Math.floor(rnd() * 12) + 1;
      const max = min + spreadMin * 60_000 + Math.floor(rnd() * 59) * 1000;
      return { name, min, max };
    });
    const tMin = Math.min(...dests.map((d) => d.min));
    const tMax = Math.max(...dests.map((d) => d.max));
    return {
      reportID: c.reportID, emailFrom: c.from, emailSubject: c.subject, reportCreated: ymd(this.campaignDate(c)),
      totalMinTime: stamp(tMin), totalMaxTime: stamp(tMax), totalElapsedTime: elapsed(tMax - tMin),
      currentlyCollecting: c.collecting ? 1 : 0,
      destinations: dests.map((d) => ({ name: d.name, maxTime: stamp(d.max), minTime: stamp(d.min), elapsedTime: elapsed(d.max - d.min) })),
    };
  }

  async spamfilter(id: number): Promise<SpamFilterReport> {
    const c = this.find(id);
    return {
      reportID: c.reportID, emailFrom: c.from, emailSubject: c.subject, reportCreated: ymd(this.campaignDate(c)),
      currentlyCollecting: c.collecting ? 1 : 0,
      spamFilters: [
        { name: "spamassassin", score: c.spam.sa, details: c.spam.saRules },
        { name: "barracuda", score: c.spam.barracuda, details: c.spam.saRules.split(",").map((r) => r.split("=")[0]).join(", ") },
        { name: "symantec", score: c.spam.symantec, details: c.spam.symantecRules },
        { name: "cloudmark", score: c.spam.cloudmark === "PASS" ? "0" : "1", details: c.spam.cloudmark },
      ],
    };
  }

  async gmailTabSummary(p: GmailTabParams): Promise<GmailTabResult[]> {
    const days = p.dateFilter ?? 7;
    const cutoff = this.today().getTime() - days * DAY;
    return CAMPAIGNS
      .filter((c) => this.campaignDate(c).getTime() >= cutoff)
      .filter((c) => !p.fromFilter || c.from.toLowerCase().includes(p.fromFilter.toLowerCase()))
      .filter((c) => !p.subjectLineFilter || c.subject.toLowerCase().includes(p.subjectLineFilter.toLowerCase()))
      .filter((c) => !p.campaignId || c.campaignID === p.campaignId)
      .map((c) => ({
        emailID: c.gmailTabEmailID, testDate: ymd(this.campaignDate(c)), emailFrom: c.from, emailSubject: c.subject,
        gmailTabName: c.gmailTab, emailTo: "nw7k2q@tabtest.example",
      }));
  }

  async blacklistSummary(ip?: string): Promise<BlacklistHit[]> {
    const hits: BlacklistHit[] = [{
      blacklistURL: "b.barracudacentral.org",
      lastHitDate: ymd(new Date(this.today().getTime() - 2 * DAY)),
      ipAddress: DEMO_LISTED_IP,
      blacklistName: "Barracuda Reputation Block List",
    }];
    return ip ? hits.filter((h) => h.ipAddress === ip) : hits;
  }

  async blacklistIps() { return [...DEMO_MONITORED_IPS]; }

  async alertEvents(): Promise<AlertEvent[]> {
    return [
      { description: "DNSBL Hits", eventCode: "DNSBL.Hit", eventId: 1 },
      { description: "Delivery Rate", eventCode: "DELIVERY_RATE", eventId: 4 },
    ];
  }

  async alertTypes(): Promise<AlertType[]> { return [{ type: "email" }, { type: "sms" }]; }

  /** One day of DMARC aggregate rows for a domain. Summary rows are computed from these, so they always agree. */
  private dmarcRows(domainId: number, date: Date): DmarcDomainDetails["reports"] {
    const dom = DMARC_DOMAINS.find((d) => d.domainId === domainId);
    if (!dom) throw new MailMonitorApiError(`Not found. No DMARC domain with domainId ${domainId} in the sample account.`, 404);
    const dayIndex = Math.floor(date.getTime() / DAY);
    const rnd = mulberry32(dayIndex * 31 + domainId);
    const rid = (n: number) => String(16993441208924400000n + BigInt(dayIndex * 100 + domainId * 10 + n));
    const vol = (base: number) => Math.round(base * (0.8 + rnd() * 0.4));
    const daysAgo = Math.round((this.today().getTime() - date.getTime()) / DAY);
    if (domainId === 8) {
      return [
        { dkimDomain: dom.domain, dkimResult: "pass", dmarcResult: "pass", ipAddress: "198.51.100.23", reportId: rid(1), spfDomain: `bounce.${dom.domain}`, spfResult: "pass", totalEmails: vol(1400) },
        { dkimDomain: dom.domain, dkimResult: "pass", dmarcResult: "pass", ipAddress: "198.51.100.24", reportId: rid(2), spfDomain: `bounce.${dom.domain}`, spfResult: "pass", totalEmails: vol(1350) },
      ];
    }
    const rows: DmarcDomainDetails["reports"] = [
      { dkimDomain: dom.domain, dkimResult: "pass", dmarcResult: "pass", ipAddress: "198.51.100.23", reportId: rid(1), spfDomain: `bounce.${dom.domain}`, spfResult: "pass", totalEmails: vol(2200) },
      { dkimDomain: dom.domain, dkimResult: "pass", dmarcResult: "pass", ipAddress: "203.0.113.40", reportId: rid(2), spfDomain: dom.domain, spfResult: "pass", totalEmails: vol(310) },
      // Forwarded mail: SPF breaks on forwarding, DKIM survives, DMARC still passes.
      { dkimDomain: dom.domain, dkimResult: "pass", dmarcResult: "pass", ipAddress: "192.0.2.55", reportId: rid(3), spfDomain: "forwarder.example", spfResult: "fail", totalEmails: vol(8) },
    ];
    if (daysAgo <= 9) {
      // The unauthorised source: an unknown server sending as the domain, failing SPF and unsigned.
      rows.push({ dkimDomain: "", dkimResult: "none", dmarcResult: "fail", ipAddress: DEMO_UNAUTHORISED_IP, reportId: rid(4), spfDomain: dom.domain, spfResult: "fail", totalEmails: vol(340) });
    }
    return rows;
  }

  async dmarcSummary(p: DmarcSummaryParams): Promise<DmarcSummary> {
    const all: DmarcSummary["reports"] = [];
    for (let i = 1; i <= p.days; i++) {
      const date = new Date(this.today().getTime() - i * DAY);
      for (const dom of DMARC_DOMAINS) {
        if (p.domain && dom.domain !== p.domain) continue;
        const rows = this.dmarcRows(dom.domainId, date);
        if (p.reportId && !rows.some((r) => r.reportId === p.reportId)) continue;
        const sum = (f: (r: (typeof rows)[0]) => boolean) => rows.filter(f).reduce((a, r) => a + r.totalEmails, 0);
        all.push({
          dateReport: `${ymd(date)}T00:00:00Z`, domain: dom.domain, domainId: dom.domainId,
          totalDkimFail: sum((r) => r.dkimResult !== "pass"), totalDkimPass: sum((r) => r.dkimResult === "pass"),
          totalDmarcFail: sum((r) => r.dmarcResult !== "pass"), totalDmarcPass: sum((r) => r.dmarcResult === "pass"),
          totalEmails: sum(() => true),
          totalSpfFail: sum((r) => r.spfResult !== "pass"), totalSpfPass: sum((r) => r.spfResult === "pass"),
        });
      }
    }
    const start = p.page * p.limit;
    return { reports: all.slice(start, start + p.limit), totalRecords: all.length };
  }

  async dmarcDomainDetails(domainId: number, date: string): Promise<DmarcDomainDetails> {
    const d = new Date(date + "T00:00:00Z");
    if (Number.isNaN(d.getTime())) throw new MailMonitorApiError("date must be yyyy-MM-dd", 400);
    if (d.getTime() >= this.today().getTime()) return { reports: [] }; // aggregate reports arrive the next day
    return { reports: this.dmarcRows(domainId, d) };
  }

  async usageAccount(p: UsageParams): Promise<UsageSummary> {
    const from = new Date(p.fromdate + "T00:00:00Z").getTime();
    const until = p.untildate ? new Date(p.untildate + "T00:00:00Z").getTime() : this.today().getTime();
    const inRange = CAMPAIGNS.filter((c) => { const t = this.campaignDate(c).getTime(); return t >= from && t <= until; });
    const hit = this.today().getTime() - 2 * DAY;
    const olderWeeks = Math.max(0, Math.floor((Math.min(until, this.today().getTime() - 15 * DAY) - from) / (7 * DAY)));
    return {
      campaignCount: inRange.length + olderWeeks * 3,
      dnsblHits: hit >= from && hit <= until ? 1 : 0,
      spamtrapDomainHits: 0,
      spamtrapIpHits: 0,
      tabTrackingCount: inRange.length + olderWeeks * 3,
      previewCount: Math.ceil((inRange.length + olderWeeks * 3) / 3),
    };
  }

  async usageSubaccounts(_p: UsageParams): Promise<SubaccountUsage[]> {
    throw new MailMonitorApiError("This MailMonitor account is not permitted to use this call (the sample account is not an agency account, so it has no sub-accounts).", 403);
  }

  async seedList() {
    return Object.entries(SEEDS).flatMap(([isp, n]) =>
      Array.from({ length: Math.min(n, 3) }, (_, i) => `mm-sample-${isp}-${i + 1}@seed.example`));
  }

  async emailKey() { return "nw7k2q@key.example"; }
}
