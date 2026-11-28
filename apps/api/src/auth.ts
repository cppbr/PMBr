import { createHash, randomBytes } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { prisma } from "./db.js";
import { t } from "./i18n.js";

export type AuthUser = { id: string; email: string; name: string; locale: string | null };

declare module "fastify" {
  interface FastifyRequest {
    user: AuthUser;
  }
}

export const hashToken = (raw: string) => createHash("sha256").update(raw).digest("hex");

const SESSION_DAYS = 30;

/** Cria um token (sessão do navegador ou token de API). Retorna o valor bruto uma única vez. */
export async function issueToken(userId: string, kind: "session" | "api", name: string) {
  const raw = `pmbr_${kind === "api" ? "api" : "ses"}_${randomBytes(24).toString("base64url")}`;
  const token = await prisma.apiToken.create({
    data: {
      userId,
      kind,
      name,
      tokenHash: hashToken(raw),
      prefix: raw.slice(0, 14),
      expiresAt: kind === "session" ? new Date(Date.now() + SESSION_DAYS * 86_400_000) : null,
    },
  });
  return { raw, token };
}

export async function requireAuth(req: FastifyRequest, reply: FastifyReply) {
  const header = req.headers.authorization ?? "";
  const raw = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!raw) return reply.code(401).send({ error: t("not_authenticated"), code: "not_authenticated" });

  const token = await prisma.apiToken.findUnique({
    where: { tokenHash: hashToken(raw) },
    include: { user: { select: { id: true, email: true, name: true, locale: true } } },
  });
  if (!token || (token.expiresAt && token.expiresAt < new Date())) {
    return reply.code(401).send({ error: t("invalid_token"), code: "invalid_token" });
  }
  req.user = token.user;
  // atualiza "último uso" no máximo 1x por minuto
  if (!token.lastUsedAt || Date.now() - token.lastUsedAt.getTime() > 60_000) {
    void prisma.apiToken.update({ where: { id: token.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  }
}
