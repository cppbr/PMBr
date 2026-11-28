import { EventEmitter } from "node:events";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { requireAuth } from "./auth.js";

/**
 * Tempo real via Server-Sent Events.
 * Toda escrita bem-sucedida na API (web, CLI ou IAs via MCP) vira um evento "change"
 * enviado a todos os clientes conectados em GET /api/events — eles então recarregam os dados afetados.
 */
export type ChangeEvent = {
  resource: "issues" | "comments" | "projects" | "views" | "cycles";
  action: "created" | "updated" | "deleted";
  /** identificador da issue afetada (PMB-12), quando houver */
  identifier?: string;
  /** chave do projeto afetado, quando houver */
  project?: string;
  actor: { id: string; name: string } | null;
  at: string;
};

const PING_MS = 10_000;

const bus = new EventEmitter();
bus.setMaxListeners(0); // um listener por cliente conectado

export const publish = (e: ChangeEvent) => bus.emit("change", e);

const ACTIONS = { POST: "created", PATCH: "updated", DELETE: "deleted" } as const;

/** onSend: transforma respostas 2xx de POST/PATCH/DELETE em eventos. */
export async function publishOnWrite(req: FastifyRequest, reply: FastifyReply, payload: unknown) {
  const action = ACTIONS[req.method as keyof typeof ACTIONS];
  if (!action || reply.statusCode >= 300) return payload;
  const path = req.url.split("?")[0]!;
  const m = /^\/api\/(issues|projects|views|cycles)(?:\/([^/]+))?(?:\/([^/]+))?/.exec(path);
  if (!m) return payload;

  let body: Record<string, any> = {};
  try {
    body = typeof payload === "string" ? JSON.parse(payload) : {};
  } catch {
    /* resposta não-JSON */
  }
  const [, root, id, sub] = m;
  const issue = body.issue as { identifier?: string; project?: { key: string } } | undefined;
  const identifier = issue?.identifier ?? (root === "issues" && id ? decodeURIComponent(id).toUpperCase() : undefined);
  const event: ChangeEvent = {
    resource: root === "issues" && sub === "comments" ? "comments" : (root as ChangeEvent["resource"]),
    // comentário novo é "created" mesmo sendo sub-recurso de uma issue existente
    action: root === "issues" && sub === "comments" ? (action === "deleted" ? "deleted" : "created") : action,
    identifier,
    project:
      issue?.project?.key ??
      (body.project?.key as string | undefined) ??
      (root === "projects" && id ? decodeURIComponent(id).toUpperCase() : undefined) ??
      // DELETE e comentários não devolvem a issue: a chave vem do identificador (PMB-12 → PMB)
      (identifier?.includes("-") ? identifier.slice(0, identifier.lastIndexOf("-")) : undefined),
    actor: req.user ? { id: req.user.id, name: req.user.name } : null,
    at: new Date().toISOString(),
  };
  publish(event);
  return payload;
}

export async function eventRoutes(app: FastifyInstance) {
  app.get("/api/events", { preHandler: requireAuth }, (req, reply) => {
    reply.hijack(); // a resposta fica aberta; escrevemos direto no socket
    const res = reply.raw;
    res.writeHead(200, {
      ...(reply.getHeaders() as Record<string, string>), // mantém CORS
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no", // proxies (nginx) não devem bufferizar
    });
    res.write("retry: 3000\n");
    res.write(`event: hello\ndata: ${JSON.stringify({ user: req.user.name })}\n\n`);

    const send = (e: ChangeEvent) => res.write(`data: ${JSON.stringify(e)}\n\n`);
    bus.on("change", send);
    // batimento: mantém a conexão viva em proxies e permite ao cliente detectar conexão "pendurada"
    // (ex.: o proxy do Vite não fecha a resposta quando a API reinicia). O cliente reconecta após 25s sem dados.
    const ping = setInterval(() => res.write(": ping\n\n"), PING_MS);
    req.raw.on("close", () => {
      bus.off("change", send);
      clearInterval(ping);
    });
  });
}

export const listenerCount = () => bus.listenerCount("change");
