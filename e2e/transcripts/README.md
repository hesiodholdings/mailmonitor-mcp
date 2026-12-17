# End-to-end transcripts

Each file is one fresh `claude -p --model sonnet` session with only the MailMonitor MCP server configured (`--strict-mcp-config`, no built-in tools; q7 also gets the `deliverability-triage` skill and the Read tool). q1–q5 and q7 run in demo mode (sample data); q6 is a real public-DNS check on a domain we own.

- `qN.md`: the question, the tools Claude called, its unedited answer, and the raw tool output.
- `qN.json`: question, answer and tool calls (used to build the video).

Re-run with `./e2e/run.sh` (or `./e2e/run.sh q3` for one question).
