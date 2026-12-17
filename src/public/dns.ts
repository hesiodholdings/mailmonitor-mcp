// Public DNS lookups for the no-account checks. Read-only; results cached in memory.
import { Resolver } from "node:dns/promises";
import { isIPv4, isNonPublicIPv4, isSpf, parseSpf, SPF_LOOKUP_MECHS } from "./parsers.js";

export interface DnsLike {
  resolveTxt(name: string): Promise<string[][]>;
  resolveMx(name: string): Promise<{ exchange: string; priority: number }[]>;
  resolve4(name: string): Promise<string[]>;
}

const NOT_FOUND = new Set(["ENOTFOUND", "ENODATA", "NXDOMAIN", "ENONAME"]);
export const isNotFound = (e: unknown) => NOT_FOUND.has((e as { code?: string })?.code ?? "");

const CACHE_MS = 10 * 60_000;

export class Dns {
  private cache = new Map<string, { at: number; value: Promise<unknown> }>();
  constructor(private readonly r: DnsLike = Dns.defaultResolver()) {}

  static defaultResolver(): DnsLike {
    const r = new Resolver({ timeout: 4000, tries: 2 });
    const servers = process.env.MAILMONITOR_DNS_SERVERS;
    if (servers) r.setServers(servers.split(",").map((s) => s.trim()).filter(Boolean));
    return r;
  }

  private cached<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value as Promise<T>;
    const value = fn();
    this.cache.set(key, { at: Date.now(), value });
    value.catch(() => this.cache.delete(key));
    return value;
  }

  /** TXT records joined per record; [] when the name does not exist. */
  txt(name: string): Promise<string[]> {
    return this.cached(`txt:${name}`, async () => {
      try { return (await this.r.resolveTxt(name)).map((chunks) => chunks.join("")); }
      catch (e) { if (isNotFound(e)) return []; throw e; }
    });
  }

  mx(name: string) {
    return this.cached(`mx:${name}`, async () => {
      try { return (await this.r.resolveMx(name)).sort((a, b) => a.priority - b.priority); }
      catch (e) { if (isNotFound(e)) return []; throw e; }
    });
  }

  a(name: string): Promise<string[]> {
    return this.cached(`a:${name}`, async () => {
      try { return await this.r.resolve4(name); }
      catch (e) { if (isNotFound(e)) return []; throw e; }
    });
  }

  /** A lookup that bypasses the not-found swallowing, for DNSBLs (NXDOMAIN = not listed). */
  async aRaw(name: string): Promise<{ listed: boolean; codes: string[]; error?: string }> {
    return this.cached(`araw:${name}`, async () => {
      try { return { listed: true, codes: await this.r.resolve4(name) }; }
      catch (e) {
        if (isNotFound(e)) return { listed: false, codes: [] };
        return { listed: false, codes: [], error: (e as { code?: string }).code ?? String(e) };
      }
    });
  }
}

export interface SpfWalk { record?: string; lookups: number; voidLookups: number; ip4: string[]; aHosts: string[]; includes: string[]; errors: string[] }

/** Walk an SPF record and its includes/redirects, counting DNS lookups the way receivers do (max depth 10). */
export async function walkSpf(dns: Dns, domain: string): Promise<SpfWalk> {
  const out: SpfWalk = { lookups: 0, voidLookups: 0, ip4: [], aHosts: [], includes: [], errors: [] };
  const seen = new Set<string>();
  async function visit(d: string, depth: number, top: boolean) {
    if (depth > 10 || seen.has(d)) return;
    seen.add(d);
    const recs = (await dns.txt(d)).filter(isSpf);
    if (top) out.record = recs[0];
    if (recs.length === 0) { if (!top) out.voidLookups++; return; }
    if (recs.length > 1) { out.errors.push(`${d} has ${recs.length} SPF records`); return; }
    const rec = parseSpf(recs[0]);
    for (const t of rec.terms) {
      if (SPF_LOOKUP_MECHS.has(t.mechanism)) out.lookups++;
      if (t.mechanism === "include" && t.value) { out.includes.push(t.value); await visit(t.value, depth + 1, false); }
      if (top && t.mechanism === "ip4" && t.value) out.ip4.push(t.value);
      if (top && t.mechanism === "a") out.aHosts.push(t.value?.split("/")[0] || d);
    }
    if (rec.redirect && !rec.all) { out.lookups++; await visit(rec.redirect, depth + 1, top); }
  }
  await visit(domain, 0, true);
  return out;
}

/** DMARC record for a domain, falling back to the parent (organisational) domain as receivers do. */
export async function findDmarc(dns: Dns, domain: string): Promise<{ records: string[]; foundAt?: string }> {
  const labels = domain.toLowerCase().replace(/\.$/, "").split(".");
  for (let i = 0; i <= labels.length - 2; i++) {
    const d = labels.slice(i).join(".");
    const recs = (await dns.txt(`_dmarc.${d}`)).filter((t) => /^v=DMARC1/i.test(t.trim()));
    if (recs.length) return { records: recs, foundAt: d };
  }
  return { records: [] };
}

/** Selectors used by common sending platforms. The user can add their own. */
export const COMMON_DKIM_SELECTORS = [
  "default", "google", "selector1", "selector2", "k1", "k2", "s1", "s2", "dkim", "mail",
  "mandrill", "mxvault", "everlytickey1", "cm", "smtp", "sig1", "zoho", "mailjet", "ctct1", "pm",
];

export async function probeDkim(dns: Dns, domain: string, extra: string[] = []) {
  const selectors = [...new Set([...extra.map((s) => s.trim()).filter(Boolean), ...COMMON_DKIM_SELECTORS])];
  const found: { selector: string; record: string }[] = [];
  await Promise.all(selectors.map(async (s) => {
    try {
      const recs = (await dns.txt(`${s}._domainkey.${domain}`)).filter((t) => /(^|;)\s*(v=DKIM1|k=|p=)/i.test(t));
      if (recs.length) found.push({ selector: s, record: recs[0] });
    } catch { /* treat as not found */ }
  }));
  found.sort((a, b) => selectors.indexOf(a.selector) - selectors.indexOf(b.selector));
  return { selectors, found };
}

/** Best-effort list of a domain's own sending IPs from public DNS: SPF ip4 hosts, SPF a-hosts, and MX hosts. */
export async function discoverSendingIps(dns: Dns, domain: string, limit = 6): Promise<{ ips: string[]; sources: Record<string, string> }> {
  const sources: Record<string, string> = {};
  const add = (ip: string, src: string) => { if (isIPv4(ip) && !isNonPublicIPv4(ip) && !sources[ip]) sources[ip] = src; };
  const spf = await walkSpf(dns, domain).catch(() => undefined);
  for (const v of spf?.ip4 ?? []) {
    const [ip, len] = v.split("/");
    if (!len || len === "32") add(ip, "SPF ip4");
  }
  for (const h of spf?.aHosts ?? []) for (const ip of await dns.a(h).catch(() => [])) add(ip, `SPF a (${h})`);
  for (const m of (await dns.mx(domain).catch(() => [])).slice(0, 3)) {
    for (const ip of await dns.a(m.exchange).catch(() => [])) add(ip, `MX ${m.exchange}`);
  }
  const ips = Object.keys(sources).slice(0, limit);
  return { ips, sources: Object.fromEntries(ips.map((i) => [i, sources[i]])) };
}
