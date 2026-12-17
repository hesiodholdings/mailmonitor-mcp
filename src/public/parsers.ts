// Pure parsers for SPF, DMARC and DKIM records. No network access here, so they are easy to test.
import { createPublicKey } from "node:crypto";

export type Severity = "ok" | "info" | "warn" | "fail";
export interface Finding { severity: Severity; text: string }

// ---------- SPF (RFC 7208) ----------
export interface SpfTerm { qualifier: "+" | "-" | "~" | "?"; mechanism: string; value?: string; raw: string }
export interface SpfRecord { raw: string; terms: SpfTerm[]; redirect?: string; exp?: string; all?: SpfTerm; unknown: string[] }

const SPF_MECHS = new Set(["all", "include", "a", "mx", "ptr", "ip4", "ip6", "exists"]);
/** Mechanisms and modifiers that cost a DNS lookup toward the limit of 10. */
export const SPF_LOOKUP_MECHS = new Set(["include", "a", "mx", "ptr", "exists"]);

export function isSpf(txt: string): boolean {
  return /^v=spf1(\s|$)/i.test(txt.trim());
}

export function parseSpf(raw: string): SpfRecord {
  const rec: SpfRecord = { raw, terms: [], unknown: [] };
  const parts = raw.trim().split(/\s+/).slice(1);
  for (const part of parts) {
    const mod = /^([a-z][a-z0-9_.-]*)=(.*)$/i.exec(part);
    if (mod) {
      const name = mod[1].toLowerCase();
      if (name === "redirect") rec.redirect = mod[2];
      else if (name === "exp") rec.exp = mod[2];
      else rec.unknown.push(part);
      continue;
    }
    let q: SpfTerm["qualifier"] = "+";
    let rest = part;
    if ("+-~?".includes(rest[0])) { q = rest[0] as SpfTerm["qualifier"]; rest = rest.slice(1); }
    const m = /^([a-z0-9]+)(?:[:/](.*))?$/i.exec(rest);
    if (!m || !SPF_MECHS.has(m[1].toLowerCase())) { rec.unknown.push(part); continue; }
    const mech = m[1].toLowerCase();
    const value = rest.length > mech.length ? rest.slice(mech.length + (rest[mech.length] === ":" ? 1 : 0)) : undefined;
    const term: SpfTerm = { qualifier: q, mechanism: mech, value: value || undefined, raw: part };
    rec.terms.push(term);
    if (mech === "all") rec.all = term;
  }
  return rec;
}

/** Lookups this record itself costs (not counting nested includes). */
export function spfDirectLookups(rec: SpfRecord): number {
  return rec.terms.filter((t) => SPF_LOOKUP_MECHS.has(t.mechanism)).length + (rec.redirect ? 1 : 0);
}

export function spfFindings(records: string[], totalLookups?: number, voidLookups?: number): Finding[] {
  const spf = records.filter(isSpf);
  if (spf.length === 0) return [{ severity: "fail", text: "No SPF record. Receivers cannot confirm which servers may send for this domain. Publish one TXT record starting with v=spf1 that lists your sending services." }];
  if (spf.length > 1) return [{ severity: "fail", text: `${spf.length} SPF records found. A domain must have exactly one; with more, SPF fails for every message (permerror). Merge them into one record.` }];
  const rec = parseSpf(spf[0]);
  const out: Finding[] = [];
  const all = rec.all;
  if (!all && !rec.redirect) out.push({ severity: "warn", text: "SPF has no closing 'all' rule, so mail from unlisted servers gets a neutral result. End the record with ~all or -all." });
  else if (all?.qualifier === "+") out.push({ severity: "fail", text: "SPF ends in +all, which authorises every server on the internet to send as this domain. Change it to ~all or -all." });
  else if (all?.qualifier === "?") out.push({ severity: "warn", text: "SPF ends in ?all (neutral), which gives no protection. Use ~all or -all." });
  else if (all?.qualifier === "~") out.push({ severity: "ok", text: "SPF ends in ~all (soft fail): unlisted servers are flagged. Fine for most senders." });
  else if (all?.qualifier === "-") out.push({ severity: "ok", text: "SPF ends in -all (hard fail): only listed servers may send." });
  if (rec.terms.some((t) => t.mechanism === "ptr")) out.push({ severity: "warn", text: "SPF uses the 'ptr' mechanism, which RFC 7208 says not to use. Some receivers ignore it. Replace it with ip4/ip6 or include." });
  if (rec.unknown.length) out.push({ severity: "warn", text: `SPF contains terms receivers will not understand: ${rec.unknown.join(" ")}. Check for typos.` });
  if (totalLookups !== undefined) {
    if (totalLookups > 10) out.push({ severity: "fail", text: `SPF needs ${totalLookups} DNS lookups; the limit is 10. Receivers return permerror and SPF fails. Remove unused includes or flatten some to ip4/ip6.` });
    else if (totalLookups >= 8) out.push({ severity: "warn", text: `SPF needs ${totalLookups} of the 10 allowed DNS lookups. Adding one more sending service could break it.` });
    else out.push({ severity: "ok", text: `SPF needs ${totalLookups} of the 10 allowed DNS lookups.` });
  }
  if (voidLookups !== undefined && voidLookups > 2) out.push({ severity: "warn", text: `SPF has ${voidLookups} lookups that return nothing (the limit is 2). Remove includes that point at domains with no SPF record.` });
  return out;
}

// ---------- DMARC (RFC 7489) ----------
export interface DmarcRecord {
  raw: string; v?: string; p?: string; sp?: string; pct?: number; rua: string[]; ruf: string[];
  adkim?: string; aspf?: string; fo?: string; tags: Record<string, string>;
}

export function isDmarc(txt: string): boolean {
  return /^v=DMARC1\s*(;|$)/i.test(txt.trim());
}

export function parseDmarc(raw: string): DmarcRecord {
  const tags: Record<string, string> = {};
  for (const piece of raw.split(";")) {
    const i = piece.indexOf("=");
    if (i < 0) continue;
    const k = piece.slice(0, i).trim().toLowerCase();
    if (k) tags[k] = piece.slice(i + 1).trim();
  }
  const list = (s?: string) => (s ? s.split(",").map((x) => x.trim()).filter(Boolean) : []);
  return {
    raw, tags, v: tags.v, p: tags.p?.toLowerCase(), sp: tags.sp?.toLowerCase(),
    pct: tags.pct !== undefined ? Number(tags.pct) : undefined,
    rua: list(tags.rua), ruf: list(tags.ruf), adkim: tags.adkim?.toLowerCase(), aspf: tags.aspf?.toLowerCase(), fo: tags.fo,
  };
}

export function dmarcFindings(records: string[], foundAt?: string, domain?: string): Finding[] {
  const dm = records.filter(isDmarc);
  if (dm.length === 0) return [{ severity: "fail", text: "No DMARC record at _dmarc." + (domain ?? "the domain") + ". Gmail and Yahoo require one for bulk senders, and without it anyone can spoof the domain unnoticed. Start with v=DMARC1; p=none; rua=mailto:<your report address>." }];
  if (dm.length > 1) return [{ severity: "fail", text: `${dm.length} DMARC records found. Receivers ignore DMARC when there is more than one. Keep exactly one.` }];
  const r = parseDmarc(dm[0]);
  const out: Finding[] = [];
  if (foundAt && domain && foundAt !== domain) out.push({ severity: "info", text: `No DMARC record on ${domain} itself; the organisational-domain record at _dmarc.${foundAt} applies.` });
  if (!r.p || !["none", "quarantine", "reject"].includes(r.p)) out.push({ severity: "fail", text: `DMARC policy tag p is ${r.p ? `"${r.p}", which is not valid` : "missing"}. It must be none, quarantine or reject.` });
  else if (r.p === "none") out.push({ severity: "warn", text: "DMARC policy is p=none: monitoring only. Spoofed mail is still delivered. Once reports show all real senders pass, move to quarantine, then reject." });
  else out.push({ severity: "ok", text: `DMARC policy is p=${r.p}: receivers act on mail that fails authentication.` });
  if (r.pct !== undefined && (Number.isNaN(r.pct) || r.pct < 100)) out.push({ severity: "info", text: `pct=${r.tags.pct}: the policy applies to only part of failing mail.` });
  if (r.sp && r.p && r.sp !== r.p) out.push({ severity: "info", text: `Subdomains use a different policy (sp=${r.sp}).` });
  if (r.rua.length === 0) out.push({ severity: "warn", text: "No rua address, so no aggregate reports are sent. You cannot see who is sending as this domain or what fails. Add rua=mailto:<report address>." });
  else out.push({ severity: "ok", text: `Aggregate reports go to ${r.rua.join(", ")}.` });
  if (r.adkim === "s" || r.aspf === "s") out.push({ severity: "info", text: "Strict alignment is on (adkim=s or aspf=s). Mail sent through a provider using a subdomain will fail DMARC." });
  return out;
}

// ---------- DKIM (RFC 6376) ----------
export interface DkimKey { raw: string; v?: string; k: string; p: string; t?: string; bits?: number; revoked: boolean; tags: Record<string, string> }

export function parseDkim(raw: string): DkimKey {
  const tags: Record<string, string> = {};
  for (const piece of raw.split(";")) {
    const i = piece.indexOf("=");
    if (i < 0) continue;
    tags[piece.slice(0, i).trim().toLowerCase()] = piece.slice(i + 1).replace(/\s+/g, "");
  }
  const p = tags.p ?? "";
  const k = (tags.k ?? "rsa").toLowerCase();
  return { raw, tags, v: tags.v, k, p, t: tags.t, revoked: p === "", bits: p ? keyBits(p, k) : undefined };
}

export function keyBits(b64: string, k = "rsa"): number | undefined {
  if (k === "ed25519") return 256;
  try {
    const key = createPublicKey({ key: Buffer.from(b64, "base64"), format: "der", type: "spki" });
    return key.asymmetricKeyDetails?.modulusLength;
  } catch {
    try {
      const key = createPublicKey({ key: Buffer.from(b64, "base64"), format: "der", type: "pkcs1" });
      return key.asymmetricKeyDetails?.modulusLength;
    } catch {
      return undefined;
    }
  }
}

export function dkimFindings(found: { selector: string; record: string }[], checked: string[]): Finding[] {
  if (found.length === 0) {
    return [{ severity: "warn", text: `No DKIM key found at the ${checked.length} selectors checked (${checked.join(", ")}). DKIM may still be set up under another selector: the selector is the s= value in the DKIM-Signature header of a message you sent. Run this check again with that selector.` }];
  }
  const out: Finding[] = [];
  for (const f of found) {
    const key = parseDkim(f.record);
    if (key.revoked) out.push({ severity: "warn", text: `Selector "${f.selector}" has an empty key (p=), meaning the key is revoked. Mail signed with it fails DKIM.` });
    else if (key.bits !== undefined && key.k === "rsa" && key.bits < 1024) out.push({ severity: "fail", text: `Selector "${f.selector}" uses a ${key.bits}-bit RSA key. Receivers reject keys under 1024 bits. Rotate to 2048-bit.` });
    else if (key.bits === 1024) out.push({ severity: "info", text: `Selector "${f.selector}": 1024-bit RSA key. It works; 2048-bit is the current recommendation.` });
    else if (key.bits === undefined) out.push({ severity: "warn", text: `Selector "${f.selector}": key could not be read. Check the record for copy-paste breaks.` });
    else out.push({ severity: "ok", text: `Selector "${f.selector}": ${key.bits}-bit ${key.k.toUpperCase()} key published.` });
    if (key.t?.split(":").includes("y")) out.push({ severity: "info", text: `Selector "${f.selector}" is in test mode (t=y); some receivers treat its results as advisory.` });
  }
  return out;
}

// ---------- IP helpers ----------
export function isIPv4(s: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  return !!m && m.slice(1).every((o) => Number(o) <= 255);
}

/** Private, loopback, link-local, CGNAT and documentation ranges: never query public DNSBLs for these. */
export function isNonPublicIPv4(s: string): boolean {
  const [a, b, c] = s.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224
    || (a === 192 && b === 0 && c === 2) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113);
}

export function reverseIPv4(ip: string): string {
  return ip.split(".").reverse().join(".");
}

export function summarise(findings: Finding[]): string {
  const icon: Record<Severity, string> = { ok: "OK  ", info: "NOTE", warn: "WARN", fail: "FAIL" };
  return findings.map((f) => `- [${icon[f.severity]}] ${f.text}`).join("\n");
}
