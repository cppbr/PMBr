// Cria um usuário para uma IA, gera um token e salva no perfil da CLI/MCP (~/.pmbr.json).
// Uso: npm run ai:add -- <slug> "<Nome>"      ex.: npm run ai:add -- gemini "Gemini"
// Depois, configure o cliente MCP com:  node packages/mcp/src/index.mjs --profile <slug>
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const [slug, name] = process.argv.slice(2);
if (!slug) {
  console.error('uso: npm run ai:add -- <slug> "<Nome>"   ex.: npm run ai:add -- gemini "Gemini"');
  process.exit(1);
}
const root = fileURLToPath(new URL("..", import.meta.url));
const out = execFileSync(
  process.execPath,
  ["--env-file=.env", "--import", "tsx", "prisma/create-agent.ts", slug, name ?? slug],
  { cwd: `${root}apps/api`, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
);
const token = out.trim().split(/\r?\n/).pop();
if (!token?.startsWith("pmbr_")) {
  console.error("não consegui obter o token");
  process.exit(1);
}
execFileSync(process.execPath, ["packages/cli/bin/pmbr.mjs", "login", "--token", token, "--profile", slug], {
  cwd: root,
  stdio: "inherit",
});
console.log(`\nMCP: node ${root.replace(/\\/g, "/")}packages/mcp/src/index.mjs --profile ${slug}`);
