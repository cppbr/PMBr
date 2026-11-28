import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import { DEFAULT_STATUSES, prisma } from "../db.js";
import { fail } from "../i18n.js";

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Cor deve ser #RRGGBB");

const projectCreate = z.object({
  key: z
    .string()
    .regex(/^[A-Za-z][A-Za-z0-9]{1,9}$/, "Chave: 2–10 letras/números, começando com letra")
    .transform((s) => s.toUpperCase()),
  name: z.string().min(1).max(100),
  description: z.string().max(5000).optional(),
  color: color.optional(),
});

async function findProject(key: string) {
  return prisma.project.findUnique({ where: { key: key.toUpperCase() } });
}

export async function projectRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  app.get<{ Querystring: { archived?: string } }>("/api/projects", async (req) => {
    const projects = await prisma.project.findMany({
      where: req.query.archived === "true" ? {} : { archivedAt: null },
      orderBy: { name: "asc" },
      include: { _count: { select: { issues: true } } },
    });
    // contagem de issues abertas por projeto
    const open = await prisma.issue.groupBy({
      by: ["projectId"],
      where: { status: { type: { in: ["backlog", "unstarted", "started"] } } },
      _count: true,
    });
    const openMap = new Map(open.map((o) => [o.projectId, o._count]));
    return {
      projects: projects.map(({ _count, ...p }) => ({
        ...p,
        issueCount: _count.issues,
        openIssueCount: openMap.get(p.id) ?? 0,
      })),
    };
  });

  app.post("/api/projects", async (req, reply) => {
    const body = projectCreate.parse(req.body);
    if (await findProject(body.key)) throw fail(409, "project_key_taken", { key: body.key });
    const project = await prisma.project.create({
      data: { ...body, statuses: { create: DEFAULT_STATUSES.map((s) => ({ ...s })) } },
      include: { statuses: { orderBy: { position: "asc" } }, labels: true },
    });
    return reply.code(201).send({ project });
  });

  app.get<{ Params: { key: string } }>("/api/projects/:key", async (req, reply) => {
    const project = await prisma.project.findUnique({
      where: { key: req.params.key.toUpperCase() },
      include: { statuses: { orderBy: { position: "asc" } }, labels: { orderBy: { name: "asc" } } },
    });
    if (!project) throw fail(404, "project_not_found", { key: req.params.key });
    return { project };
  });

  app.patch<{ Params: { key: string } }>("/api/projects/:key", async (req, reply) => {
    const body = z
      .object({
        name: z.string().min(1).max(100).optional(),
        description: z.string().max(5000).optional(),
        color: color.optional(),
        archived: z.boolean().optional(),
      })
      .parse(req.body);
    const existing = await findProject(req.params.key);
    if (!existing) throw fail(404, "project_not_found", { key: req.params.key });
    const { archived, ...data } = body;
    const project = await prisma.project.update({
      where: { id: existing.id },
      data: { ...data, ...(archived === undefined ? {} : { archivedAt: archived ? new Date() : null }) },
    });
    return { project };
  });

  app.delete<{ Params: { key: string } }>("/api/projects/:key", async (req, reply) => {
    const existing = await findProject(req.params.key);
    if (!existing) throw fail(404, "project_not_found", { key: req.params.key });
    await prisma.project.delete({ where: { id: existing.id } });
    return { ok: true };
  });

  // ---- Labels ----
  app.post<{ Params: { key: string } }>("/api/projects/:key/labels", async (req, reply) => {
    const body = z.object({ name: z.string().min(1).max(40), color: color.optional() }).parse(req.body);
    const project = await findProject(req.params.key);
    if (!project) throw fail(404, "project_not_found", { key: req.params.key });
    const label = await prisma.label.upsert({
      where: { projectId_name: { projectId: project.id, name: body.name } },
      update: { color: body.color },
      create: { projectId: project.id, ...body },
    });
    return reply.code(201).send({ label });
  });

  app.delete<{ Params: { key: string; id: string } }>("/api/projects/:key/labels/:id", async (req) => {
    await prisma.label.deleteMany({ where: { id: req.params.id, project: { key: req.params.key.toUpperCase() } } });
    return { ok: true };
  });
}
