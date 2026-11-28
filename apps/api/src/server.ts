import cors from "@fastify/cors";
import Fastify from "fastify";
import { ZodError } from "zod";
import { prisma } from "./db.js";
import { eventRoutes, listenerCount, publishOnWrite } from "./events.js";
import { authRoutes } from "./routes/auth.js";
import { cycleRoutes } from "./routes/cycles.js";
import { issueRoutes } from "./routes/issues.js";
import { projectRoutes } from "./routes/projects.js";
import { viewRoutes } from "./routes/views.js";

const app = Fastify({
  logger: { level: process.env.LOG_LEVEL ?? "info" },
  // conexões SSE ficam abertas; sem isto app.close() esperaria por elas
  forceCloseConnections: true,
});

await app.register(cors, {
  origin: (process.env.CORS_ORIGIN ?? "http://localhost:5173").split(","),
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
});

app.setErrorHandler((err, _req, reply) => {
  if (err instanceof ZodError) {
    return reply.code(400).send({
      error: err.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "),
    });
  }
  const status = (err as { statusCode?: number }).statusCode ?? 500;
  if (status >= 500) app.log.error(err);
  return reply.code(status).send({ error: status >= 500 ? "Erro interno" : (err as Error).message });
});

app.get("/api/health", async () => {
  await prisma.$queryRaw`SELECT 1`;
  return { ok: true, name: "PMBr", version: "0.1.0", realtimeClients: listenerCount() };
});

// Antes das rotas: hooks da raiz valem para todos os plugins registrados depois
app.addHook("onSend", publishOnWrite);

await app.register(eventRoutes);
await app.register(authRoutes);
await app.register(projectRoutes);
await app.register(issueRoutes);
await app.register(viewRoutes);
await app.register(cycleRoutes);

const port = Number(process.env.API_PORT ?? 4000);
const host = process.env.API_HOST ?? "127.0.0.1";
await app.listen({ port, host });

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    await app.close();
    await prisma.$disconnect();
    process.exit(0);
  });
}
