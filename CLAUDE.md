# PMBr — notas para o Claude

- Monorepo npm workspaces: `apps/api` (Fastify + Prisma 6), `apps/web` (React + Vite + Tailwind 4), `packages/cli` (`pmbr`).
- Postgres roda no container `pmbr-db` (porta 5433, user/senha/db `pmbr`). Não use o Postgres 18 nativo do Windows (5432) nem as portas do Plane (8080/443).
- Dev: `npm run dev` (ou a config `pmbr-dev` de `.claude/launch.json`). API em 4000, web em 5173 (proxy `/api`).
- Mudou `schema.prisma` → `npm run db:migrate -- --name <nome>`, depois `npm run typecheck`.
- npm 11+ bloqueia install scripts: os permitidos estão em `allowScripts` no `package.json` raiz. Ao atualizar o Prisma/esbuild, aprove a nova versão com `npm install-scripts approve <pkg>`.
- Tailwind 4: classes customizadas (`.input`, `.btn`…) ficam em `@layer components`, senão vencem os utilitários.
- O Claude acessa o PMBr como o usuário `claude@pmbr.local`, com token em `~/.pmbr.json`. Use `npm run pmbr -- <cmd>` para ler e atualizar issues. O backlog do próprio projeto é o projeto `PMB`.
