# PMBr — notas para o Claude

- Monorepo npm workspaces: `apps/api` (Fastify + Prisma 6), `apps/web` (React + Vite + Tailwind 4), `packages/cli` (`pmbr`).
- Postgres roda no container `pmbr-db` (porta 5433, user/senha/db `pmbr`). Não use o Postgres 18 nativo do Windows (5432) nem as portas do Plane (8080/443).
- Dev: `npm run dev` (ou a config `pmbr-dev` de `.claude/launch.json`). API em 4000, web em 5173 (proxy `/api`).
- Mudou `schema.prisma` → `npm run db:migrate -- --name <nome>`, depois `npm run typecheck`.
- npm 11+ bloqueia install scripts: os permitidos estão em `allowScripts` no `package.json` raiz. Ao atualizar o Prisma/esbuild, aprove a nova versão com `npm install-scripts approve <pkg>`.
- Filtros de issues têm um formato canônico (`apps/api/src/filters.ts` ↔ `apps/web/src/filters.ts`) usado na URL, nas visões salvas, na CLI e no MCP. Mudou um campo → atualize os dois lados + `filterQuery` da CLI e do MCP.
- Web: o React Router 7 renderiza navegações em transição. Atualizações de estado guardado na URL devem partir de `window.location` (ver `setFilters` em `IssueExplorer`), senão cliques rápidos se sobrescrevem.
- Atalhos de teclado: sempre via `useHotkeys` (`apps/web/src/hotkeys.ts`), nunca `addEventListener("keydown")` solto. É um listener único com sequências ("g i"); o componente montado por último vence, e campos de texto são ignorados via `isTyping()`. Atalho novo → adicione também em `palette/ShortcutsHelp.tsx`.
- Tempo real (`apps/api/src/events.ts`): um hook `onSend` publica um evento SSE para toda resposta 2xx de POST/PATCH/DELETE em `/api/(issues|projects|views|cycles)`. Rota de escrita nova nesses prefixos já publica sozinha; prefixo novo → adicione na regex e em `keysFor` (`apps/web/src/realtime.ts`), que diz quais consultas invalidar. Não use `EventSource` (não envia `Authorization`); o cliente lê o stream via `fetch`.
- Datas "de dia" (prazo, ciclos) ficam como meia-noite UTC. "Hoje" vem de `today()` (`apps/api/src/dates.ts`), que usa o dia LOCAL do servidor. Nunca use `setUTCHours(0)`: à noite no Brasil isso já é amanhã. Na web, formate essas datas com `timeZone: "UTC"`.
- Ciclos: status (upcoming/current/completed) é derivado, não armazenado. Lógica em `apps/api/src/cycles.ts`; não podem se sobrepor (`assertNoOverlap`).
- Sessão web: só um 401 desloga. Erro de rede/5xx em `/api/auth/me` (API reiniciando) faz retry, senão um deploy derrubaria todo mundo.
- Paleta (Ctrl+K, `apps/web/src/palette/`): páginas expõem ações com `useRegisterCommands`, e a issue em foco (página da issue ou item selecionado na lista) com `useContextIssue`, o que habilita S/P/A/I. Criar issue/projeto passa por `usePalette().openNewIssue/openNewProject`.
- Tailwind 4: classes customizadas (`.input`, `.btn`…) ficam em `@layer components`, senão vencem os utilitários.
- O Claude acessa o PMBr como o usuário `claude@pmbr.local`, com token em `~/.pmbr.json`. Prefira as ferramentas MCP `pmbr` (configuradas em `.mcp.json`); se não estiverem carregadas, use `npm run pmbr -- <cmd>`. O backlog do próprio projeto é o projeto `PMB`.
- MCP (`packages/mcp`, JS puro, sem build): `server.mjs` define as ferramentas, `index.mjs` cuida dos transportes (stdio / `--http`). Outras IAs têm usuário próprio via `--profile <slug>` (perfis em `~/.pmbr.json`, criados com `npm run ai:add`). Mudou ferramenta → `npm run mcp:test`.
- O transporte stdio do SDK não repassa variáveis de ambiente arbitrárias ao processo filho. Passe a configuração por args (`--profile`), não por env.
- Guia para outras IAs (Codex, Gemini, Copilot…): `AGENTS.md` (em inglês; `GEMINI.md` importa ele). Mudou uma convenção aqui → atualize lá também.
