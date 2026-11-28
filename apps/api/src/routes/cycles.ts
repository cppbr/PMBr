import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { requireAuth } from "../auth.js";
import {
  assertNoOverlap,
  createCycle,
  cycleCounts,
  cycleName,
  cycleStatus,
  serializeCycle,
} from "../cycles.js";
import { addDays, DAY_MS, parseDay, today } from "../dates.js";
import { prisma } from "../db.js";

const day = z.string().transform(parseDay);
const OPEN_TYPES = ["backlog", "unstarted", "started"] as const;

async function findProject(key: string) {
  return prisma.project.findUnique({ where: { key: key.toUpperCase() } });
}

export async function cycleRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  /** Ciclos do projeto (mais recente primeiro) com contagem e progresso. */
  app.get<{ Params: { key: string } }>("/api/projects/:key/cycles", async (req, reply) => {
    const project = await findProject(req.params.key);
    if (!project) return reply.code(404).send({ error: "Projeto não encontrado" });
    const cycles = await prisma.cycle.findMany({
      where: { projectId: project.id },
      orderBy: { startsAt: "desc" },
      include: { project: { select: { key: true } } },
    });
    const counts = await cycleCounts(cycles.map((c) => c.id));
    return { cycles: cycles.map((c) => serializeCycle(c, counts.get(c.id))) };
  });

  /**
   * Cria ciclo. Sem datas: começa no dia seguinte ao último ciclo (ou hoje) e dura `weeks` semanas (padrão 2).
   */
  app.post<{ Params: { key: string } }>("/api/projects/:key/cycles", async (req, reply) => {
    const body = z
      .object({
        name: z.string().max(60).optional(),
        startsAt: day.optional(),
        endsAt: day.optional(),
        weeks: z.number().int().min(1).max(8).optional(),
      })
      .parse(req.body ?? {});
    const project = await findProject(req.params.key);
    if (!project) return reply.code(404).send({ error: "Projeto não encontrado" });
    const cycle = await prisma.$transaction((tx) => createCycle(project.id, body, tx));
    return reply.code(201).send({ cycle: serializeCycle(cycle) });
  });

  app.get<{ Params: { id: string } }>("/api/cycles/:id", async (req, reply) => {
    const cycle = await prisma.cycle.findUnique({
      where: { id: req.params.id },
      include: { project: { select: { key: true } } },
    });
    if (!cycle) return reply.code(404).send({ error: "Ciclo não encontrado" });
    const counts = await cycleCounts([cycle.id]);
    return { cycle: serializeCycle(cycle, counts.get(cycle.id)) };
  });

  app.patch<{ Params: { id: string } }>("/api/cycles/:id", async (req, reply) => {
    const body = z
      .object({ name: z.string().max(60).optional(), startsAt: day.optional(), endsAt: day.optional() })
      .parse(req.body ?? {});
    const existing = await prisma.cycle.findUnique({ where: { id: req.params.id } });
    if (!existing) return reply.code(404).send({ error: "Ciclo não encontrado" });
    const startsAt = body.startsAt ?? existing.startsAt;
    const endsAt = body.endsAt ?? existing.endsAt;
    await assertNoOverlap(existing.projectId, startsAt, endsAt, existing.id);
    const cycle = await prisma.cycle.update({
      where: { id: existing.id },
      data: { name: body.name, startsAt, endsAt },
      include: { project: { select: { key: true } } },
    });
    const counts = await cycleCounts([cycle.id]);
    return { cycle: serializeCycle(cycle, counts.get(cycle.id)) };
  });

  /** Exclui o ciclo; as issues ficam sem ciclo (não são apagadas). */
  app.delete<{ Params: { id: string } }>("/api/cycles/:id", async (req) => {
    await prisma.cycle.deleteMany({ where: { id: req.params.id } });
    return { ok: true };
  });

  /**
   * Move as issues não concluídas deste ciclo para o próximo (como o Linear faz ao fim de um ciclo).
   * Sem próximo ciclo, cria um com a mesma duração, começando no dia seguinte (ou hoje, se já passou).
   */
  app.post<{ Params: { id: string } }>("/api/cycles/:id/rollover", async (req, reply) => {
    const { to } = z.object({ to: z.string().optional() }).parse(req.body ?? {});
    const from = await prisma.cycle.findUnique({ where: { id: req.params.id } });
    if (!from) return reply.code(404).send({ error: "Ciclo não encontrado" });

    let target = to
      ? await prisma.cycle.findFirst({ where: { id: to, projectId: from.projectId } })
      : await prisma.cycle.findFirst({
          where: { projectId: from.projectId, startsAt: { gt: from.endsAt } },
          orderBy: { startsAt: "asc" },
        });
    if (to && !target) return reply.code(400).send({ error: "Ciclo de destino não encontrado neste projeto" });
    if (target?.id === from.id) return reply.code(400).send({ error: "Destino igual à origem" });
    if (!target) {
      const length = Math.round((from.endsAt.getTime() - from.startsAt.getTime()) / DAY_MS);
      const after = addDays(from.endsAt, 1);
      const startsAt = after > today() ? after : today();
      target = await prisma.$transaction((tx) =>
        createCycle(from.projectId, { startsAt, endsAt: addDays(startsAt, length) }, tx),
      );
    }

    const pending = await prisma.issue.findMany({
      where: { cycleId: from.id, status: { type: { in: [...OPEN_TYPES] } } },
      select: { id: true },
    });
    const dest = target;
    await prisma.$transaction([
      prisma.issue.updateMany({ where: { id: { in: pending.map((p) => p.id) } }, data: { cycleId: dest.id } }),
      prisma.activity.createMany({
        data: pending.map((p) => ({
          issueId: p.id,
          actorId: req.user.id,
          action: "updated",
          field: "cycle",
          fromValue: cycleName(from),
          toValue: cycleName(dest),
        })),
      }),
    ]);
    const counts = await cycleCounts([dest.id]);
    const full = await prisma.cycle.findUniqueOrThrow({ where: { id: dest.id }, include: { project: { select: { key: true } } } });
    return { moved: pending.length, from: { id: from.id, status: cycleStatus(from) }, to: serializeCycle(full, counts.get(dest.id)) };
  });
}
