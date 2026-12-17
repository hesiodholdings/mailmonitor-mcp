# MailMonitor posts to cite

Only cite URLs from this file. Quotes marked **Q** are exact and may be repeated word for word. Everything else is a paraphrase: use the idea, not as a quote. Checked 2026-12-17.

## Seed tests and inbox placement

- **How to Test Email Inbox Placement in 2025**: https://www.mailmonitor.com/how-to-test-email-inbox-placement-in-2025/
  Set up SPF, DKIM and DMARC before testing; use seed lists to see placement across providers, including spam and tabs.
  Q: "Keep bounce rates under 2% and spam complaints below 0.1% to avoid being flagged."
  Q: "The goal: 80%+ inbox rates, with top performers aiming for 90% or higher."
- **Email Seed Testing: Truth vs. Myth**: https://www.mailmonitor.com/email-seed-testing-facts/
  A seed test shows which providers inbox you and how fast mail arrives. List cleaning alone won't fix spam traps, listings or complaints.
- **Pre and Post Send Inbox Placement Analytics and Spam Score Testing**: https://www.mailmonitor.com/inbox-placement-and-spam-score-testing/
  Common causes of spam placement: a blocklisted domain, missing SPF or DKIM, misconfigured DMARC, spam-like content and links. Check spam score and seed placement before sending.
- **High-Volume Email: Deliverability at Scale**: https://www.mailmonitor.com/high-volume-email/
  Q: ""Delivered" is not "inbox." Measure placement with seed testing, reputation data and blocklist monitoring, not open rates alone."

## Spam placement and content

- **Why Are My Emails Going to Spam?**: https://www.mailmonitor.com/why-are-my-emails-going-to-spam/
  Causes: low sender reputation, missing or incorrect authentication, inconsistent volume. Content triggers: trigger words, suspicious links, all caps or excess punctuation, too many images, misleading subject, no physical address or unsubscribe link. Use your own domain for links and images; include a plain-text part.
  Q: "If inactive users outweigh active users in your mailing list, your emails may start going to spam."
- **Why Emails Go to Spam: 5 Common Causes**: https://www.mailmonitor.com/why-emails-go-to-spam-5-common-causes/
  List every sender in SPF; sign DKIM with a 2048-bit key; start DMARC at p=none, then tighten; use separate subdomains for marketing and transactional mail.
  Q: "Providers like Gmail and Yahoo expect spam complaint rates to stay below 0.3%"
  Q: "Spam filters prefer emails where at least 60% of the content is text."
- **Spam Filters: How They Work**: https://www.mailmonitor.com/spam-filters/
  Filters weigh IP/domain, content, reputation and engagement. Check spam score before sending; fewer links, link text that matches the destination; balance images with text.
  Q: "Spam filters can't read images"
- **How to interpret spam filter scores**: https://www.mailmonitor.com/knowledge-database-how-to-interpret-spam-filter-scores/
  Covers SpamAssassin, Symantec and Barracuda scores. A higher score is worse.
- **Words and Phrases to Avoid**: https://www.mailmonitor.com/words-and-phrases-to-avoid-in-your-email-marketing-campaigns-to-avoid-spam-filters/
  Avoid pressure and false-promise phrasing in subject lines ("Free", "Urgent", "Limited time offer", "100% free", "Risk-free").
- **Best Practices for Marketing Email Spam Testing**: https://www.mailmonitor.com/best-practices-email-spam-testing/
  Double opt-in; no bought lists; avoid spam-trigger subjects; keep authentication current; send HTML and plain-text versions.

## Gmail tabs

- **Make Your Gmail Campaigns Land in the Main Tab**: https://www.mailmonitor.com/make-your-gmail-campaigns-land-in-the-main-tab/
  Authenticate per Google's bulk-sender rules; fewer images and links; more personal, shorter mail; send to engaged users in smaller batches; ask subscribers to add you to contacts. (Do not repeat this post's advice to send from an @gmail.com address.)
- **Gmail Tab Tracking**: https://www.mailmonitor.com/gmail-tab-tracking/
  Marketing mail most often lands in Promotions; Primary gets more visibility. MailMonitor verifies the tab per seed.
- **Gmail Tabs: Good, Bad, or Neutral?**: https://www.mailmonitor.com/gmail-tabs-good-bad-neutral/
  MailMonitor's view: track the tab data and decide; Promotions is not automatically bad.

## Blocklists

- **Email Blacklists: How You End Up On Them & How You Get Off Them**: https://www.mailmonitor.com/email-blacklist/
  Lists to check: Spamhaus, Barracuda, SURBL, SpamCop.
  Q: "One of the main reasons for IPs to end up on a blacklist is the high rate of spam complaints from users."
- **You've Been Email Blacklisted… Now What?**: https://www.mailmonitor.com/email-blacklisted/
  Q: "for most, you will need to fix out the fundamental problems and wait it out." On a dedicated IP, a listing comes from your own sending and list practices.
- **How to Delist from Spamhaus ZEN**: https://www.mailmonitor.com/how-to-delist-from-spamhaus-zen/
  Stop sending, investigate, remove inactive and bounced addresses, then submit the removal form describing the fixes. Removal is not guaranteed.
- **How to Delist from Barracuda**: https://www.mailmonitor.com/sos-how-to-delist-from-barracuda/
  Causes include compromised servers, misconfiguration and unsecured contact forms. Removal is through Barracuda Central's form.
  Q: "Approval often means that they will have you delisted in less than a day."
- **How to Delist from SpamCop**: https://www.mailmonitor.com/sos-got-blocklisted-how-to-delist-from-spamcop/
  No manual removal.
  Q: "you'll eventually be removed from the blocklist after 24 hours if no more spam reports are made on your server."
- **How to Delist from CBL**: https://www.mailmonitor.com/sos-got-blocklisted-how-to-delist-from-cbl/
  A CBL listing means infection, botnet, open proxy or relay. Fix the server first, then self-delist.
- **Why Hotmail Is Blocking Your Emails**: https://www.mailmonitor.com/remove-ip-from-hotmail-blocklist/
  Read the bounce first: 550 5.7.1 is a policy or IP block; 4xx is a deferral. Fix authentication, clean the list, resume with small engaged segments, then use Microsoft's sender support form and check SNDS. Don't switch domains or IPs to dodge a block.
  Q: "A bounce with 550 5.7.515 means something different: your From domain failed Microsoft's authentication requirements for high-volume senders."
- **Remove Your IP From Gmail Blocklist**: https://www.mailmonitor.com/remove-ip-from-gmail-blocklist/
  Causes include volume spikes, spam traps, complaints, incomplete DNS and failed authentication. Check logs, compromised accounts and forwarding before submitting Google's form.

## Authentication

- **What You Need to Know about DMARC**: https://www.mailmonitor.com/dmarc/
  Alignment explained (relaxed vs strict); policies none (monitoring), quarantine, reject; tags rua, ruf, pct, adkim, aspf.
- **How To Use SPF**: https://www.mailmonitor.com/spf/
  Collect every sending service, build one record with includes, end with -all or ~all. Exceeding the lookup limit breaks the record. (Say "10 DNS lookups", not "10 includes".)
- **DKIM**: https://www.mailmonitor.com/dkim/
  Selectors allow several keys and rotation; verify the published key at selector._domainkey.domain.
- **DMARC Forensic Reports (RUF)**: https://www.mailmonitor.com/dmarc-forensic-reports/
  Use aggregate (rua) reports for routine monitoring.

## Bulk-sender rules, reputation and lists

- **Email Sending Limits: Quotas, Rates and Bulk Sender Rules**: https://www.mailmonitor.com/email-sending-limits/
  Q: "Keep complaints under 0.3% and aim for under 0.1%"
  Q: "Contacts with no engagement in 90 to 180 days should move to a re-permission flow and then be suppressed."
  One-click unsubscribe honoured within two days; valid forward and reverse DNS. 5xx means rejection or filtering; 4xx means throttling.
- **5 Steps to Repair a Bad Domain Reputation With Gmail**: https://www.mailmonitor.com/repair-a-bad-domain-reputation-with-gmail/
  Use Google Postmaster Tools; authenticate; use a subdomain for campaigns; send only to permission-based lists; keep a balanced frequency.
- **Email Engagement Metrics**: https://www.mailmonitor.com/email-engagement-metrics/
  Q: "Check inbox placement before you blame creative for a drop."
- **An Introductory Guide to Spam Traps**: https://www.mailmonitor.com/email-spam-traps/
  Pristine and recycled traps; remove inactives, reconfirm, double opt-in, never buy lists.
- **Spam Complaints and How to Prevent Them**: https://www.mailmonitor.com/spam-complaints-and-how-to-avoid-them/
  People complain when they don't remember subscribing, don't recognise the sender, or get too much mail. Make unsubscribing easy.
- **IP Warming: A Volume Ramp Plan**: https://www.mailmonitor.com/ip-warming/
  Warm up for a new IP, ESP, domain, after a pause, or before a volume jump. Authenticate first; start with the most engaged.
  Q: "Plan on a minimum of two to six weeks for the reputation to settle"

## Microsoft SNDS

- **Just What Is SNDS Anyway?**: https://www.mailmonitor.com/snds-defined/
  Free from Microsoft; shows complaints, filter results and trap hits that affect Outlook and Hotmail delivery.
- **SNDS Tracking and Automation**: https://www.mailmonitor.com/snds-tracking-automation/
  Senders with dedicated IPs can sign up; MailMonitor can import SNDS data.
