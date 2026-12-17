// Turns a claude -p stream-json log into a readable Markdown transcript (and a JSON for the video player).
import { readFileSync, writeFileSync } from "node:fs";
const [file, question] = process.argv.slice(2);
const events = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
const init = events.find((e) => e.type === "system" && e.subtype === "init");
const calls = [];
const results = {};
for (const e of events) {
  for (const c of e.message?.content ?? []) {
    if (e.type === "assistant" && c.type === "tool_use") calls.push({ id: c.id, name: c.name.replace(/^mcp__mailmonitor__/, ""), input: c.input });
    if (e.type === "user" && c.type === "tool_result") results[c.tool_use_id] = (Array.isArray(c.content) ? c.content.map((x) => x.text ?? "").join("\n") : String(c.content));
  }
}
const res = events.find((e) => e.type === "result");
const out = [
  `# ${question}`, "",
  `Model: ${init?.model ?? "?"} · MCP servers: ${(init?.mcp_servers ?? []).map((s) => `${s.name} (${s.status})`).join(", ")} · Built-in tools: ${(init?.tools ?? []).filter((t) => !t.startsWith("mcp__")).length}`, "",
  `**Tools used:** ${calls.map((c) => `\`${c.name}\``).join(", ") || "none"}`, "",
  "## Answer", "", res?.result ?? "(no result)", "",
  "## Tool calls", "",
  ...calls.flatMap((c) => [`### ${c.name} ${JSON.stringify(c.input)}`, "", "```", (results[c.id] ?? "").slice(0, 6000), "```", ""]),
  `_Turns: ${res?.num_turns ?? "?"} · duration ${(res?.duration_ms / 1000).toFixed(1)} s · is_error: ${res?.is_error}_`,
];
process.stdout.write(out.join("\n") + "\n");
writeFileSync(file.replace(/\.jsonl$/, ".json"), JSON.stringify({ question, answer: res?.result ?? "", tools: calls.map((c) => ({ name: c.name, input: c.input })), model: init?.model }, null, 2));
