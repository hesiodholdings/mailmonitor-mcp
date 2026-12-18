# MailMonitor MCP server

Seed tests, inbox placement, blocklists, alerts and DMARC from the MailMonitor API, as 12 read-only MCP tools over 16 endpoints, plus two free DNS-based checks and a triage skill. It answers questions like:

- "Where did Tuesday's campaign land at Gmail and Outlook?"
- "Are any of our sending IPs listed?"
- "What failed DMARC this week, and from which source?"
- "Why did the flash sale go to spam?"

The server is built to MailMonitor's published API (https://docs.mailmonitor.com/api-reference) and is **read-only**.

> Sample built by Hesiod Holdings for MailMonitor. Not an official MailMonitor product.

## Two modes

| | Demo mode (default) | Live mode |
|---|---|---|
| When | No credentials set | `MAILMONITOR_USERNAME` and `MAILMONITOR_PASSWORD` set |
| Data | A built-in sample account for a fictional sender, **Northwind Outfitters**: six campaigns with mixed placement, one IP on a blocklist, and DMARC failures from one unauthorised source | Your MailMonitor account, through the API (HTTP Basic auth, the same login as the MailMonitor web app) |
| Labelling | Every answer starts with **SAMPLE DATA** | "Live MailMonitor data (read-only API)" |

Demo responses use the JSON shapes in the published API docs. The live client is tested against mocked responses and has not been run against the live API. MailMonitor must switch on API access for an account before live mode works (see "Metadata Service" in the API docs). Set `MAILMONITOR_MODE=demo` to force demo mode even when credentials are set.

The free domain checks (below) are real in both modes. They use public DNS only.

## Two-minute setup

You need Node.js 20 or later.

```bash
git clone https://github.com/hesiodholdings/mailmonitor-mcp.git
cd mailmonitor-mcp
npm install
npm run build
```

That gives you `dist/cli.js`. In the examples below, replace `/path/to/mailmonitor-mcp` with the folder's full path. Leave out the `env` block to run in demo mode.

### Claude Code

```bash
claude mcp add mailmonitor -- node /path/to/mailmonitor-mcp/dist/cli.js
# live:
claude mcp add mailmonitor -e MAILMONITOR_USERNAME=you@company.com -e MAILMONITOR_PASSWORD='...' -- node /path/to/mailmonitor-mcp/dist/cli.js
```

### Claude Desktop

Settings → Developer → Edit Config, then add to `claude_desktop_config.json` and restart Claude Desktop:

```json
{
  "mcpServers": {
    "mailmonitor": {
      "command": "node",
      "args": ["/path/to/mailmonitor-mcp/dist/cli.js"],
      "env": { "MAILMONITOR_USERNAME": "you@company.com", "MAILMONITOR_PASSWORD": "..." }
    }
  }
}
```

### Cursor

Add the same `mcpServers` block to `~/.cursor/mcp.json` (all projects) or `.cursor/mcp.json` (one project).

### ChatGPT, Claude.ai and other remote clients

These connect to a server by URL over streamable HTTP. Run:

```bash
npm run start:http          # serves http://127.0.0.1:3333/mcp
```

Then expose it over HTTPS (any reverse proxy or tunnel) and add the `/mcp` URL as a custom connector. In ChatGPT this is done with developer mode turned on; in Claude.ai, under Settings → Connectors → Add custom connector. `HOST` and `PORT` change the bind address.

To try it without installing anything, use the hosted **demo-only** endpoint: `https://mailmonitor-sample.vercel.app/mcp`. It runs on made-up sample data.

Do not expose a server that has live credentials on a public URL: the HTTP mode has no login of its own, so anyone with the URL could read the account. An official hosted version would add OAuth sign-in per customer.

## Tools

All tools are read-only.

**MailMonitor account (demo or live)**

| Tool | API call | Answers |
|---|---|---|
| `list_seed_tests` | `GET /report/summary` | Recent campaigns, overall inbox %, report IDs |
| `get_inbox_placement` | `GET /report/delivery/{reportid}` | Inbox / spam / missing per provider (Gmail, Yahoo, AOL, Microsoft, Apple, Comcast, Spectrum, Cox) |
| `get_spam_filter_scores` | `GET /report/spamfilter/{reportid}` | SpamAssassin, Barracuda and other filter scores and the rules that fired |
| `get_delivery_timing` | `GET /report/duration/{reportid}` | Arrival time spread per provider (throttling) |
| `get_gmail_tab_placement` | `GET /gmailtab/summary` | Primary vs Promotions vs other tabs |
| `get_blocklist_status` | `GET /blacklist/ipToMonitor`, `GET /blacklist/summary` | Monitored IPs and blocklist hits in the last 30 days |
| `get_alert_options` | `GET /alert/events`, `GET /alert/types` | What alerts can watch and where they go |
| `get_dmarc_summary` | `GET /dmarc/summary` | DMARC / SPF / DKIM pass and fail by day and domain |
| `get_dmarc_sources` | `GET /dmarc/domain/{domainId}/details/{date}` | Which sending IPs failed, combined over several days |
| `get_usage` | `GET /usage/account`, `GET /usage/subaccount` | Tests run, DNSBL and spam trap hits |
| `get_seed_list` | `GET /setup/seedlist`, `GET /setup/emailkey` | Seed addresses and key address, to run a seed test |
| `get_connection_status` | `GET /metadata/version` | Demo or live, and the API version |

**Free checks for any domain (no account needed)**

| Tool | What it does |
|---|---|
| `check_domain_authentication` | Reads SPF (including the 10-lookup limit), DKIM (20 common selectors plus one you name), DMARC and MX records, and explains problems in plain English |
| `check_domain_blocklists` | Finds a domain's own sending IPs from public DNS (or takes IPs you give) and looks them up on public blocklists |

Each free check ends with: *Full inbox placement needs a seed test: mailmonitor.com*. Anyone who asks their assistant "why are my emails going to spam?" gets a real answer and a path to a MailMonitor seed test.

Blocklist queries follow each list's published terms: at most 6 IPs per request, 10-minute cache, public IPv4 only. Spamhaus is off by default, because its free public mirrors are not for this kind of use; set `SPAMHAUS_DQS_KEY` to your own Spamhaus Data Query Service key to add it. See [docs/DNSBL-TERMS.md](docs/DNSBL-TERMS.md).

## Triage skill

`skills/deliverability-triage/SKILL.md` is an Agent Skill (works in Claude Code, Claude.ai and the Claude API). Give it a seed test or DMARC summary, from these tools or pasted in, and it writes a ranked fix list in plain English. Its advice is drawn from MailMonitor's own blog posts, which it cites.

Install for Claude Code: copy the `skills/deliverability-triage` folder into `~/.claude/skills/`.

## Environment variables

| Variable | Purpose |
|---|---|
| `MAILMONITOR_USERNAME`, `MAILMONITOR_PASSWORD` | MailMonitor login. Both set = live mode |
| `MAILMONITOR_MODE=demo` | Force demo mode |
| `MAILMONITOR_BASE_URL` | Override the API base URL (default `https://api.mailmonitorapp.com/mma`; https only) |
| `SPAMHAUS_DQS_KEY` | Add Spamhaus ZEN to blocklist checks, using your own key |
| `MAILMONITOR_DNS_SERVERS` | Comma-separated DNS servers for the free checks (default: the system resolver) |
| `MCP_TRANSPORT=http`, `PORT`, `HOST` | Serve streamable HTTP instead of stdio |

## Next (not in v1)

v1 is read-only on purpose. These API calls are next:

- Create and delete alerts (`POST /alert/handlers`, `DELETE /alert/handlers/{handlerId}`)
- Add an IP or domain to blocklist monitoring (`POST /blacklist/addIpToMonitor/{ip}`)
- Generate a DMARC record (`POST /dmarc/generateRecord`)
- Manage From addresses and the validation method (`/setup/email`, `/setup/validation*`)
- Create and delete sub-accounts for agencies (`/subaccount`)
- Read-only additions: email previews (`/preview/*`), delivery headers (`/report/deliveryheader/{id}`), Opentracker opens (`/opentracker/*`), and SNDS once its endpoints are documented
- OAuth sign-in for a hosted version, and listing in the MCP Registry under MailMonitor's own namespace

Write tools would ask for confirmation in the assistant before acting.

## Development

```bash
npm test             # unit tests: parsers, demo data, API paths (fake fetch), tools over MCP
npm run typecheck
./e2e/run.sh         # a fresh `claude -p` (Sonnet) with only this server answers e2e/questions.json
```

The tests never call the MailMonitor API: the live client is tested against a fake `fetch` to check that paths, query names and the auth header match the docs.

## License

Apache-2.0. See [LICENSE](LICENSE).
