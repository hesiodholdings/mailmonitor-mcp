// Calls every tool once over stdio. Usage: node scripts/smoke.mjs [tool args json...]
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
const t = new StdioClientTransport({ command: "node", args: ["dist/cli.js"], env: { ...process.env, MAILMONITOR_USERNAME: "", MAILMONITOR_PASSWORD: "" } });
const c = new Client({ name: "smoke", version: "0" });
await c.connect(t);
const { tools } = await c.listTools();
console.log("TOOLS:", tools.map((x) => x.name).join(", "));
const calls = JSON.parse(process.argv[2] ?? "[]");
for (const [name, args] of calls) {
  const r = await c.callTool({ name, arguments: args });
  console.log(`\n===== ${name} ${JSON.stringify(args)}${r.isError ? " (ERROR)" : ""}\n` + r.content.map((x) => x.text).join("\n").slice(0, +(process.env.MAX ?? 1500)));
}
await c.close();
