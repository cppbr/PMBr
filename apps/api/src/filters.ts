import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { today } from "./dates.js";
import { parseIdentifier } from "./serialize.js";

export const SORTS = ["manual", "priority", "updated", "created", "due", "title"] as const;
export const DUES = ["overdue", "week", "none", "any"] as const;
const OPEN_TYPES = ["backlog", "unstarted", "started"] as const;

/**
 * Formato canônico de filtros — usado na query string, nas visões salvas, na web, na CLI e no MCP.
 * Listas são "OU" dentro do mesmo campo e "E" entre campos (como no Linear).
 */
export const issueFiltersSchema = z.object({
  project: z.string().optional(),
  q: z.string().max(200).optional(),
  status: z.array(z.string()).optional(), // nomes de status
  statusType: z.array(z.enum(["backlog", "unstarted", "started", "completed", "canceled"])).optional(),
  priority: z.array(z.number().int().min(0).max(4)).optional(),
  assignee: z.array(z.string()).optional(), // "me", "none" ou e-mails
  label: z.array(z.string()).optional(),
  due: z.enum(DUES).optional(),
  hideDone: z.boolean().optional(),
  sort: z.enum(SORTS).optional(),
  /** "current" | "upcoming" | "none" | número do ciclo (com project) | id */
  cycle: z.string().max(40).optional(),
});
export type IssueFilters = z.infer<typeof issueFiltersSchema>;

type Query = Record<string, string | string[] | undefined>;

/** "a,b" ou ?x=a&x=b -> ["a","b"] */
function list(v: string | string[] | undefined): string[] | undefined {
  if (v === undefined) return undefined;
  const out = (Array.isArray(v) ? v : [v]).flatMap((s) => s.split(",")).map((s) => s.trim()).filter(Boolean);
  return out.length ? out : undefined;
}

/** Converte a query string da API em IssueFilters (valida tudo). */
export function filtersFromQuery(q: Query): IssueFilters {
  const one = (k: string) => (Array.isArray(q[k]) ? (q[k] as string[])[0] : (q[k] as string | undefined)) || undefined;
  return issueFiltersSchema.parse({
    project: one("project"),
    q: one("q"),
    status: list(q.status),
    statusType: list(q.statusType),
    priority: list(q.priority)?.map(Number),
    assignee: list(q.assignee),
    label: list(q.label),
    due: one("due"),
    hideDone: one("hideDone") === "true" || one("hideDone") === "1" ? true : undefined,
    sort: one("sort"),
    cycle: one("cycle"),
  });
}

/** Mescla filtros de uma visão com os explícitos (explícitos vencem campo a campo). */
export function mergeFilters(base: IssueFilters, override: IssueFilters): IssueFilters {
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(override)) if (v !== undefined) out[k] = v;
  return out as IssueFilters;
}

// dia local do servidor (ver dates.ts) — antes usava o dia UTC, errado à noite no Brasil
const startOfToday = () => today();

export function buildIssueWhere(f: IssueFilters, userId: string): Prisma.IssueWhereInput {
  const and: Prisma.IssueWhereInput[] = [];

  if (f.project) and.push({ project: { key: f.project.toUpperCase() } });

  if (f.status) and.push({ status: { name: { in: f.status, mode: "insensitive" } } });
  const types = f.hideDone ? (f.statusType ?? [...OPEN_TYPES]).filter((t) => OPEN_TYPES.includes(t as never)) : f.statusType;
  if (types) and.push({ status: { type: { in: types } } });

  if (f.priority) and.push({ priority: { in: f.priority } });

  if (f.assignee) {
    const or: Prisma.IssueWhereInput[] = [];
    const emails: string[] = [];
    for (const a of f.assignee) {
      if (a === "me") or.push({ assigneeId: userId });
      else if (a === "none") or.push({ assigneeId: null });
      else emails.push(a.toLowerCase());
    }
    if (emails.length) or.push({ assignee: { email: { in: emails } } });
    and.push({ OR: or });
  }

  if (f.label) {
    and.push({ labels: { some: { OR: f.label.map((name) => ({ name: { equals: name, mode: "insensitive" as const } })) } } });
  }

  if (f.due) {
    const today = startOfToday();
    if (f.due === "none") and.push({ dueDate: null });
    if (f.due === "any") and.push({ dueDate: { not: null } });
    if (f.due === "overdue")
      and.push({ dueDate: { lt: today }, status: { type: { notIn: ["completed", "canceled"] } } });
    if (f.due === "week") and.push({ dueDate: { gte: today, lt: new Date(today.getTime() + 8 * 86_400_000) } });
  }

  if (f.cycle) {
    const t = startOfToday();
    if (f.cycle === "none") and.push({ cycleId: null });
    else if (f.cycle === "current") and.push({ cycle: { startsAt: { lte: t }, endsAt: { gte: t } } });
    else if (f.cycle === "upcoming" || f.cycle === "next") and.push({ cycle: { startsAt: { gt: t } } });
    else if (/^\d+$/.test(f.cycle)) and.push({ cycle: { number: Number(f.cycle) } }); // combine com project
    else and.push({ cycleId: f.cycle });
  }

  if (f.q?.trim()) {
    const q = f.q.trim();
    const parsed = parseIdentifier(q);
    const num = /^\d+$/.test(q) ? Number(q) : undefined;
    and.push({
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
        { comments: { some: { body: { contains: q, mode: "insensitive" } } } },
        ...(parsed ? [{ number: parsed.number, project: { key: parsed.key } }] : []),
        ...(num !== undefined && num < 2_147_483_647 ? [{ number: num }] : []),
      ],
    });
  }

  return and.length ? { AND: and } : {};
}

export function buildIssueOrder(sort: IssueFilters["sort"]): Prisma.IssueOrderByWithRelationInput[] {
  switch (sort) {
    case "updated":
      return [{ updatedAt: "desc" }];
    case "created":
      return [{ createdAt: "desc" }];
    case "due":
      return [{ dueDate: { sort: "asc", nulls: "last" } }, { priority: "asc" }];
    case "title":
      return [{ title: "asc" }];
    case "priority": // 0 (sem prioridade) é reordenado para o fim em sortByPriority
      return [{ priority: "asc" }, { sortOrder: "asc" }];
    default:
      return [{ sortOrder: "asc" }, { createdAt: "desc" }];
  }
}

/** Prioridade estilo Linear: urgente → baixa, e "sem prioridade" por último. */
export function sortByPriority<T extends { priority: number }>(items: T[]) {
  return [...items.filter((i) => i.priority !== 0), ...items.filter((i) => i.priority === 0)];
}
