import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  dkimFindings, dmarcFindings, isNonPublicIPv4, isSpf, keyBits, parseDkim, parseDmarc, parseSpf,
  reverseIPv4, spfDirectLookups, spfFindings,
} from "../src/public/parsers.js";

const der = (bits: number) =>
  generateKeyPairSync("rsa", { modulusLength: bits }).publicKey.export({ type: "spki", format: "der" }).toString("base64");

describe("SPF", () => {
  it("parses mechanisms, qualifiers and modifiers", () => {
    const r = parseSpf("v=spf1 ip4:192.0.2.0/24 include:_spf.google.com a mx:mail.example.com ~all");
    expect(r.terms.map((t) => [t.qualifier, t.mechanism, t.value])).toEqual([
      ["+", "ip4", "192.0.2.0/24"], ["+", "include", "_spf.google.com"], ["+", "a", undefined], ["+", "mx", "mail.example.com"], ["~", "all", undefined],
    ]);
    expect(r.all?.qualifier).toBe("~");
    expect(spfDirectLookups(r)).toBe(3);
  });
  it("handles redirect and unknown terms", () => {
    const r = parseSpf("v=spf1 redirect=_spf.example.com foo:bar");
    expect(r.redirect).toBe("_spf.example.com");
    expect(r.unknown).toEqual(["foo:bar"]);
    expect(spfDirectLookups(r)).toBe(1);
  });
  it("recognises SPF records only", () => {
    expect(isSpf("v=spf1 -all")).toBe(true);
    expect(isSpf("v=spf10 -all")).toBe(false);
    expect(isSpf("google-site-verification=abc")).toBe(false);
  });
  it("flags missing, duplicate, +all and too many lookups", () => {
    expect(spfFindings(["other"])[0]).toMatchObject({ severity: "fail" });
    expect(spfFindings(["v=spf1 -all", "v=spf1 ~all"])[0].text).toMatch(/2 SPF records/);
    expect(spfFindings(["v=spf1 +all"]).some((f) => f.severity === "fail" && /\+all/.test(f.text))).toBe(true);
    expect(spfFindings(["v=spf1 include:a.example ~all"], 12).some((f) => f.severity === "fail" && /12 DNS lookups/.test(f.text))).toBe(true);
    expect(spfFindings(["v=spf1 include:a.example ~all"], 9).some((f) => f.severity === "warn")).toBe(true);
    expect(spfFindings(["v=spf1 ptr -all"]).some((f) => /ptr/.test(f.text))).toBe(true);
    expect(spfFindings(["v=spf1 ip4:192.0.2.1"]).some((f) => /no closing 'all'/.test(f.text))).toBe(true);
  });
});

describe("DMARC", () => {
  it("parses tags", () => {
    const r = parseDmarc("v=DMARC1; p=quarantine; sp=reject; pct=50; rua=mailto:a@x.example,mailto:b@y.example; adkim=s");
    expect(r).toMatchObject({ v: "DMARC1", p: "quarantine", sp: "reject", pct: 50, adkim: "s" });
    expect(r.rua).toEqual(["mailto:a@x.example", "mailto:b@y.example"]);
  });
  it("explains p=none, missing rua and missing record", () => {
    const f = dmarcFindings(["v=DMARC1; p=none"]);
    expect(f.some((x) => /monitoring only/.test(x.text))).toBe(true);
    expect(f.some((x) => /No rua/.test(x.text))).toBe(true);
    expect(dmarcFindings([], undefined, "x.example")[0]).toMatchObject({ severity: "fail" });
    expect(dmarcFindings(["v=DMARC1; p=reject; rua=mailto:r@x.example"]).every((x) => x.severity !== "fail" && x.severity !== "warn")).toBe(true);
  });
  it("rejects invalid policy and notes inherited record", () => {
    expect(dmarcFindings(["v=DMARC1; p=block"]).some((x) => x.severity === "fail")).toBe(true);
    expect(dmarcFindings(["v=DMARC1; p=reject; rua=mailto:r@x.example"], "example.com", "mail.example.com")[0].text).toMatch(/organisational-domain/);
  });
});

describe("DKIM", () => {
  it("reads key size from the public key", () => {
    expect(keyBits(der(2048))).toBe(2048);
    expect(keyBits(der(1024))).toBe(1024);
    expect(keyBits("not-base64-key")).toBeUndefined();
  });
  it("parses a record with whitespace in p= and detects revoked keys", () => {
    const k = der(2048);
    const rec = parseDkim(`v=DKIM1; k=rsa; p=${k.slice(0, 100)} ${k.slice(100)}`);
    expect(rec.bits).toBe(2048);
    expect(parseDkim("v=DKIM1; p=").revoked).toBe(true);
  });
  it("gives findings", () => {
    expect(dkimFindings([], ["default", "google"])[0].text).toMatch(/selector/);
    expect(dkimFindings([{ selector: "s1", record: `v=DKIM1; p=${der(2048)}` }], ["s1"])[0]).toMatchObject({ severity: "ok" });
    expect(dkimFindings([{ selector: "s1", record: `v=DKIM1; p=${der(1024)}` }], ["s1"])[0]).toMatchObject({ severity: "info" });
    expect(dkimFindings([{ selector: "s1", record: "v=DKIM1; p=" }], ["s1"])[0].text).toMatch(/revoked/);
  });
});

describe("IP helpers", () => {
  it("reverses and screens IPs", () => {
    expect(reverseIPv4("192.0.2.1")).toBe("1.2.0.192");
    expect(isNonPublicIPv4("10.1.2.3")).toBe(true);
    expect(isNonPublicIPv4("198.51.100.7")).toBe(true);
    expect(isNonPublicIPv4("8.8.8.8")).toBe(false);
  });
});
