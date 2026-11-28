import type { Cycle, Prisma } from "@prisma/client";
import { addDays, DAY_MS, formatDay, today } from "./dates.js";
import { prisma } from "./db.js";

export type CycleStatus = "upcoming" | "current" | "completed";

export const cycleStatus = (c: Pick<Cycle, "startsAt" | "endsAt">, t = today()): CycleStatus =>
  t < c.startsAt ? "upcoming" : t > c.endsAt ? "completed" : "current";

export const cycleName = (c: Pick<Cycle, "name" | "number">) => c.name || `Ciclo ${c.number}`;

export const cycleSelect = { id: true, number: true, name: true, startsAt: true, endsAt: true } as const;

const httpError = (statusCode: number, message: string) => Object.assign(new Error(message), { statusCode });

type Counts = { total: number; completed: number; started: number; canceled: number };

/** Contagem de issues por ciclo, agrupada pelo tipo de status. */
export async function cycleCounts(ids: string[]) {
  const rows = await prisma.issue.findMany({
    where: { cycleId: { in: ids } },
    select: { cycleId: true, status: { select: { type: true } } },
  });
  const out = new Map<string, Counts>();
  for (const id of ids) out.set(id, { total: 0, completed: 0, started: 0, canceled: 0 });
  for (const r of rows) {
    const c = out.get(r.cycleId!)!;
    c.total++;
    if (r.status.type === "completed") c.completed++;
    else if (r.status.type === "started") c.started++;
    else if (r.status.type === "canceled") c.canceled++;
  }
  return out;
}

export function serializeCycle(c: Cycle & { project?: { key: string } }, counts?: Counts) {
  const n = counts ?? { total: 0, completed: 0, started: 0, canceled: 0 };
  const scope = n.total - n.canceled; // canceladas não contam no progresso
  return {
    id: c.id,
    number: c.number,
    name: c.name,
    displayName: cycleName(c),
    project: c.project?.key,
    startsAt: formatDay(c.startsAt),
    endsAt: formatDay(c.endsAt),
    days: Math.round((c.endsAt.getTime() - c.startsAt.getTime()) / DAY_MS) + 1,
    status: cycleStatus(c),
    issues: { ...n, open: scope - n.completed },
    progress: scope ? Math.round((n.completed / scope) * 100) : 0,
  };
}

/** Garante que [startsAt, endsAt] não cruza outro ciclo do projeto. */
export async function assertNoOverlap(projectId: string, startsAt: Date, endsAt: Date, exceptId?: string) {
  if (endsAt < startsAt) throw httpError(400, "O fim do ciclo deve ser depois do início");
  const clash = await prisma.cycle.findFirst({
    where: { projectId, id: exceptId ? { not: exceptId } : undefined, startsAt: { lte: endsAt }, endsAt: { gte: startsAt } },
  });
  if (clash)
    throw httpError(
      409,
      `Conflita com ${cycleName(clash)} (${formatDay(clash.startsAt)} a ${formatDay(clash.endsAt)}). Ciclos não podem se sobrepor.`,
    );
}

/** Próximo início livre: dia seguinte ao último ciclo, ou hoje se ele já passou / não há ciclos. */
export async function nextFreeStart(projectId: string) {
  const last = await prisma.cycle.findFirst({ where: { projectId }, orderBy: { endsAt: "desc" } });
  const t = today();
  if (!last) return t;
  const after = addDays(last.endsAt, 1);
  return after > t ? after : t;
}

export async function createCycle(
  projectId: string,
  opts: { name?: string; startsAt?: Date; endsAt?: Date; weeks?: number },
  tx: Prisma.TransactionClient = prisma,
) {
  const startsAt = opts.startsAt ?? (await nextFreeStart(projectId));
  const endsAt = opts.endsAt ?? addDays(startsAt, (opts.weeks ?? 2) * 7 - 1);
  await assertNoOverlap(projectId, startsAt, endsAt);
  const { cycleCounter } = await tx.project.update({
    where: { id: projectId },
    data: { cycleCounter: { increment: 1 } },
    select: { cycleCounter: true },
  });
  return tx.cycle.create({
    data: { projectId, number: cycleCounter, name: opts.name ?? "", startsAt, endsAt },
    include: { project: { select: { key: true } } },
  });
}

/**
 * Resolve a referência de ciclo usada em issues: id, número, "current", "upcoming"/"next" ou null.
 * undefined = não mexer.
 */
export async function resolveCycleRef(projectId: string, ref: string | null | undefined) {
  if (ref === undefined) return undefined;
  if (ref === null || ref === "" || ref === "none") return null;
  const t = today();
  let c: Cycle | null = null;
  if (ref === "current") {
    c = await prisma.cycle.findFirst({ where: { projectId, startsAt: { lte: t }, endsAt: { gte: t } } });
    if (!c) throw httpError(400, "O projeto não tem ciclo atual");
  } else if (ref === "upcoming" || ref === "next") {
    c = await prisma.cycle.findFirst({ where: { projectId, startsAt: { gt: t } }, orderBy: { startsAt: "asc" } });
    if (!c) throw httpError(400, "O projeto não tem próximo ciclo");
  } else if (/^\d+$/.test(ref)) {
    c = await prisma.cycle.findUnique({ where: { projectId_number: { projectId, number: Number(ref) } } });
  } else {
    c = await prisma.cycle.findFirst({ where: { id: ref, projectId } });
  }
  if (!c) throw httpError(400, `Ciclo "${ref}" não encontrado neste projeto`);
  return c;
}
