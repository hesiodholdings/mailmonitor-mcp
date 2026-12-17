#!/usr/bin/env node
// mailmonitor-mcp: stdio by default; `--http` (or MCP_TRANSPORT=http) serves streamable HTTP at /mcp.
import { createServer as createHttpServer } from "node:http";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { apiFromEnv, createServer, VERSION } from "./server.js";

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--version")) { console.log(VERSION); return; }
  const api = apiFromEnv();
  const http = args.includes("--http") || process.env.MCP_TRANSPORT === "http";
  if (!http) {
    await createServer(api).connect(new StdioServerTransport());
    process.stderr.write(`mailmonitor-mcp ${VERSION} on stdio (${api.mode} mode)\n`);
    return;
  }
  const port = Number(process.env.PORT ?? 3333);
  const host = process.env.HOST ?? "127.0.0.1";
  const srv = createHttpServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname === "/health") { res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true, mode: api.mode, version: VERSION })); return; }
    if (url.pathname !== "/mcp") { res.writeHead(404).end(); return; }
    if (req.method !== "POST") {
      res.writeHead(405, { "content-type": "application/json", allow: "POST" })
        .end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed (stateless server: POST only)" }, id: null }));
      return;
    }
    // Stateless: a fresh server and transport per request.
    const server = createServer(api);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => { transport.close(); server.close(); });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res);
    } catch (e) {
      if (!res.headersSent) res.writeHead(500).end(String(e));
    }
  });
  srv.listen(port, host, () => process.stderr.write(`mailmonitor-mcp ${VERSION} on http://${host}:${port}/mcp (${api.mode} mode)\n`));
}

main().catch((e: unknown) => {
  process.stderr.write(`mailmonitor-mcp: ${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
});
