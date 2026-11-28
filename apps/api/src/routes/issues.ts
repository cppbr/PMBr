import type { Prisma } from "@prisma/client";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import { prisma } from "../db.js";
import { issueInclude, parseIdentifier, serializeIssue, userSelect } from "../serialize.js";

/** Campos de issue aceitos tanto por ID quanto por nome (facilita CLI e agentes). */
const issueFields = {
  title: z.string().min(1).max(300),
  description: z.string().max(100_000),
  statusId: z.string(),
  status: z.string(), // nome do status, ex.: "In Progress"
  priority: z.number().int().min(0).max(4),
  assigneeId: z.string().nullable(),
  assignee: z.string().nullable(), // e-mail, "me" ou null
  labels: z.array(z.string().min(1).max(40)), // nomes; criados se não existirem
  dueDate: z.string().nullable(), // ISO (YYYY-MM-DD)
  sortOrder: z.number(),
};

const issueCreate = z
  .object({ project: z.string(), ...issueFields })
  .partial()
  .required({ project: true, title: true });
const issueUpdate = z.object(issueFields).partial();

const PRIORITY_NAMES = ["Sem prioridade", "Urgente", "Alta", "Média", "Baixa"];

type Project = { id: string; key: string };

async function resolveStatus(project: Project, input: { statusId?: string; status?: string }) {
  if (input.statusId) {
    return prisma.status.findFirst({ where: { id: input.statusId, projectId: project.id } });
  }
  if (input.status) {
    return prisma.status.findFirst({
      where: { projectId: project.id, name: { equals: input.status, mode: "insensitive" } },
    });
  }
  return undefined;
}

async function resolveAssignee(req: FastifyRequest, input: { assigneeId?: string | null; assignee?: string | null }) {
  if (input.assigneeId !== undefined) return input.assigneeId;
  if (input.assignee === undefined) return undefined;
  if (input.assignee === null || input.assignee === "") return null;
  if (input.assignee === "me") return req.user.id;
  const user = await prisma.user.findUnique({ where: { email: input.assignee.toLowerCase() } });
  if (!user) throw Object.assign(new Error(`Usuário ${input.assignee} não encontrado`), { statusCode: 400 });
  return user.id;
}

async function resolveLabels(project: Project, names?: string[]) {
  if (!names) return undefined;
  const labels = await Promise.all(
    names.map((name) =>
      prisma.label.upsert({
        where: { projectId_name: { projectId: project.id, name } },
        update: {},
        create: { projectId: project.id, name },
      }),
    ),
  );
  return labels.map((l) => ({ id: l.id }));
}

async function loadIssue(identifier: string, reply: FastifyReply) {
  const parsed = parseIdentifier(identifier);
  const issue = parsed
    ? await prisma.issue.findFirst({
        where: { number: parsed.number, project: { key: parsed.key } },
        include: issueInclude,
      })
    : await prisma.issue.findUnique({ where: { id: identifier }, include: issueInclude });
  if (!issue) {
    reply.code(404).send({ error: `Issue ${identifier} não encontrada` });
    return null;
  }
  return issue;
}

export async function issueRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  app.get<{
    Querystring: {
      project?: string;
      status?: string;
      statusType?: string;
      assignee?: string;
      label?: string;
      q?: string;
      priority?: string;
      limit?: string;
    };
  }>("/api/issues", async (req) => {
    const { project, status, statusType, assignee, label, q, priority, limit } = req.query;
    const where: Prisma.IssueWhereInput = {};
    if (project) where.project = { key: project.toUpperCase() };
    if (status) where.status = { name: { equals: status, mode: "insensitive" } };
    if (statusType) where.status = { ...(where.status as object), type: { in: statusType.split(",") as never } };
    if (assignee === "me") where.assigneeId = req.user.id;
    else if (assignee === "none") where.assigneeId = null;
    else if (assignee) where.assignee = { email: assignee.toLowerCase() };
    if (label) where.labels = { some: { name: { equals: label, mode: "insensitive" } } };
    if (priority) where.priority = { in: priority.split(",").map(Number) };
    if (q) {
      const parsed = parseIdentifier(q);
      where.OR = [
        { title: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
        ...(parsed ? [{ number: parsed.number, project: { key: parsed.key } }] : []),
      ];
    }
    const issues = await prisma.issue.findMany({
      where,
      include: issueInclude,
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
      take: Math.min(Number(limit) || 500, 1000),
    });
    return { issues: issues.map(serializeIssue) };
  });

  app.post("/api/issues", async (req, reply) => {
    const body = issueCreate.parse(req.body);
    const project = await prisma.project.findUnique({ where: { key: body.project.toUpperCase() } });
    if (!project) return reply.code(404).send({ error: `Projeto ${body.project} não encontrado` });

    let status = await resolveStatus(project, body);
    if (status === null) return reply.code(400).send({ error: "Status inválido para este projeto" });
    status ??= await prisma.status.findFirst({
      where: { projectId: project.id, type: "unstarted" },
      orderBy: { position: "asc" },
    });
    if (!status) return reply.code(400).send({ error: "Projeto sem status configurado" });

    const assigneeId = await resolveAssignee(req, body);
    const labels = await resolveLabels(project, body.labels);
    const top = await prisma.issue.aggregate({ where: { projectId: project.id }, _min: { sortOrder: true } });

    const issue = await prisma.$transaction(async (tx) => {
      const { issueCounter } = await tx.project.update({
        where: { id: project.id },
        data: { issueCounter: { increment: 1 } },
        select: { issueCounter: true },
      });
      const created = await tx.issue.create({
        data: {
          projectId: project.id,
          number: issueCounter,
          title: body.title,
          description: body.description ?? "",
          statusId: status.id,
          priority: body.priority ?? 0,
          assigneeId: assigneeId ?? null,
          creatorId: req.user.id,
          dueDate: body.dueDate ? new Date(body.dueDate) : null,
          sortOrder: body.sortOrder ?? (top._min.sortOrder ?? 0) - 1,
          completedAt: status.type === "completed" ? new Date() : null,
          labels: labels ? { connect: labels } : undefined,
        },
        include: issueInclude,
      });
      await tx.activity.create({ data: { issueId: created.id, actorId: req.user.id, action: "created" } });
      return created;
    });
    return reply.code(201).send({ issue: serializeIssue(issue) });
  });

  app.get<{ Params: { id: string } }>("/api/issues/:id", async (req, reply) => {
    const issue = await loadIssue(req.params.id, reply);
    if (!issue) return;
    return { issue: serializeIssue(issue) };
  });

  app.patch<{ Params: { id: string } }>("/api/issues/:id", async (req, reply) => {
    const body = issueUpdate.parse(req.body);
    const issue = await loadIssue(req.params.id, reply);
    if (!issue) return;

    const data: Prisma.IssueUncheckedUpdateInput = {};
    const changes: { field: string; fromValue: string | null; toValue: string | null }[] = [];

    if (body.title !== undefined && body.title !== issue.title) {
      data.title = body.title;
      changes.push({ field: "title", fromValue: issue.title, toValue: body.title });
    }
    if (body.description !== undefined && body.description !== issue.description) {
      data.description = body.description;
      changes.push({ field: "description", fromValue: null, toValue: null });
    }
    const status = await resolveStatus(issue.project, body);
    if (status === null) return reply.code(400).send({ error: "Status inválido para este projeto" });
    if (status && status.id !== issue.statusId) {
      data.statusId = status.id;
      data.completedAt = status.type === "completed" ? new Date() : null;
      changes.push({ field: "status", fromValue: issue.status.name, toValue: status.name });
    }
    if (body.priority !== undefined && body.priority !== issue.priority) {
      data.priority = body.priority;
      changes.push({
        field: "priority",
        fromValue: PRIORITY_NAMES[issue.priority]!,
        toValue: PRIORITY_NAMES[body.priority]!,
      });
    }
    const assigneeId = await resolveAssignee(req, body);
    if (assigneeId !== undefined && assigneeId !== issue.assigneeId) {
      data.assigneeId = assigneeId;
      const to = assigneeId ? await prisma.user.findUnique({ where: { id: assigneeId }, select: userSelect }) : null;
      changes.push({ field: "assignee", fromValue: issue.assignee?.name ?? null, toValue: to?.name ?? null });
    }
    if (body.dueDate !== undefined) {
      const next = body.dueDate ? new Date(body.dueDate) : null;
      if ((next?.getTime() ?? null) !== (issue.dueDate?.getTime() ?? null)) {
        data.dueDate = next;
        changes.push({
          field: "dueDate",
          fromValue: issue.dueDate?.toISOString().slice(0, 10) ?? null,
          toValue: next?.toISOString().slice(0, 10) ?? null,
        });
      }
    }
    if (body.sortOrder !== undefined) data.sortOrder = body.sortOrder;
    const labels = await resolveLabels(issue.project, body.labels);
    if (labels) {
      const before = issue.labels.map((l) => l.name).sort().join(", ");
      const after = [...new Set(body.labels)].sort().join(", ");
      (data as Prisma.IssueUpdateInput).labels = { set: labels };
      if (before !== after) changes.push({ field: "labels", fromValue: before || null, toValue: after || null });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.issue.update({ where: { id: issue.id }, data, include: issueInclude });
      if (changes.length) {
        await tx.activity.createMany({
          data: changes.map((c) => ({ issueId: issue.id, actorId: req.user.id, action: "updated", ...c })),
        });
      }
      return u;
    });
    return { issue: serializeIssue(updated) };
  });

  app.delete<{ Params: { id: string } }>("/api/issues/:id", async (req, reply) => {
    const issue = await loadIssue(req.params.id, reply);
    if (!issue) return;
    await prisma.issue.delete({ where: { id: issue.id } });
    return { ok: true };
  });

  // ---- Comentários ----
  app.get<{ Params: { id: string } }>("/api/issues/:id/comments", async (req, reply) => {
    const issue = await loadIssue(req.params.id, reply);
    if (!issue) return;
    return {
      comments: await prisma.comment.findMany({
        where: { issueId: issue.id },
        include: { author: { select: userSelect } },
        orderBy: { createdAt: "asc" },
      }),
    };
  });

  app.post<{ Params: { id: string } }>("/api/issues/:id/comments", async (req, reply) => {
    const { body } = z.object({ body: z.string().min(1).max(50_000) }).parse(req.body);
    const issue = await loadIssue(req.params.id, reply);
    if (!issue) return;
    const comment = await prisma.comment.create({
      data: { issueId: issue.id, authorId: req.user.id, body },
      include: { author: { select: userSelect } },
    });
    return reply.code(201).send({ comment });
  });

  app.delete<{ Params: { id: string; commentId: string } }>(
    "/api/issues/:id/comments/:commentId",
    async (req) => {
      await prisma.comment.deleteMany({ where: { id: req.params.commentId, authorId: req.user.id } });
      return { ok: true };
    },
  );

  // ---- Histórico ----
  app.get<{ Params: { id: string } }>("/api/issues/:id/activity", async (req, reply) => {
    const issue = await loadIssue(req.params.id, reply);
    if (!issue) return;
    return {
      activity: await prisma.activity.findMany({
        where: { issueId: issue.id },
        include: { actor: { select: userSelect } },
        orderBy: { createdAt: "asc" },
      }),
    };
  });
}
