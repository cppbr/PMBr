import type { Prisma } from "@prisma/client";
import { cycleName } from "./cycles.js";

export const userSelect = { id: true, email: true, name: true } as const;

export const issueInclude = {
  project: { select: { id: true, key: true, name: true, color: true } },
  status: true,
  assignee: { select: userSelect },
  creator: { select: userSelect },
  labels: true,
  cycle: { select: { id: true, number: true, name: true, startsAt: true, endsAt: true } },
  _count: { select: { comments: true } },
} satisfies Prisma.IssueInclude;

export type IssueWithRelations = Prisma.IssueGetPayload<{ include: typeof issueInclude }>;

export function serializeIssue(issue: IssueWithRelations) {
  const { _count, cycle, ...rest } = issue;
  return {
    ...rest,
    identifier: `${issue.project.key}-${issue.number}`,
    commentCount: _count.comments,
    cycle: cycle
      ? {
          id: cycle.id,
          number: cycle.number,
          name: cycleName(cycle),
          startsAt: cycle.startsAt.toISOString().slice(0, 10),
          endsAt: cycle.endsAt.toISOString().slice(0, 10),
        }
      : null,
  };
}

/** "PMB-12" -> { key: "PMB", number: 12 } */
export function parseIdentifier(identifier: string) {
  const m = /^([A-Za-z][A-Za-z0-9]{0,9})-(\d+)$/.exec(identifier.trim());
  if (!m) return null;
  return { key: m[1]!.toUpperCase(), number: Number(m[2]) };
}
