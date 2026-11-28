import bcrypt from "bcryptjs";
import { DEFAULT_STATUSES, prisma } from "../src/db.js";

const email = (process.env.SEED_ADMIN_EMAIL ?? "admin@pmbr.local").toLowerCase();
const name = process.env.SEED_ADMIN_NAME ?? "Admin";
const password = process.env.SEED_ADMIN_PASSWORD ?? "pmbr123";

const admin = await prisma.user.upsert({
  where: { email },
  update: {},
  create: { email, name, passwordHash: await bcrypt.hash(password, 10) },
});

const claude = await prisma.user.upsert({
  where: { email: "claude@pmbr.local" },
  update: {},
  // senha aleatória: o Claude usa apenas token de API
  create: { email: "claude@pmbr.local", name: "Claude", passwordHash: await bcrypt.hash(crypto.randomUUID(), 10) },
});

if (!(await prisma.project.findUnique({ where: { key: "PMB" } }))) {
  const project = await prisma.project.create({
    data: {
      key: "PMB",
      name: "PMBr",
      description: "Desenvolvimento do próprio PMBr.",
      color: "#6366f1",
      statuses: { create: DEFAULT_STATUSES.map((s) => ({ ...s })) },
      labels: {
        create: [
          { name: "feature", color: "#22c55e" },
          { name: "bug", color: "#ef4444" },
          { name: "melhoria", color: "#3b82f6" },
        ],
      },
    },
    include: { statuses: true, labels: true },
  });
  const st = Object.fromEntries(project.statuses.map((s) => [s.name, s.id]));
  const lb = Object.fromEntries(project.labels.map((l) => [l.name, l.id]));
  const seedIssues = [
    { title: "Estrutura inicial do monorepo (API + Web + CLI)", status: "Done", priority: 2, label: "feature", who: claude.id },
    { title: "Filtros e busca na lista de issues", status: "Todo", priority: 2, label: "feature", who: null },
    { title: "Paleta de comandos (Ctrl+K) e atalhos de teclado", status: "Backlog", priority: 3, label: "feature", who: null },
    { title: "Ciclos (sprints) por projeto", status: "Backlog", priority: 3, label: "feature", who: null },
    { title: "Servidor MCP para o Claude acessar o PMBr", status: "Backlog", priority: 2, label: "feature", who: claude.id },
    { title: "Atualizações em tempo real (WebSocket)", status: "Backlog", priority: 4, label: "melhoria", who: null },
  ];
  let n = 0;
  for (const i of seedIssues) {
    n++;
    await prisma.issue.create({
      data: {
        projectId: project.id,
        number: n,
        title: i.title,
        statusId: st[i.status]!,
        priority: i.priority,
        assigneeId: i.who,
        creatorId: admin.id,
        sortOrder: n,
        completedAt: i.status === "Done" ? new Date() : null,
        labels: { connect: [{ id: lb[i.label]! }] },
        activities: { create: { actorId: admin.id, action: "created" } },
      },
    });
  }
  await prisma.project.update({ where: { id: project.id }, data: { issueCounter: n } });
}

console.log(`Seed ok. Login: ${email} (senha definida em SEED_ADMIN_PASSWORD)`);
await prisma.$disconnect();
