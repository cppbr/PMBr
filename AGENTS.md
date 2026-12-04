# PMBr — guide for AI agents

This file tells AI coding agents (Codex, Gemini CLI, Copilot, Cursor, Claude and others) how to **install**, **configure** and **use** PMBr. Codex and most agents read `AGENTS.md` automatically; Gemini CLI reads [`GEMINI.md`](GEMINI.md), which imports this file. Claude Code reads [`CLAUDE.md`](CLAUDE.md) (same rules, plus codebase notes).

PMBr is a Linear-style project manager shared by people and AIs. Work is tracked as **issues** (`PMB-12`) inside **projects** (`PMB`), optionally grouped in **cycles** (sprints). Every AI has its own user, so the history shows who did what.

---

## 1. Install

Requirements: **Node.js 22+**, **npm 11+**, **Docker** (for PostgreSQL).

```bash
git clone <repo-url> PMBr && cd PMBr
cp .env.example .env && cp .env.example apps/api/.env   # Windows: Copy-Item (same files)
npm install
npm run setup                 # starts Postgres (container pmbr-db, port 5433), migrates and seeds
npm run dev                   # API :4000, web :5173, MCP over HTTP :4100
```

- Web UI: http://localhost:5173 — log in with the seed admin from `.env` (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`) and change the password.
- npm 11 blocks install scripts. The allowed ones are listed in `allowScripts` in the root `package.json`; after upgrading Prisma or esbuild run `npm install-scripts approve <pkg>`.
- Postgres runs on port 5433 so it doesn't clash with a native Postgres on 5432.

## 2. Configure

### 2.1 Give the AI its own user and token

```bash
npm run ai:add -- gemini "Gemini"     # slug + display name
```

This creates `gemini@pmbr.local`, generates an API token and saves it in `~/.pmbr.json` under `profiles.gemini`. **Tokens never go into the repository.** Use the slug with `--profile <slug>` in the CLI and the MCP server. Existing profiles on the reference machine: `gemini`, `gpt`; the root token belongs to Claude.

Configuration precedence: env vars `PMBR_TOKEN` / `PMBR_URL` / `PMBR_WEB_URL` / `PMBR_PROFILE` > profile > root of `~/.pmbr.json`.

Language: the CLI and MCP speak **English** by default. For Portuguese use `--lang pt-BR`, `PMBR_LANG=pt-BR` or `"lang": "pt-BR"` in the profile (`npm run pmbr -- --profile gemini lang pt-BR`). API error messages follow the same choice (`Accept-Language`).

### 2.2 Connect through MCP (recommended)

The MCP server lives in `packages/mcp` (plain JS, no build) and talks to the REST API, so `npm run dev` must be running. Pass the profile as an **argument** (`--profile`): stdio MCP clients do not forward arbitrary environment variables.

| Client | Config | Notes |
|---|---|---|
| Claude Code | [`.mcp.json`](.mcp.json) | already configured (root token) |
| Gemini CLI | [`.gemini/settings.json`](.gemini/settings.json) | already configured, profile `gemini`; check with `/mcp` |
| VS Code / Copilot | [`.vscode/mcp.json`](.vscode/mcp.json) | profile `copilot` — create it first with `npm run ai:add -- copilot "Copilot"` |
| Codex CLI | `~/.codex/config.toml` | see below |
| Cursor, Windsurf, others | their MCP JSON | `node <path>/packages/mcp/src/index.mjs --profile <slug>` |

Codex:

```toml
[mcp_servers.pmbr]
command = "node"
args = ["/absolute/path/to/PMBr/packages/mcp/src/index.mjs", "--profile", "gpt"]
```

Remote clients and APIs use Streamable HTTP at `http://127.0.0.1:4100/mcp` with `Authorization: Bearer <token>`. Details (ChatGPT connectors, tunnels, API examples) are in [`packages/mcp/README.md`](packages/mcp/README.md).

### 2.3 Without MCP: CLI or REST

```bash
npm run pmbr -- --profile gemini whoami
npm run pmbr -- --help
```

Any HTTP client can call the REST API at `http://127.0.0.1:4000/api` with `Authorization: Bearer <token>`.

## 3. Use

### 3.1 Tools

| MCP tool | Purpose |
|---|---|
| `whoami`, `list_users` | who you are / who can be assigned |
| `list_projects`, `get_project`, `create_project` | projects with their statuses and labels |
| `list_issues` | combinable filters: `project`, `status`, `assignee` (`me`/`none`/e-mail), `label`, `priority`, `query`, `due` (`overdue`/`week`/`none`/`any`), `cycle`, `open`, `sort`, `view` |
| `get_issue` | full issue with comments and history |
| `create_issue`, `update_issue` | accept names: `status: "In Progress"`, `priority: "high"`, `assignee: "me"`, `labels: [...]`, `cycle: "current"` |
| `add_comment` | Markdown comment |
| `list_cycles`, `create_cycle`, `rollover_cycle` | sprints; rollover moves unfinished issues to the next cycle |
| `list_views`, `create_view` | saved filters |
| `delete_issue` | permanent — ask the human first; prefer status `Canceled` |
| `search`, `fetch` | ChatGPT connector format |

CLI equivalents: `pmbr issues -p PMB --open`, `pmbr issue show PMB-12`, `pmbr issue update PMB-12 --status "In Progress" --assignee me`, `pmbr comment PMB-12 "text"`, `pmbr cycles -p PMB`. Add `--json` for machine-readable output.

### 3.2 Working rules

1. **Find work**: list open issues of the project (`list_issues project=PMB open=true`, or `cycle=current`). Read the whole issue with `get_issue`, including comments — humans often add requirements there.
2. **Start**: move the issue to **In Progress** and assign it to yourself (`assignee: "me"`) before writing code.
3. **Finish**: move it to **Done** and add a comment summarizing what shipped, how it was tested and anything left open. Bugs or ideas found along the way become **new issues**, not silent scope creep.
4. Always cite issues by identifier (`PMB-12`) and include the `url` returned by the tools.
5. Descriptions and comments are **Markdown (GFM)**. To import a `.md` file, read it and send its text (`description`, or `pmbr issue create -p KEY --from-file note.md`); PMBr stores text only. Attachments added in the web UI are uploaded files referenced as `![alt](/api/attachments/<id>)` (images) or `[📎 name](/api/attachments/<id>)` (PDF and other documents): keep those links when you rewrite a description, because removing the last reference deletes the file.
6. Statuses: `Backlog`, `Todo`, `In Progress`, `In Review`, `Done`, `Canceled` (check `get_project` for the real list). Priorities: `none`, `urgent`, `high`, `medium`, `low`.
7. Never delete issues or projects you did not create in the same task without asking. Use temporary projects for destructive tests and delete them afterwards.

### 3.3 Working on the PMBr codebase itself

The project's own backlog is the **PMB** project.

- Monorepo (npm workspaces): `apps/api` (Fastify + Prisma 6 + PostgreSQL), `apps/web` (React 19 + Vite + Tailwind 4), `packages/cli` (`pmbr`), `packages/mcp`.
- Changed `apps/api/prisma/schema.prisma` → `npm run db:migrate -- --name <name>`, then `npm run typecheck`. On Windows, stop the dev server first (Prisma's engine DLL gets locked).
- Before committing: `npm run typecheck`; if you touched the API or MCP, `npm run mcp:test` (extend it for new tools). For UI changes, check the page at phone (375px) and desktop (1280px) widths.
- Issue filters have one canonical format (`apps/api/src/filters.ts` ↔ `apps/web/src/filters.ts`) shared by the URL, saved views, CLI and MCP — change both sides together.
- UI text is English in code and translated through `t("…")` (`apps/web/src/i18n/`, Portuguese in `pt-BR.ts`); check with `npm run i18n:check -w @pmbr/web`. API errors: `throw fail(status, "code")` with messages in `apps/api/src/i18n.ts`.
- Keyboard shortcuts go through `useHotkeys` (`apps/web/src/hotkeys.ts`) and must be listed in `palette/ShortcutsHelp.tsx`.
- "Day" dates (due dates, cycles) are stored as UTC midnight; "today" comes from `today()` in `apps/api/src/dates.ts`.
- **Commits**: one issue per commit, message `feat: <summary> (PMB-12)` (or `fix:`/`docs:`) with a short bullet body, following the language of `git log`. Do not push unless asked.

Keep this file aligned with `CLAUDE.md` when conventions change.
