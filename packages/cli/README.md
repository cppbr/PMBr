# PMBr CLI

`pmbr` is a dependency-free command-line client for PMBr. It is handy for scripts and for AI agents that cannot use [MCP](../mcp/README.md). Back to the [main README](../../README.md).

From the repo root run it with `npm run pmbr -- <command>` (or `node packages/cli/bin/pmbr.mjs <command>`).

## Setup

```bash
npm run pmbr -- login --token <token> [--url http://127.0.0.1:4000]   # saves to ~/.pmbr.json
npm run pmbr -- whoami
```

Create a token in the web app (**Settings → API tokens**) or with `npm run ai:add -- <slug> "<Name>"`, which also creates a dedicated user for an AI and saves it as a **profile**. Use a profile with `--profile <slug>` on any command.

Configuration precedence: `PMBR_TOKEN` / `PMBR_URL` / `PMBR_PROFILE` / `PMBR_LANG` env vars > profile > root of `~/.pmbr.json`.

### Language

Output is in English by default. For Portuguese use `--lang pt-BR`, `PMBR_LANG=pt-BR`, or save it with `pmbr lang pt-BR` (per profile when combined with `--profile`). API errors follow the same language.

## Commands

```bash
# projects
pmbr projects
pmbr project show <KEY>
pmbr project create <KEY> "<name>" [--color #RRGGBB] [--description text]

# issues — comma lists are OR, different fields are AND
pmbr issues [--project KEY] [--status Todo,"In Progress"] [--assignee me,none,email] [--label a,b]
            [--priority urgent,high] [--due overdue|week|none|any] [--cycle current|upcoming|none|N]
            [--q text] [--open] [--sort priority|updated|created|due|title] [--view "view name"]
pmbr issue show <PMB-1>
pmbr issue create --project KEY --title "..." [--description md] [--status] [--priority] [--assignee me|email]
                  [--labels a,b] [--due YYYY-MM-DD] [--cycle current|N]
pmbr issue update <PMB-1> [same fields]           # --assignee none / --due none / --cycle none clear them
pmbr issue delete <PMB-1>
pmbr comment <PMB-1> "text"

# Markdown files: only the text is sent; the file itself is never uploaded
pmbr issue create --project KEY --from-file note.md   # the first "# Title" becomes the title
pmbr issue update PMB-1 --from-file note.md           # replaces the description
pmbr comment PMB-1 --from-file note.md

# views and cycles
pmbr views [--project KEY]
pmbr view create "<name>" [--project KEY] [same filters as issues]
pmbr cycles --project KEY
pmbr cycle create --project KEY [--name "..."] [--start YYYY-MM-DD] [--end YYYY-MM-DD] [--weeks 2]
pmbr cycle rollover --project KEY <N|current>

# anything else
pmbr api <GET|POST|PATCH|DELETE> <path> [json]
```

Add `--json` to any command for machine-readable output. Priority: `none`, `urgent`, `high`, `medium`, `low` (or `0`–`4`).
