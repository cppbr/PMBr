# PMBr

Gerenciador de projetos web inspirado no Linear: vários projetos, issues com identificador (`PMB-12`), status, prioridade, responsável, labels, prazo, comentários e histórico. Tem visão em lista e em quadro kanban com arrastar e soltar.

## Stack

| Camada | Tecnologia |
|---|---|
| Banco | PostgreSQL 18 (container Docker `pmbr-db`, porta **5433**) |
| API | Node 24 · Fastify 5 · Prisma 6 · Zod — `apps/api` (porta **4000**) |
| Web | React 19 · Vite · Tailwind 4 · TanStack Query — `apps/web` (porta **5173**) |
| CLI | `pmbr`, sem dependências — `packages/cli` |
| MCP | servidor para IAs (Claude, GPT/Codex, Gemini, Copilot…) — `packages/mcp` (stdio, ou HTTP na porta **4100**) |

## Primeira execução

```powershell
npm install
Copy-Item .env.example .env; Copy-Item .env.example apps/api/.env
npm run setup      # sobe o Postgres, roda as migrations e o seed
npm run dev        # API + Web
```

Abra http://localhost:5173 e entre com o admin do seed (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` no `.env`). **Troque a senha** em Configurações.

## Scripts

| Comando | O que faz |
|---|---|
| `npm run dev` | API (watch) + Web |
| `npm run db:up` / `db:down` | sobe / derruba o Postgres |
| `npm run db:migrate` | cria/aplica migration após mudar `apps/api/prisma/schema.prisma` |
| `npm run db:seed` | dados iniciais (idempotente) |
| `npm run db:studio` | Prisma Studio (navegador de dados) |
| `npm run typecheck` | checagem de tipos de API e Web |
| `npm run token -w @pmbr/api -- <email> "<nome>"` | gera um token de API direto no banco |

## CLI

```powershell
npm run pmbr -- login --token <token>        # salva em ~/.pmbr.json
npm run pmbr -- projects
npm run pmbr -- issues -p PMB --open
npm run pmbr -- issue create -p PMB -t "Título" --priority high --assignee me --labels bug
npm run pmbr -- issue update PMB-3 --status "In Progress"
npm run pmbr -- comment PMB-3 "texto"
npm run pmbr -- --help
```

Tokens também podem ser gerados na interface, em **Configurações → Tokens de API**.

## IAs via MCP

```powershell
npm run ai:add -- gemini "Gemini"     # cria usuário + token + perfil para uma IA
npm run mcp:test                      # testa o servidor MCP (stdio e HTTP)
```

Claude Code (`.mcp.json`), Gemini CLI (`.gemini/settings.json`) e VS Code/Copilot (`.vscode/mcp.json`) já vêm configurados no projeto. Instruções para ChatGPT, Codex, Claude Desktop, Cursor e APIs estão em [packages/mcp/README.md](packages/mcp/README.md).

## API REST

Autenticação: `Authorization: Bearer <token>`.

| Método | Rota |
|---|---|
| POST | `/api/auth/register`, `/api/auth/login`, `/api/auth/logout` |
| GET/PATCH | `/api/auth/me` |
| GET | `/api/users` |
| GET/POST/DELETE | `/api/tokens`, `/api/tokens/:id` |
| GET/POST | `/api/projects` |
| GET/PATCH/DELETE | `/api/projects/:key` |
| POST/DELETE | `/api/projects/:key/labels`, `/api/projects/:key/labels/:id` |
| GET | `/api/issues` — filtros abaixo |
| POST | `/api/issues` — `{ project, title, description?, status?\|statusId?, priority?, assignee?\|assigneeId?, labels?: string[], dueDate? }` |
| GET/PATCH/DELETE | `/api/issues/:identifier` (ex.: `PMB-12`) |
| GET/POST | `/api/issues/:identifier/comments` |
| GET | `/api/issues/:identifier/activity` |
| GET/POST | `/api/views?project=KEY\|scope=global` — `{ name, project?: KEY\|null, filters }` |
| GET/PATCH/DELETE | `/api/views/:id` |
| GET | `/api/statuses`, `/api/labels` — opções distintas entre todos os projetos |
| GET | `/api/events` — stream SSE de mudanças (tempo real) |
| GET/POST | `/api/projects/:key/cycles` — POST `{ name?, startsAt?, endsAt?, weeks? }` |
| GET/PATCH/DELETE | `/api/cycles/:id` |
| POST | `/api/cycles/:id/rollover` — move as issues não concluídas para o próximo ciclo |

Prioridade segue o Linear: `0` sem prioridade, `1` urgente, `2` alta, `3` média, `4` baixa.

### Filtros de `GET /api/issues`

Listas aceitam `a,b` ou parâmetros repetidos. Valores dentro do mesmo campo se combinam com **OU**; campos diferentes se combinam com **E**.

| Parâmetro | Valores |
|---|---|
| `project` | chave |
| `q` | busca em título, descrição e comentários; aceita `PMB-12` ou só `12` |
| `status` / `statusType` | nomes / `backlog,unstarted,started,completed,canceled` |
| `priority` | `0`–`4` |
| `assignee` | `me`, `none`, e-mails |
| `label` | nomes (basta ter uma) |
| `due` | `overdue` (atrasadas e não concluídas), `week` (próximos 7 dias), `none`, `any` |
| `hideDone` | `true` oculta concluídas/canceladas |
| `sort` | `manual` (padrão), `priority` (sem prioridade por último), `updated`, `created`, `due`, `title` |
| `cycle` | `current`, `upcoming`, `none`, número do ciclo (com `project`) ou id |
| `view` | id ou nome de visão salva; filtros explícitos sobrescrevem os da visão |

Na web, os filtros ficam na URL, então o link compartilhado abre a mesma lista.

## Ciclos (sprints)

Cada projeto tem ciclos numerados, com início e fim (dias inclusivos), que **não podem se sobrepor**. O status (próximo, atual, concluído) é calculado pela data de hoje, no fuso do servidor (`TZ`). Na web:
- o chip de ciclo no cabeçalho do projeto mostra o ciclo atual e o progresso, e leva à página de ciclos;
- a página de ciclos tem progresso, "Ver issues" e **"Mover pendentes para o próximo"**, que cria o próximo ciclo se ele não existir;
- a página da issue tem o campo **Ciclo**;
- a paleta tem **"Mover para ciclo…"**.

Issues aceitam `cycle` ao criar e atualizar: id, número, `current`, `upcoming` ou `null`. O progresso não conta issues canceladas.

```powershell
npm run pmbr -- cycle create -p PMB --weeks 2
npm run pmbr -- issue update PMB-4 --cycle current
npm run pmbr -- cycles -p PMB
npm run pmbr -- cycle rollover -p PMB current
```

## Tempo real

Toda escrita na API vira um evento em `GET /api/events` (Server-Sent Events), não importa de onde venha: web, CLI ou IAs via MCP. A web se mantém atualizada sozinha e avisa quando outra pessoa ou IA muda algo ("GPT atualizou PMB-6"). O indicador no rodapé da barra lateral mostra o estado: **ao vivo**, conectando ou offline.

Formato do evento: `{ resource: "issues"|"comments"|"projects"|"views"|"cycles", action: "created"|"updated"|"deleted", identifier?, project?, actor: { id, name }, at }`.

O servidor envia um *ping* a cada 10s. Se o cliente ficar 25s sem receber nada, ele considera a conexão morta e reconecta, o que cobre proxies e hibernação.

## Teclado

`Ctrl+K` (⌘K no Mac) abre a **paleta de comandos**: navegar, criar, buscar issues e agir sobre a issue em foco. `?` mostra todos os atalhos.

| Atalho | Ação |
|---|---|
| `C` | nova issue |
| `/` | buscar na lista |
| `G` `I` / `G` `A` / `G` `S` | minhas issues / todas as issues / configurações |
| `J` `K` (ou ↑ ↓), `Enter` | selecionar e abrir issue na lista ou no quadro |
| `B` | alternar lista e quadro |
| `S` `P` `A` `I` | status, prioridade, responsável, atribuir a mim (na issue aberta ou selecionada) |
| `Esc` | limpar seleção / voltar da issue para a lista |

## Roadmap

O roadmap fica no próprio projeto `PMB`, dentro do PMBr (`npm run pmbr -- issues -p PMB --open`).
