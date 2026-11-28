// Gera um token de API para um usuário direto no banco.
// Uso: npm run token -w @pmbr/api -- <email> "<nome do token>"
import { issueToken } from "../src/auth.js";
import { prisma } from "../src/db.js";

const [email, name = "CLI"] = process.argv.slice(2);
if (!email) {
  console.error('uso: npm run token -w @pmbr/api -- <email> "<nome>"');
  process.exit(1);
}
const user = await prisma.user.findUnique({ where: { email: email.toLowerCase() } });
if (!user) {
  console.error(`usuário ${email} não encontrado`);
  process.exit(1);
}
const { raw } = await issueToken(user.id, "api", name);
console.log(raw);
await prisma.$disconnect();
