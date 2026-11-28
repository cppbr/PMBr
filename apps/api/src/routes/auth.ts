import bcrypt from "bcryptjs";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { hashToken, issueToken, requireAuth } from "../auth.js";
import { prisma } from "../db.js";
import { userSelect } from "../serialize.js";
import { fail, LANGS } from "../i18n.js";

const credentials = z.object({
  email: z.string().email().transform((s) => s.toLowerCase()),
  password: z.string().min(6, "password_too_short"),
});

export async function authRoutes(app: FastifyInstance) {
  app.post("/api/auth/register", async (req, reply) => {
    const body = credentials.extend({ name: z.string().min(1).max(80) }).parse(req.body);
    if (await prisma.user.findUnique({ where: { email: body.email } })) {
      throw fail(409, "email_taken");
    }
    const user = await prisma.user.create({
      data: { email: body.email, name: body.name, passwordHash: await bcrypt.hash(body.password, 10) },
      select: userSelect,
    });
    const { raw } = await issueToken(user.id, "session", "web");
    return reply.code(201).send({ user, token: raw });
  });

  app.post("/api/auth/login", async (req, reply) => {
    const body = credentials.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: body.email } });
    if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) {
      throw fail(401, "bad_credentials");
    }
    const { raw } = await issueToken(user.id, "session", "web");
    return { user: { id: user.id, email: user.email, name: user.name, locale: user.locale }, token: raw };
  });

  app.register(async (priv) => {
    priv.addHook("preHandler", requireAuth);

    priv.get("/api/auth/me", async (req) => ({ user: req.user }));

    priv.post("/api/auth/logout", async (req) => {
      const raw = req.headers.authorization!.slice(7).trim();
      await prisma.apiToken.deleteMany({ where: { tokenHash: hashToken(raw), kind: "session" } });
      return { ok: true };
    });

    priv.patch("/api/auth/me", async (req) => {
      const body = z
        .object({
          name: z.string().min(1).max(80).optional(),
          password: z.string().min(6, "password_too_short").optional(),
          locale: z.enum(LANGS as [string, ...string[]]).nullable().optional(),
        })
        .parse(req.body);
      const user = await prisma.user.update({
        where: { id: req.user.id },
        data: {
          name: body.name,
          passwordHash: body.password ? await bcrypt.hash(body.password, 10) : undefined,
          locale: body.locale,
        },
        select: { ...userSelect, locale: true },
      });
      return { user };
    });

    priv.get("/api/users", async () => ({
      users: await prisma.user.findMany({ select: userSelect, orderBy: { name: "asc" } }),
    }));

    // ---- Tokens de API (para CLI / Claude / integrações) ----
    priv.get("/api/tokens", async (req) => ({
      tokens: await prisma.apiToken.findMany({
        where: { userId: req.user.id, kind: "api" },
        select: { id: true, name: true, prefix: true, lastUsedAt: true, createdAt: true },
        orderBy: { createdAt: "desc" },
      }),
    }));

    priv.post("/api/tokens", async (req, reply) => {
      const { name } = z.object({ name: z.string().min(1).max(60) }).parse(req.body);
      const { raw, token } = await issueToken(req.user.id, "api", name);
      return reply.code(201).send({ id: token.id, name, prefix: token.prefix, token: raw });
    });

    priv.delete<{ Params: { id: string } }>("/api/tokens/:id", async (req) => {
      await prisma.apiToken.deleteMany({ where: { id: req.params.id, userId: req.user.id } });
      return { ok: true };
    });
  });
}
