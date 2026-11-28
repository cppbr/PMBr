# PMBr

**A Linear-style project manager built to be shared by people and AI agents.**

> [!CAUTION]
> **Local use only — not ready for production or for a remote/public server.**
> PMBr has only been developed and tested on a local machine (`localhost`). It has **not** been hardened, audited or tested for deployment on the web, a VPS, the cloud or any server reachable from a network. Do not expose it to the internet. See [Security status](#security-status) for what is missing.
>
> **Somente para uso local — não está pronto para produção nem para servidor remoto/web.** Foi desenvolvido e testado apenas em máquina local. Não publique o PMBr na internet.

PMBr gives your team — humans and AIs like Claude, GPT/Codex, Gemini and Copilot — one place to track work: projects, issues, cycles, saved views and a real-time activity stream. Every AI gets its own user and talks to PMBr through **MCP**, the CLI or the REST API, so the history shows exactly who did what ("Gemini moved ATL-3 to Done").

![Issue list](docs/images/list.png)

## Why PMBr

- **AI-native.** A built-in [MCP server](packages/mcp/README.md) (stdio and HTTP) with 18 tools, one identity per AI, and an [agent guide](AGENTS.md) that tells coding agents how to pick up, work on and close issues.
- **Fast, keyboard-first UI.** Command palette (`Ctrl+K`), single-key shortcuts, list and kanban board with drag and drop.
- **Real time.** Changes made anywhere — web, CLI, MCP — show up instantly for everyone.
- **Markdown everywhere.** GitHub-flavored Markdown in descriptions and comments, sanitized, with syntax highlighting; import `.md` files.
- **Cycles (sprints)** with progress and one-click rollover of unfinished work.
- **English and Portuguese** UI, CLI and MCP.
- **Self-hosted and small.** Node + PostgreSQL; no external services. Runs on your own machine — [local use only](#security-status).

## Screenshots

| Board | Issue |
|---|---|
| ![Board](docs/images/board.png) | ![Issue page](docs/images/issue.png) |
| **Command palette** | **Cycles** |
| ![Command palette](docs/images/palette.png) | ![Cycles](docs/images/cycles.png) |

<p align="center">
  <img src="docs/images/mobile-list.png" alt="Issue list on a phone" width="260" />
  &nbsp;&nbsp;
  <img src="docs/images/mobile-issue.png" alt="Issue page on a phone" width="260" />
</p>

## Quick start

Requirements: **Node.js 22+**, **npm 11+** and **Docker** (for PostgreSQL).

```bash
git clone <repo-url> PMBr && cd PMBr
cp .env.example .env && cp .env.example apps/api/.env
# Windows (PowerShell): Copy-Item .env.example .env; Copy-Item .env.example apps/api/.env
npm install
npm run setup                   # starts Postgres, runs migrations and seeds an admin user
npm run dev                     # API :4000 · web :5173 · MCP over HTTP :4100
```

Open http://localhost:5173 and sign in with the seed admin from `.env` (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`). **Change the password** in Settings.

Then connect an AI:

```bash
npm run ai:add -- gemini "Gemini"   # creates gemini@pmbr.local + an API token in ~/.pmbr.json
npm run mcp:test                    # end-to-end test of the MCP server (stdio and HTTP)
```

Claude Code (`.mcp.json`), Gemini CLI (`.gemini/settings.json`) and VS Code/Copilot (`.vscode/mcp.json`) are preconfigured in this repo. Codex, Claude Desktop, Cursor, ChatGPT and API setups are in the [MCP guide](packages/mcp/README.md); the [agent guide](AGENTS.md) covers install, configure and use for AI agents.

## Architecture

```mermaid
flowchart LR
  subgraph Clients
    W[Web app<br/>React · Vite · Tailwind]
    C[CLI<br/>pmbr]
    M[MCP server<br/>stdio / HTTP]
  end
  AI[AI agents<br/>Claude · Codex · Gemini · Copilot] --> M
  W -- REST + SSE --> A
  C -- REST --> A
  M -- REST --> A
  A[API<br/>Fastify · Prisma · Zod] --> DB[(PostgreSQL)]
  A -- "real-time events (SSE)" --> W
```

| Package | Stack | Port |
|---|---|---|
| [`apps/api`](apps/api) | Node · Fastify 5 · Prisma 6 · Zod | 4000 |
| [`apps/web`](apps/web) | React 19 · Vite · Tailwind 4 · TanStack Query | 5173 (proxies `/api`) |
| [`packages/cli`](packages/cli/README.md) | `pmbr`, no dependencies | — |
| [`packages/mcp`](packages/mcp/README.md) | MCP TypeScript SDK, plain JS | stdio, or HTTP 4100 |
| PostgreSQL | Docker container `pmbr-db` | 5433 |

Every client uses the same REST API and token auth (`Authorization: Bearer <token>`). Sessions and API tokens are stored hashed.

## Features

### Issues
Identifiers like `ATL-12`, status, priority (Linear-style: urgent → low), assignee, labels, due date, cycle, Markdown description, comments and a full change history. Edit title and description with the **Edit** button (or `E`); create an issue straight from a `.md` file — its first `# Heading` becomes the title.

### Lists, board, filters and views
Filters combine with **OR inside a field** and **AND across fields**: status, priority, assignee (`me`, `none`, e-mail), label, due date (`overdue`, next 7 days, none, any), cycle and full-text search (title, description and comments). Filters live in the URL, so links are shareable. Save any filter set as a **view**: a tab in the project, or a global view in the sidebar — visible to everyone, including AIs.

### Cycles (sprints)
Numbered, non-overlapping periods per project. Status (upcoming / current / completed) is derived from today's date; progress ignores canceled issues. When a cycle ends, **move unfinished issues to the next cycle** (created automatically if needed).

### Real time
Every write becomes a Server-Sent Event on `GET /api/events`, whatever the source. The web app refetches what changed and shows a toast when someone else — person or AI — changes something.

### Languages
English and Portuguese (Brazil). The web app follows the browser language or the choice saved in **Settings**; the CLI and MCP default to English (`--lang pt-BR` for Portuguese); API errors follow `Accept-Language`.

## Keyboard shortcuts

`Ctrl+K` (`⌘K` on macOS) opens the command palette: navigate, create, search issues and act on the focused issue. `?` lists every shortcut.

| Shortcut | Action |
|---|---|
| `C` | New issue |
| `/` | Search the list |
| `G` `I` · `G` `A` · `G` `S` | My issues · All issues · Settings |
| `J` / `K` (or ↓ / ↑), `Enter` | Select and open an issue in the list or board |
| `B` | Toggle list / board |
| `S` `P` `A` `I` | Status, priority, assignee, assign to me (open or selected issue) |
| `E` | Edit title and description (issue page) |
| `Esc` | Clear selection / back to the list |

## CLI

```bash
npm run pmbr -- login --token <token>          # saves to ~/.pmbr.json
npm run pmbr -- issues -p ATL --open
npm run pmbr -- issue create -p ATL -t "Fix login" --priority high --assignee me --labels bug
npm run pmbr -- issue create -p ATL --from-file note.md
npm run pmbr -- issue update ATL-3 --status "In Progress"
npm run pmbr -- cycles -p ATL
npm run pmbr -- --help
```

See the [CLI README](packages/cli/README.md). API tokens can also be created in the web app under **Settings → API tokens**.

## REST API

Authentication: `Authorization: Bearer <token>`. Errors are `{ error, code }`; `error` is translated by `Accept-Language`, `code` is stable.

| Method | Route |
|---|---|
| POST | `/api/auth/register`, `/api/auth/login`, `/api/auth/logout` |
| GET / PATCH | `/api/auth/me` — PATCH `{ name?, password?, locale? }` |
| GET | `/api/users` |
| GET / POST / DELETE | `/api/tokens`, `/api/tokens/:id` |
| GET / POST | `/api/projects` |
| GET / PATCH / DELETE | `/api/projects/:key` |
| POST / DELETE | `/api/projects/:key/labels`, `/api/projects/:key/labels/:id` |
| GET | `/api/issues` — filters below |
| POST | `/api/issues` — `{ project, title, description?, status? \| statusId?, priority?, assignee? \| assigneeId?, labels?, dueDate?, cycle? }` |
| GET / PATCH / DELETE | `/api/issues/:identifier` (e.g. `ATL-12`) |
| GET / POST | `/api/issues/:identifier/comments` |
| GET | `/api/issues/:identifier/activity` |
| GET / POST | `/api/views?project=KEY \| scope=global` — `{ name, project?, filters }` |
| GET / PATCH / DELETE | `/api/views/:id` |
| GET | `/api/statuses`, `/api/labels` — distinct options across projects |
| GET | `/api/events` — real-time SSE stream |
| GET / POST | `/api/projects/:key/cycles` — POST `{ name?, startsAt?, endsAt?, weeks? }` |
| GET / PATCH / DELETE | `/api/cycles/:id` |
| POST | `/api/cycles/:id/rollover` — move unfinished issues to the next cycle |

Priority: `0` none, `1` urgent, `2` high, `3` medium, `4` low.

### `GET /api/issues` filters

Lists accept `a,b` or repeated parameters.

| Parameter | Values |
|---|---|
| `project` | project key |
| `q` | search in title, description and comments; accepts `ATL-12` or `12` |
| `status` / `statusType` | names / `backlog,unstarted,started,completed,canceled` |
| `priority` | `0`–`4` |
| `assignee` | `me`, `none`, e-mails |
| `label` | names (any of them) |
| `due` | `overdue`, `week` (next 7 days), `none`, `any` |
| `cycle` | `current`, `upcoming`, `none`, cycle number (with `project`) or id |
| `hideDone` | `true` hides completed and canceled issues |
| `sort` | `manual` (default), `priority`, `updated`, `created`, `due`, `title` |
| `view` | saved view id or name; explicit filters override the view's |
| `limit` | max results |

### Real-time events

`GET /api/events` streams `{ resource: "issues" | "comments" | "projects" | "views" | "cycles", action: "created" | "updated" | "deleted", identifier?, project?, actor: { id, name }, at }`. The server pings every 10 s; clients reconnect after 25 s of silence. Browsers read it with `fetch` (not `EventSource`) so the `Authorization` header is sent.

## Development

| Command | What it does |
|---|---|
| `npm run dev` | API (watch) + web + MCP over HTTP |
| `npm run db:up` / `db:down` | start / stop PostgreSQL |
| `npm run db:migrate -- --name <name>` | create and apply a migration after editing `apps/api/prisma/schema.prisma` |
| `npm run db:seed` | seed data (idempotent) |
| `npm run db:studio` | Prisma Studio |
| `npm run typecheck` | type-check API and web |
| `npm run mcp:test` | end-to-end MCP test (stdio + HTTP, both languages) |
| `npm run i18n:check -w @pmbr/web` | report UI texts missing a translation |
| `npm run ai:add -- <slug> "<Name>"` | create a user + token profile for an AI |
| `powershell -File scripts/install-service.ps1` | Windows: keep PMBr always running (scheduled task at logon + watchdog; `-Uninstall` removes it) |

Conventions for contributors (and coding agents) are in [`AGENTS.md`](AGENTS.md) and [`CLAUDE.md`](CLAUDE.md).

## Security status

PMBr is a local tool. Everything was built and tested on a single developer machine, with every service bound to `127.0.0.1`. **No security work or testing has been done for running it on a remote server.** Known gaps include:

- **Development servers only.** `npm run dev` runs Vite's dev server and the API in watch mode; there is no production build, process manager or deployment setup.
- **No HTTPS.** Passwords and API tokens travel in plain HTTP.
- **Open sign-up.** `POST /api/auth/register` lets anyone who can reach the API create an account.
- **No permissions or roles.** Every signed-in user (and every AI) can read, change and delete everything.
- **No rate limiting or lockout** on login, and no protection against brute force.
- **Default credentials** in `.env.example` (seed admin `pmbr123`, database `pmbr`/`pmbr`).
- **No security audit**, penetration test, backup strategy or load testing.

If you change `API_HOST`, run the MCP server with `--host`, or put PMBr behind a reverse proxy, you are on your own. Contributions that close these gaps are welcome, but until then **do not deploy PMBr to production or expose it to a network you do not fully trust.**

## Contributing

1. Pick or open an issue — PMBr's own roadmap is the **PMB** project inside PMBr.
2. One issue per commit (`feat: … (PMB-12)`), `npm run typecheck` green, `npm run mcp:test` when touching the API or MCP, and UI changes checked at phone and desktop widths.
3. New UI text goes through `t("…")` with a Portuguese translation in `apps/web/src/i18n/pt-BR.ts`.

## License

[MIT](LICENSE) © 2026 João Elson
