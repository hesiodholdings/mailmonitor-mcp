// DNS blocklist lookups.
// Defaults are the lists whose published terms allow free use (SpamCop, PSBL, UCEPROTECT level 1). Each list's terms are recorded in docs/DNSBL-TERMS.md.
// Volume rules: at most 6 IPs per request, results cached for 10 minutes, only public IPv4 addresses,
// and lists whose terms need registration or a key are off unless the user supplies that key.
import { Dns } from "./dns.js";
import { isIPv4, isNonPublicIPv4, reverseIPv4 } from "./parsers.js";

export interface Dnsbl {
  id: string;
  name: string;
  zone: string;
  /** Return codes that mean "listed" (anything in 127.0.0.0/8 not in `errorCodes`). */
  errorCodes?: string[];
  info: string;
  termsUrl: string;
  /** Major list: a listing usually affects delivery at many receivers. */
  major: boolean;
}

export const DEFAULT_DNSBLS: Dnsbl[] = [
  {
    id: "spamcop", name: "SpamCop Blocking List", zone: "bl.spamcop.net", major: true,
    info: "SpamCop has no manual removal: listings expire about 24 hours after spam reports stop.",
    termsUrl: "https://www.spamcop.net/bl.shtml",
  },
  {
    id: "psbl", name: "PSBL (Passive Spam Block List)", zone: "psbl.surriel.com", major: false,
    info: "Self-service removal at psbl.org.",
    termsUrl: "http://psbl.org/howto/",
  },
  {
    id: "uceprotect1", name: "UCEPROTECT Level 1", zone: "dnsbl-1.uceprotect.net", major: false,
    info: "Treat a Level 1 listing as a signal to investigate. Level 1 listings expire on their own once the IP stops hitting UCEPROTECT spam traps.",
    termsUrl: "https://www.uceprotect.net/en/index.php?m=13&s=0",
  },
];

/** Lists with registration needs or no published terms: off unless named in MAILMONITOR_DNSBL_OPTIN. */
export const OPTIN_DNSBLS: Dnsbl[] = [
  {
    id: "barracuda", name: "Barracuda Reputation Block List", zone: "b.barracudacentral.org", major: true,
    info: "Removal request at barracudacentral.org/rbl/removal-request after fixing the cause.",
    termsUrl: "https://www.barracudacentral.org/rbl",
  },
  {
    id: "mailspike", name: "Mailspike", zone: "bl.mailspike.net", major: false,
    info: "Reputation-based; listings clear as reputation improves.",
    termsUrl: "https://mailspike.io/",
  },
];

/** Spamhaus ZEN through the Data Query Service, only when the user supplies their own DQS key. */
export function spamhausDqs(key: string): Dnsbl {
  return {
    id: "spamhaus-zen", name: "Spamhaus ZEN (via your DQS key)", zone: `${key}.zen.dq.spamhaus.net`, major: true,
    errorCodes: ["127.255.255.252", "127.255.255.254", "127.255.255.255"],
    info: "Spamhaus lists are used by a very large share of receivers. Look up removal steps at check.spamhaus.org.",
    termsUrl: "https://www.spamhaus.org/data-query-service/",
  };
}

export function activeDnsbls(env: NodeJS.ProcessEnv = process.env): Dnsbl[] {
  const lists = [...DEFAULT_DNSBLS];
  const key = env.SPAMHAUS_DQS_KEY?.trim();
  if (key && /^[a-z0-9]{20,40}$/i.test(key)) lists.unshift(spamhausDqs(key));
  const optin = (env.MAILMONITOR_DNSBL_OPTIN ?? "").toLowerCase().split(",").map((x) => x.trim());
  for (const l of OPTIN_DNSBLS) if (optin.includes(l.id)) lists.push(l);
  return lists;
}

export interface DnsblResult { list: string; zone: string; status: "listed" | "not listed" | "could not check"; codes?: string[]; note?: string; major: boolean }

export async function checkIp(dns: Dns, ip: string, lists: Dnsbl[]): Promise<DnsblResult[]> {
  if (!isIPv4(ip) || isNonPublicIPv4(ip)) throw new Error(`${ip} is not a public IPv4 address`);
  const rev = reverseIPv4(ip);
  return Promise.all(lists.map(async (l): Promise<DnsblResult> => {
    const r = await dns.aRaw(`${rev}.${l.zone}`);
    const zone = l.id === "spamhaus-zen" ? "zen.dq.spamhaus.net" : l.zone;
    if (r.error) return { list: l.name, zone, status: "could not check", note: `DNS error ${r.error}`, major: l.major };
    if (!r.listed) return { list: l.name, zone, status: "not listed", major: l.major };
    const bad = r.codes.filter((c) => l.errorCodes?.includes(c) || !c.startsWith("127."));
    if (bad.length && bad.length === r.codes.length) {
      return { list: l.name, zone, status: "could not check", codes: r.codes, note: "The list refused the query (often because it came through a shared public DNS resolver).", major: l.major };
    }
    return { list: l.name, zone, status: "listed", codes: r.codes.filter((c) => !bad.includes(c)), note: l.info, major: l.major };
  }));
}

/** Shared public resolvers. Some lists refuse or mis-answer queries from them. */
const PUBLIC_RESOLVERS = /^(8\.8\.[48]\.[48]|1\.[01]\.[01]\.1|9\.9\.9\.(9|10|11)|149\.112\.112\.112|208\.67\.22[02]\.22[02]|2001:4860:4860::88[48]8|2606:4700:4700::1[01]{3})$/;
export function publicResolverWarning(servers: string[]): string | undefined {
  const pub = servers.map((s) => s.replace(/^\[|\](:\d+)?$/g, "").replace(/:53$/, "")).filter((s) => PUBLIC_RESOLVERS.test(s));
  return pub.length
    ? `Your DNS resolver (${pub.join(", ")}) is a shared public resolver. Some blocklists refuse or mis-answer queries from these, so a "not listed" result is less certain.`
    : undefined;
}
