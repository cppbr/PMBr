// Cria (se preciso) um usuário para uma IA e gera um token de API para ela.
// Uso: npm run agent -w @pmbr/api -- <slug> "<Nome>"     ex.: -- gemini "Gemini"
// O usuário fica como <slug>@pmbr.local, sem senha utilizável (só acessa por token).
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { issueToken } from "../src/auth.js";
import { prisma } from "../src/db.js";

const [slug, name] = process.argv.slice(2);
if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
  console.error('uso: npm run agent -w @pmbr/api -- <slug> "<Nome>"   (slug: a-z, 0-9, -)');
  process.exit(1);
}
const email = `${slug}@pmbr.local`;
const user = await prisma.user.upsert({
  where: { email },
  update: {},
  create: { email, name: name ?? slug, passwordHash: await bcrypt.hash(randomUUID(), 10) },
});
const { raw } = await issueToken(user.id, "api", "MCP");
console.error(`Token criado para ${user.name} <${email}>. Guarde-o; ele não será mostrado de novo:`);
console.log(raw);
await prisma.$disconnect();
