import type { Prisma } from "@prisma/client";

export const userSelect = { id: true, email: true, name: true } as const;

export const issueInclude = {
  project: { select: { id: true, key: true, name: true, color: true } },
  status: true,
  assignee: { select: userSelect },
  creator: { select: userSelect },
  labels: true,
  _count: { select: { comments: true } },
} satisfies Prisma.IssueInclude;

export type IssueWithRelations = Prisma.IssueGetPayload<{ include: typeof issueInclude }>;

export function serializeIssue(issue: IssueWithRelations) {
  const { _count, ...rest } = issue;
  return {
    ...rest,
    identifier: `${issue.project.key}-${issue.number}`,
    commentCount: _count.comments,
  };
}

/** "PMB-12" -> { key: "PMB", number: 12 } */
export function parseIdentifier(identifier: string) {
  const m = /^([A-Za-z][A-Za-z0-9]{0,9})-(\d+)$/.exec(identifier.trim());
  if (!m) return null;
  return { key: m[1]!.toUpperCase(), number: Number(m[2]) };
}
