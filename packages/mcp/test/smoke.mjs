// Teste de fumaça: conecta como um cliente MCP real (stdio e HTTP) e exercita as ferramentas.
// Requer a API rodando e um token em ~/.pmbr.json ou PMBR_TOKEN. Para HTTP, o servidor --http na 4100.
// Uso: node packages/mcp/test/smoke.mjs [--only stdio|http] [--profile gemini]
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { loadConfig } from "../src/api.mjs";

const argv = (flag) => (process.argv.includes(flag) ? process.argv[process.argv.indexOf(flag) + 1] : undefined);
const only = argv("--only");
const profile = argv("--profile"); // testa o perfil de uma IA, ex.: --profile gemini
const cfg = loadConfig(profile);
const serverPath = fileURLToPath(new URL("../src/index.mjs", import.meta.url));
let failures = 0;

function check(cond, msg) {
  console.log(`  ${cond ? "✔" : "✘"} ${msg}`);
  if (!cond) failures++;
}

async function call(client, name, args = {}) {
  const r = await client.callTool({ name, arguments: args });
  const text = r.content?.[0]?.text ?? "";
  if (r.isError) return { error: text };
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function run(label, transport) {
  console.log(`\n[${label}]`);
  const client = new Client({ name: "pmbr-smoke", version: "0.0.0" });
  await client.connect(transport);
  const { tools } = await client.listTools();
  check(tools.length >= 12, `${tools.length} ferramentas: ${tools.map((t) => t.name).join(", ")}`);

  const me = await call(client, "whoami");
  check(!!me.email, `whoami → ${me.name} <${me.email}>`);

  const projects = await call(client, "list_projects");
  check(projects.some((p) => p.key === "PMB"), `list_projects → ${projects.map((p) => p.key).join(", ")}`);

  const created = await call(client, "create_issue", {
    project: "PMB",
    title: `[smoke ${label}] teste do MCP`,
    priority: "low",
    assignee: "me",
    labels: ["mcp"],
  });
  check(!!created.identifier, `create_issue → ${created.identifier}`);
  const id = created.identifier;

  const upd = await call(client, "update_issue", { identifier: id, status: "In Progress", priority: "high" });
  check(upd.status === "In Progress" && upd.priority === "high", `update_issue → ${upd.status}, ${upd.priority}`);

  const c = await call(client, "add_comment", { identifier: id, body: "Comentário via MCP" });
  check(typeof c === "string" && c.includes(id), "add_comment");

  const full = await call(client, "get_issue", { identifier: id });
  check(full.comments?.length === 1 && full.activity?.length >= 2, `get_issue → ${full.comments?.length} comentário, ${full.activity?.length} eventos`);

  const list = await call(client, "list_issues", { project: "PMB", open: true, assignee: "me" });
  check(list.issues?.some((i) => i.identifier === id), `list_issues (open, me) → ${list.count}`);

  const s = await call(client, "search", { query: `smoke ${label}` });
  check(s.results?.[0]?.id === id, `search → ${s.results?.map((r) => r.id).join(", ")}`);

  const f = await call(client, "fetch", { id });
  check(f.text?.includes("Comentário via MCP"), "fetch → texto com comentário");

  const bad = await call(client, "update_issue", { identifier: id, status: "Inexistente" });
  check(!!bad.error, `erro tratado → ${bad.error}`);

  const del = await call(client, "delete_issue", { identifier: id });
  check(typeof del === "string", `delete_issue → ${del}`);

  await client.close();
}

if (only !== "http") {
  await run("stdio", new StdioClientTransport({
      command: process.execPath,
      args: [serverPath, ...(profile ? ["--profile", profile] : [])],
      stderr: "inherit",
    }));
}
if (only !== "stdio") {
  const port = process.env.PMBR_MCP_PORT ?? 4100;
  await run(
    "http",
    new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${cfg.token}` } },
    }),
  );
}

console.log(failures ? `\n${failures} falha(s)` : "\nTudo ok");
process.exit(failures ? 1 : 0);
