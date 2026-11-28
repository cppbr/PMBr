import { PrismaClient } from "@prisma/client";

export const prisma = new PrismaClient();

export const DEFAULT_STATUSES = [
  { name: "Backlog", type: "backlog", color: "#94a3b8", position: 0 },
  { name: "Todo", type: "unstarted", color: "#e2e8f0", position: 1 },
  { name: "In Progress", type: "started", color: "#f59e0b", position: 2 },
  { name: "In Review", type: "started", color: "#22c55e", position: 3 },
  { name: "Done", type: "completed", color: "#6366f1", position: 4 },
  { name: "Canceled", type: "canceled", color: "#64748b", position: 5 },
] as const;
