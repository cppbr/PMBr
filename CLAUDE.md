# PMBr — notas para o Claude

- Monorepo npm workspaces: `apps/api` (Fastify + Prisma 6), `apps/web` (React + Vite + Tailwind 4), `packages/cli` (`pmbr`).
- Postgres roda no container `pmbr-db` (porta 5433, user/senha/db `pmbr`). Não use o Postgres 18 nativo do Windows (5432) nem as portas do Plane (8080/443).
- Dev: `npm run dev` (ou a config `pmbr-dev` de `.claude/launch.json`). API em 4000, web em 5173 (proxy `/api`).
- Mudou `schema.prisma` → `npm run db:migrate -- --name <nome>`, depois `npm run typecheck`.
- npm 11+ bloqueia install scripts: os permitidos estão em `allowScripts` no `package.json` raiz. Ao atualizar o Prisma/esbuild, aprove a nova versão com `npm install-scripts approve <pkg>`.
- Tailwind 4: classes customizadas (`.input`, `.btn`…) ficam em `@layer components`, senão vencem os utilitários.
- O Claude acessa o PMBr como o usuário `claude@pmbr.local`, com token em `~/.pmbr.json`. Prefira as ferramentas MCP `pmbr` (configuradas em `.mcp.json`); se não estiverem carregadas, use `npm run pmbr -- <cmd>`. O backlog do próprio projeto é o projeto `PMB`.
- MCP (`packages/mcp`, JS puro, sem build): `server.mjs` define as ferramentas, `index.mjs` cuida dos transportes (stdio / `--http`). Outras IAs têm usuário próprio via `--profile <slug>` (perfis em `~/.pmbr.json`, criados com `npm run ai:add`). Mudou ferramenta → `npm run mcp:test`.
- O transporte stdio do SDK não repassa variáveis de ambiente arbitrárias ao processo filho. Passe a configuração por args (`--profile`), não por env.
