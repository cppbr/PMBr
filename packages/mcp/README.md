# PMBr MCP server

[Model Context Protocol](https://modelcontextprotocol.io) server for PMBr. Any MCP-capable AI can list, create and update projects, issues and cycles: Claude, ChatGPT/Codex, Gemini, Copilot, Cursor and others.

- **stdio** (default): for local clients (Claude Code/Desktop, Gemini CLI, Codex CLI, VS Code, Cursor).
- **Streamable HTTP** (`--http`, port 4100, path `/mcp`): for remote clients and APIs. Stateless; every request carries `Authorization: Bearer <token>`.

The server only talks to the PMBr REST API, so the API must be running (`npm run dev`). Back to the [main README](../../README.md) · [agent guide](../../AGENTS.md).

## Tools

| Tool | What it does |
|---|---|
| `whoami`, `list_users` | who you are / users you can assign |
| `list_projects`, `get_project`, `create_project` | projects, their statuses and labels |
| `list_issues` | combinable filters (lists = OR, fields = AND): `project`, `status`, `assignee` (`me`/`none`/e-mail), `label`, `priority`, `query` (includes comments), `due` (`overdue`/`week`/`none`/`any`), `cycle`, `open`, `sort`, `view`, `limit` |
| `list_views`, `create_view` | saved views (named filters), per project or global |
| `list_cycles`, `create_cycle`, `rollover_cycle` | cycles (sprints): status and progress, create, move unfinished issues to the next one |
| `get_issue` | full issue with comments and history |
| `create_issue`, `update_issue` | fields accept names: `status: "In Progress"`, `priority: "high"`, `assignee: "me"`, `labels: [...]`, `cycle: "current"` |
| `add_comment` | Markdown comment |
| `delete_issue` | permanent delete (marked destructive) |
| `search`, `fetch` | the format ChatGPT expects (connectors / deep research) |

Descriptions and comments are Markdown (GFM). To import a `.md` file, the AI reads it and passes the text — PMBr stores text only.

## Language

Tool descriptions, instructions and messages are in **English** by default. For Portuguese, start the server with `--lang pt-BR` (or set `"lang": "pt-BR"` in the profile in `~/.pmbr.json`, or `PMBR_LANG`). In HTTP mode the request's `Accept-Language` wins. API error messages follow the same language.

## One identity per AI

Each AI uses its own user, so the history reads "Gemini moved PMB-3 to Done".

```bash
npm run ai:add -- gemini "Gemini"
```

This creates `gemini@pmbr.local`, generates a token and saves it in `~/.pmbr.json` → `profiles.gemini`. Then start the server with `--profile gemini`. **No token is ever stored in the repository.** Pass the profile as an argument: stdio clients do not forward arbitrary environment variables.

Configuration precedence: `PMBR_TOKEN` / `PMBR_URL` / `PMBR_WEB_URL` / `PMBR_PROFILE` / `PMBR_LANG` env vars > profile > root of `~/.pmbr.json`.

## Client setup

In the examples, `/path/to/PMBr` is the repository path (on Windows use forward slashes, e.g. `C:/code/PMBr`).

### Claude Code — preconfigured
[`.mcp.json`](../../.mcp.json) at the repo root is picked up automatically; approve the `pmbr` server the first time. To use it from any folder:
```bash
claude mcp add pmbr --scope user -- node /path/to/PMBr/packages/mcp/src/index.mjs
```

### Claude Desktop
`claude_desktop_config.json`:
```json
{ "mcpServers": { "pmbr": { "command": "node", "args": ["/path/to/PMBr/packages/mcp/src/index.mjs"] } } }
```

### Gemini CLI — preconfigured
[`.gemini/settings.json`](../../.gemini/settings.json) uses the `gemini` profile, and [`GEMINI.md`](../../GEMINI.md) gives Gemini the agent guide. For global use, put the same block in `~/.gemini/settings.json` with an absolute path. Check with `/mcp` inside Gemini CLI.

### Codex CLI (OpenAI)
`~/.codex/config.toml`:
```toml
[mcp_servers.pmbr]
command = "node"
args = ["/path/to/PMBr/packages/mcp/src/index.mjs", "--profile", "gpt"]
```
Codex reads [`AGENTS.md`](../../AGENTS.md) automatically.

### VS Code (GitHub Copilot) — preconfigured
[`.vscode/mcp.json`](../../.vscode/mcp.json) uses the `copilot` profile. Create it first with `npm run ai:add -- copilot "Copilot"`.

### Cursor, Windsurf and other stdio clients
```json
{ "mcpServers": { "pmbr": { "command": "node", "args": ["/path/to/PMBr/packages/mcp/src/index.mjs", "--profile", "<profile>"] } } }
```

### ChatGPT (connectors / developer mode)
ChatGPT runs in the cloud and needs a **public HTTPS URL**. Since it cannot send custom headers without OAuth, the server uses the profile's token and is protected by a **secret path**:

```powershell
$env:PMBR_MCP_PATH = "/mcp/$([guid]::NewGuid().ToString('N'))"; $env:PMBR_MCP_PORT = "4101"; $env:PMBR_WEB_URL = "http://localhost:5173"
node packages/mcp/src/index.mjs --http --profile gpt --allow-default-token
```
In another terminal expose it with a tunnel, e.g. `cloudflared tunnel --url http://127.0.0.1:4101`. In ChatGPT → Settings → Connectors → Create, use `https://<your-tunnel>/mcp/<guid>` with authentication "None".

> ⚠️ Anyone with that URL acts as the GPT user in your PMBr. Shut the tunnel down when you are not using it.

### APIs (OpenAI Responses, Gemini API, Claude API, your own agents)
Use HTTP mode with a header (without `--allow-default-token`). OpenAI Responses API example:
```json
{ "type": "mcp", "server_label": "pmbr", "server_url": "https://<host>/mcp",
  "headers": { "Authorization": "Bearer <token>" }, "require_approval": "never" }
```
On the local network the URL is `http://127.0.0.1:4100/mcp`. The Python/TypeScript MCP SDKs connect the same way (see [test/smoke.mjs](test/smoke.mjs)).

### AIs without MCP
Use the [CLI](../cli/README.md) or the REST API (documented in the [main README](../../README.md)) with `Authorization: Bearer <token>`.

## Tests

```bash
npm run mcp:test
```
Connects as a real MCP client over stdio **and** HTTP, exercises every tool (creating and removing test data) and checks both languages. Point it at another HTTP port with `PMBR_MCP_PORT=4102`.

To inspect it visually: `npx @modelcontextprotocol/inspector node packages/mcp/src/index.mjs`.
