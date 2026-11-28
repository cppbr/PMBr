import type { View } from "@prisma/client";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import { prisma } from "../db.js";
import { issueFiltersSchema, type IssueFilters } from "../filters.js";
import { userSelect } from "../serialize.js";
import { fail } from "../i18n.js";

// O projeto da visão vem de projectId; não guardamos "project" dentro dos filtros.
const storedFilters = issueFiltersSchema.omit({ project: true });

export const viewFilters = (v: View & { project?: { key: string } | null }): IssueFilters => ({
  ...storedFilters.parse(v.filters ?? {}),
  ...(v.project ? { project: v.project.key } : {}),
});

const viewInclude = { project: { select: { key: true, name: true } }, creator: { select: userSelect } } as const;

const serialize = (v: View & { project: { key: string; name: string } | null }) => ({
  ...v,
  filters: viewFilters(v),
});

/** Busca uma visão por id ou nome (nome: prioriza a do projeto informado, senão global). */
export async function findView(ref: string, projectKey?: string) {
  const byId = await prisma.view.findUnique({ where: { id: ref }, include: viewInclude });
  if (byId) return byId;
  const matches = await prisma.view.findMany({
    where: { name: { equals: ref, mode: "insensitive" } },
    include: viewInclude,
  });
  return (
    matches.find((v) => projectKey && v.project?.key === projectKey.toUpperCase()) ??
    matches.find((v) => !v.projectId) ??
    matches[0] ??
    null
  );
}

const viewBody = z.object({
  name: z.string().min(1).max(60),
  project: z.string().nullable().optional(), // chave do projeto ou null = global
  filters: storedFilters,
});

export async function viewRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  /** ?project=KEY → visões do projeto; ?scope=global → só globais; sem nada → todas. */
  app.get<{ Querystring: { project?: string; scope?: string } }>("/api/views", async (req) => {
    const { project, scope } = req.query;
    const views = await prisma.view.findMany({
      where: project ? { project: { key: project.toUpperCase() } } : scope === "global" ? { projectId: null } : {},
      include: viewInclude,
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
    return { views: views.map(serialize) };
  });

  app.post("/api/views", async (req, reply) => {
    const body = viewBody.parse(req.body);
    let projectId: string | null = null;
    if (body.project) {
      const p = await prisma.project.findUnique({ where: { key: body.project.toUpperCase() } });
      if (!p) throw fail(404, "project_not_found", { key: body.project });
      projectId = p.id;
    }
    const count = await prisma.view.count({ where: { projectId } });
    const view = await prisma.view.create({
      data: { name: body.name, projectId, filters: body.filters, creatorId: req.user.id, position: count },
      include: viewInclude,
    });
    return reply.code(201).send({ view: serialize(view) });
  });

  app.get<{ Params: { id: string } }>("/api/views/:id", async (req, reply) => {
    const view = await findView(req.params.id);
    if (!view) throw fail(404, "view_not_found", { ref: req.params.id });
    return { view: serialize(view) };
  });

  app.patch<{ Params: { id: string } }>("/api/views/:id", async (req, reply) => {
    const body = viewBody.omit({ project: true }).partial().parse(req.body);
    const existing = await prisma.view.findUnique({ where: { id: req.params.id } });
    if (!existing) throw fail(404, "view_not_found", { ref: req.params.id });
    const view = await prisma.view.update({ where: { id: existing.id }, data: body, include: viewInclude });
    return { view: serialize(view) };
  });

  app.delete<{ Params: { id: string } }>("/api/views/:id", async (req) => {
    await prisma.view.deleteMany({ where: { id: req.params.id } });
    return { ok: true };
  });

  // Opções para os filtros globais (todos os projetos)
  app.get("/api/statuses", async () => {
    const rows = await prisma.status.findMany({ orderBy: { position: "asc" } });
    const seen = new Map<string, { name: string; type: string; color: string }>();
    for (const s of rows) if (!seen.has(s.name.toLowerCase())) seen.set(s.name.toLowerCase(), { name: s.name, type: s.type, color: s.color });
    return { statuses: [...seen.values()] };
  });

  app.get("/api/labels", async () => {
    const rows = await prisma.label.findMany({ orderBy: { name: "asc" } });
    const seen = new Map<string, { name: string; color: string }>();
    for (const l of rows) if (!seen.has(l.name.toLowerCase())) seen.set(l.name.toLowerCase(), { name: l.name, color: l.color });
    return { labels: [...seen.values()] };
  });
}
