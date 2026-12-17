# Blocklist (DNSBL) terms and how this server follows them

`check_domain_blocklists` runs on the user's machine, through the user's own DNS resolver, with at most 6 IPs per request and a 10-minute cache. Each list was checked against its published terms on 2026-12-17.

## On by default

| List | Zone | Terms | Why it is on |
|---|---|---|---|
| SpamCop | `bl.spamcop.net` | https://www.spamcop.net/bl.shtml | No usage restrictions, registration or volume cap published |
| PSBL | `psbl.surriel.com` | http://psbl.org/howto/ | "Anybody is free to use PSBL" |
| UCEPROTECT Level 1 | `dnsbl-1.uceprotect.net` | https://www.uceprotect.net/en/index.php?m=13&s=0 | Licence allows use "for any purpose with or without fee"; above 100,000 queries a day they ask for rsync. Levels 2 and 3 are not queried. |

## Opt-in only

| List | How to turn on | Why it is off by default |
|---|---|---|
| Spamhaus ZEN | `SPAMHAUS_DQS_KEY=<your key>` (uses `<key>.zen.dq.spamhaus.net`) | The public mirrors are for non-commercial use only, and refuse public resolvers (they answer `127.255.255.254`). The free DQS key is also non-commercial; commercial users need a paid DQS key. The server never ships a key of its own. Answers `127.255.255.252/254/255` are reported as "could not check", never as "listed". https://www.spamhaus.org/blocklists/dnsbl-fair-use-policy/ |
| Barracuda BRBL | `MAILMONITOR_DNSBL_OPTIN=barracuda` | Free, but the querying DNS server must be registered with Barracuda Central first. https://www.barracudacentral.org/rbl |
| Mailspike | `MAILMONITOR_DNSBL_OPTIN=mailspike` | No published usage terms. |

## Not used

- **SURBL** and **URIBL** (domain lists): SURBL requires a data agreement for any product that uses its data; URIBL may refuse commercial services.
- **SORBS**: shut down in June 2024.
- **JunkEmailFilter Hostkarma**: no terms found; its `127.0.0.1` answer means "whitelisted", which is easy to misread.

## Open question

Apart from SURBL, no list says outright whether a vendor's free tool that runs on users' own machines counts as the vendor's commercial use. An official MailMonitor version should confirm with each operator in writing, or use the datafeeds MailMonitor already licenses for its own blocklist monitoring.
