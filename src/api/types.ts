// Response shapes from MailMonitor's published API reference
// (https://docs.mailmonitor.com/api-reference). Field names match the docs exactly.

/** GET /report/summary */
export interface CampaignSummary {
  reportID: number;
  emailFrom: string;
  emailSubject: string;
  reportCreated: string;
  totalInbox: number;
  currentlyCollecting: number;
  campaignID?: string;
}

/** One destination inside GET /report/delivery/{reportid} */
export interface DeliveryDestination {
  name: string;
  inboxCount: number;
  spamCount: number;
  lostCount: number;
  seedNumber: number;
  inboxNumber: number;
  spamNumber: number;
}

/** GET /report/delivery/{reportid} */
export interface DeliveryReport {
  reportID: number;
  emailFrom: string;
  emailBody?: string;
  emailSubject: string;
  reportCreated: string;
  totalInbox: number;
  totalSpam: number;
  totalLost: number;
  currentlyCollecting: number;
  destinations: DeliveryDestination[];
}

/** GET /report/duration/{reportid} */
export interface DurationReport {
  reportID: number;
  emailFrom: string;
  emailSubject: string;
  reportCreated: string;
  totalMinTime: string;
  totalMaxTime: string;
  totalElapsedTime: string;
  currentlyCollecting: number;
  destinations: { name: string; maxTime: string; minTime: string; elapsedTime: string }[];
}

/** GET /report/spamfilter/{reportid} */
export interface SpamFilterReport {
  reportID: number;
  emailFrom: string;
  emailSubject: string;
  reportCreated: string;
  currentlyCollecting: number;
  spamFilters: { name: string; score: string; details: string }[];
}

/** GET /gmailtab/summary (array element) */
export interface GmailTabResult {
  emailID: number;
  testDate: string;
  emailFrom: string;
  emailSubject: string;
  gmailTabName: string;
  emailTo: string;
}

/** GET /blacklist/summary (array element) */
export interface BlacklistHit {
  blacklistURL: string;
  lastHitDate: string;
  ipAddress: string;
  blacklistName: string;
}

/** GET /alert/events (array element) */
export interface AlertEvent {
  description: string;
  eventCode: string;
  eventId: number;
}

/** GET /alert/types (array element) */
export interface AlertType {
  type: string;
}

/** GET /dmarc/summary */
export interface DmarcSummary {
  reports: {
    dateReport: string;
    domain: string;
    domainId: number;
    totalDkimFail: number;
    totalDkimPass: number;
    totalDmarcFail: number;
    totalDmarcPass: number;
    totalEmails: number;
    totalSpfFail: number;
    totalSpfPass: number;
  }[];
  totalRecords: number;
}

/** GET /dmarc/domain/{domainId}/details/{date} */
export interface DmarcDomainDetails {
  reports: {
    dkimDomain: string;
    dkimResult: string;
    dmarcResult: string;
    ipAddress: string;
    reportId: string;
    spfDomain: string;
    spfResult: string;
    totalEmails: number;
  }[];
}

/** GET /usage/account */
export interface UsageSummary {
  campaignCount: number;
  dnsblHits: number;
  spamtrapDomainHits: number;
  spamtrapIpHits: number;
  tabTrackingCount: number;
  previewCount: number;
}

/** GET /usage/subaccount (array element) */
export interface SubaccountUsage extends UsageSummary {
  email: string;
}

export interface ReportSummaryParams {
  days?: number;
  domain?: string;
  campaign?: string;
}

export interface GmailTabParams {
  dateFilter?: number;
  fromFilter?: string;
  subjectLineFilter?: string;
  campaignId?: string;
}

export interface DmarcSummaryParams {
  days: number;
  page: number;
  limit: number;
  domain?: string;
  reportId?: string;
}

export interface UsageParams {
  fromdate: string;
  untildate?: string;
}

/** The read-only slice of the MailMonitor API this server uses. Demo and live both implement it. */
export interface MailMonitorApi {
  readonly mode: "demo" | "live";
  version(): Promise<string>;
  reportSummary(p: ReportSummaryParams): Promise<CampaignSummary[]>;
  delivery(reportId: number): Promise<DeliveryReport>;
  duration(reportId: number): Promise<DurationReport>;
  spamfilter(reportId: number): Promise<SpamFilterReport>;
  gmailTabSummary(p: GmailTabParams): Promise<GmailTabResult[]>;
  blacklistSummary(ip?: string): Promise<BlacklistHit[]>;
  blacklistIps(): Promise<string[]>;
  alertEvents(): Promise<AlertEvent[]>;
  alertTypes(): Promise<AlertType[]>;
  dmarcSummary(p: DmarcSummaryParams): Promise<DmarcSummary>;
  dmarcDomainDetails(domainId: number, date: string): Promise<DmarcDomainDetails>;
  usageAccount(p: UsageParams): Promise<UsageSummary>;
  usageSubaccounts(p: UsageParams): Promise<SubaccountUsage[]>;
  seedList(): Promise<string[]>;
  emailKey(): Promise<string>;
}
