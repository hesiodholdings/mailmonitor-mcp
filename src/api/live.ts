// Live client for the MailMonitor REST API (read-only GET calls only).
// Base URL and HTTP Basic auth as documented at https://docs.mailmonitor.com/api-reference.
import type {
  AlertEvent, AlertType, BlacklistHit, CampaignSummary, DeliveryReport, DmarcDomainDetails,
  DmarcSummary, DmarcSummaryParams, DurationReport, GmailTabParams, GmailTabResult, MailMonitorApi,
  ReportSummaryParams, SpamFilterReport, SubaccountUsage, UsageParams, UsageSummary,
} from "./types.js";

export const DEFAULT_BASE_URL = "https://api.mailmonitorapp.com/mma";

export class MailMonitorApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

type Query = Record<string, string | number | undefined>;
type FetchLike = (url: string, init: { method: string; headers: Record<string, string> }) => Promise<{
  ok: boolean; status: number; text(): Promise<string>;
}>;

export interface LiveOptions {
  username: string;
  password: string;
  baseUrl?: string;
  fetch?: FetchLike;
  timeoutMs?: number;
}

export function buildUrl(baseUrl: string, path: string, query: Query = {}): string {
  const u = new URL(baseUrl.replace(/\/+$/, "") + path);
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== "") u.searchParams.set(k, String(v));
  return u.toString();
}

export class LiveClient implements MailMonitorApi {
  readonly mode = "live" as const;
  private readonly baseUrl: string;
  private readonly auth: string;
  private readonly fetchImpl: FetchLike;
  private readonly timeoutMs: number;

  constructor(opts: LiveOptions) {
    this.baseUrl = opts.baseUrl ?? DEFAULT_BASE_URL;
    if (!this.baseUrl.startsWith("https://")) throw new Error("MailMonitor API requires https (Basic auth).");
    this.auth = "Basic " + Buffer.from(`${opts.username}:${opts.password}`).toString("base64");
    this.fetchImpl = opts.fetch ?? (globalThis.fetch as unknown as FetchLike);
    this.timeoutMs = opts.timeoutMs ?? 30_000;
  }

  private async get<T>(path: string, query: Query = {}): Promise<T> {
    const url = buildUrl(this.baseUrl, path, query);
    const res = await Promise.race([
      this.fetchImpl(url, { method: "GET", headers: { Authorization: this.auth, Accept: "application/json" } }),
      new Promise<never>((_, rej) => setTimeout(() => rej(new Error("MailMonitor API timed out")), this.timeoutMs).unref?.()),
    ]);
    const body = await res.text();
    if (!res.ok) {
      const hint =
        res.status === 401 ? "MailMonitor rejected the login. Check MAILMONITOR_USERNAME/PASSWORD, and ask MailMonitor to enable API access for the account."
        : res.status === 403 ? "This MailMonitor account is not permitted to use this call (for example, sub-accounts are agency-only)."
        : res.status === 404 ? "Not found. Check the report ID / domain ID."
        : `MailMonitor API returned HTTP ${res.status}.`;
      throw new MailMonitorApiError(hint, res.status);
    }
    const trimmed = body.trim();
    try {
      return JSON.parse(trimmed) as T;
    } catch {
      return trimmed as unknown as T; // version / emailkey return plain text
    }
  }

  async version() { return String(await this.get<string | number>("/metadata/version")); }
  reportSummary(p: ReportSummaryParams) {
    return this.get<CampaignSummary[]>("/report/summary", { days: p.days, domain: p.domain, campaign: p.domain ? undefined : p.campaign });
  }
  delivery(id: number) { return this.get<DeliveryReport>(`/report/delivery/${id}`); }
  duration(id: number) { return this.get<DurationReport>(`/report/duration/${id}`); }
  spamfilter(id: number) { return this.get<SpamFilterReport>(`/report/spamfilter/${id}`); }
  gmailTabSummary(p: GmailTabParams) {
    return this.get<GmailTabResult[]>("/gmailtab/summary", {
      dateFilter: p.dateFilter, fromFilter: p.fromFilter, subjectLineFilter: p.subjectLineFilter, campaignId: p.campaignId,
    });
  }
  blacklistSummary(ip?: string) { return this.get<BlacklistHit[]>("/blacklist/summary", { IP: ip }); }
  blacklistIps() { return this.get<string[]>("/blacklist/ipToMonitor"); }
  alertEvents() { return this.get<AlertEvent[]>("/alert/events"); }
  alertTypes() { return this.get<AlertType[]>("/alert/types"); }
  dmarcSummary(p: DmarcSummaryParams) {
    return this.get<DmarcSummary>("/dmarc/summary", { days: p.days, page: p.page, limit: p.limit, domain: p.domain, reportId: p.reportId });
  }
  dmarcDomainDetails(domainId: number, date: string) {
    return this.get<DmarcDomainDetails>(`/dmarc/domain/${domainId}/details/${date}`);
  }
  usageAccount(p: UsageParams) { return this.get<UsageSummary>("/usage/account", { fromdate: p.fromdate, untildate: p.untildate }); }
  usageSubaccounts(p: UsageParams) { return this.get<SubaccountUsage[]>("/usage/subaccount", { fromdate: p.fromdate, untildate: p.untildate }); }
  seedList() { return this.get<string[]>("/setup/seedlist"); }
  async emailKey() { return String(await this.get<string>("/setup/emailkey")); }
}
