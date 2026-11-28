#!/usr/bin/env node
// Servidor MCP do PMBr.
//   stdio (padrão):  node packages/mcp/src/index.mjs
//   HTTP:            node packages/mcp/src/index.mjs --http [--port 4100] [--host 127.0.0.1]
//   Perfil (token por IA): --profile gemini   (lê profiles.gemini de ~/.pmbr.json)
//   Idioma (descrições/mensagens): inglês por padrão; --lang pt-BR (ou "lang" no ~/.pmbr.json)
// No modo stdio NADA pode ir para stdout além do protocolo — logs vão para stderr.
import { createServer } from "node:http";
import { parseArgs } from "node:util";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createApi, loadConfig } from "./api.mjs";
import { normalizeLang } from "./i18n.mjs";
import { buildServer, VERSION } from "./server.mjs";

const { values: args } = parseArgs({
  options: {
    http: { type: "boolean" },
    port: { type: "string" },
    host: { type: "string" },
    "allow-default-token": { type: "boolean" },
    profile: { type: "string" },
    lang: { type: "string" },
  },
});

const cfg = loadConfig(args.profile, args.lang);
const log = (...m) => console.error("[pmbr-mcp]", ...m);

if (!args.http) {
  const server = buildServer(createApi(cfg), cfg);
  await server.connect(new StdioServerTransport());
  log(`v${VERSION} ready (stdio, ${cfg.lang}) → ${cfg.url}${cfg.token ? "" : " — WARNING: no token"}`);
} else {
  const port = Number(args.port ?? process.env.PMBR_MCP_PORT ?? 4100);
  const host = args.host ?? process.env.PMBR_MCP_HOST ?? "127.0.0.1";
  const path = process.env.PMBR_MCP_PATH ?? "/mcp";
  // Sem header Authorization, só usa o token local se explicitamente permitido
  // (útil para clientes que não enviam headers; nunca exponha isso na internet sem proteção).
  const allowDefault = args["allow-default-token"] || process.env.PMBR_MCP_ALLOW_DEFAULT_TOKEN === "1";

  const cors = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID",
    "Access-Control-Expose-Headers": "Mcp-Session-Id",
  };
  const send = (res, status, body, headers = {}) => {
    res.writeHead(status, { "Content-Type": "application/json", ...cors, ...headers });
    res.end(JSON.stringify(body));
  };

  const http = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (req.method === "OPTIONS") return res.writeHead(204, cors).end();
    if (url.pathname === "/health") return send(res, 200, { ok: true, name: "pmbr-mcp", version: VERSION });
    if (url.pathname !== path) return send(res, 404, { error: "Not found" });

    // Modo stateless: cada POST é independente; GET/DELETE (streams/sessões) não se aplicam.
    if (req.method !== "POST") {
      return send(res, 405, { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null }, { Allow: "POST" });
    }

    const auth = req.headers.authorization ?? "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : allowDefault ? cfg.token : undefined;
    if (!token) {
      return send(res, 401, { jsonrpc: "2.0", error: { code: -32001, message: "Send Authorization: Bearer <PMBr token>" }, id: null }, {
        "WWW-Authenticate": 'Bearer realm="pmbr"',
      });
    }

    let body;
    try {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "null");
    } catch {
      return send(res, 400, { jsonrpc: "2.0", error: { code: -32700, message: "Invalid JSON" }, id: null });
    }

    // idioma: Accept-Language da requisição, senão o do servidor
    const al = req.headers["accept-language"];
    const lang = al ? normalizeLang(al) : cfg.lang;
    const server = buildServer(createApi({ url: cfg.url, token, lang }), { ...cfg, lang });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      transport.close();
      server.close();
    });
    for (const [k, v] of Object.entries(cors)) res.setHeader(k, v);
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch (e) {
      log("error:", e);
      if (!res.headersSent) send(res, 500, { jsonrpc: "2.0", error: { code: -32603, message: "Internal error" }, id: null });
    }
  });

  http.listen(port, host, () => {
    log(`v${VERSION} ready (HTTP, ${cfg.lang}) at http://${host}:${port}${path} → API ${cfg.url}`);
    if (allowDefault) log("WARNING: requests without Authorization will use the local token.");
  });
}
