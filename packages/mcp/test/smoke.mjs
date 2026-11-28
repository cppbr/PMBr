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
  check(tools.length >= 18, `${tools.length} ferramentas: ${tools.map((t) => t.name).join(", ")}`);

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

  if (label === "stdio") {
    await filterChecks(client);
    await realtimeCheck(client, me);
    await cycleChecks(client);
  }
  await client.close();
}

/** PMB-4: ciclos (sprints). Usa um projeto temporário, apagado no fim (cascade). */
async function cycleChecks(client) {
  console.log("  — ciclos —");
  const key = `C${Date.now().toString(36).slice(-6).toUpperCase()}`;
  await call(client, "create_project", { key, name: "Smoke ciclos" });
  try {
    const c1 = await call(client, "create_cycle", { project: key });
    check(c1.number === 1 && c1.status === "current", `create_cycle padrão → #${c1.number} ${c1.status} ${c1.startsAt}→${c1.endsAt}`);
    const c2 = await call(client, "create_cycle", { project: key, weeks: 1, name: "Beta" });
    const dayAfter = new Date(Date.parse(`${c1.endsAt}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    check(c2.number === 2 && c2.status === "upcoming" && c2.startsAt === dayAfter && c2.name === "Beta", `segundo ciclo começa após o primeiro → ${c2.startsAt}`);
    const overlap = await call(client, "create_cycle", { project: key, startsAt: c1.startsAt, endsAt: c1.endsAt });
    check(!!overlap.error && overlap.error.includes("409"), `sobreposição rejeitada → ${overlap.error?.slice(0, 60)}`);

    const mk = async (title, extra) => (await call(client, "create_issue", { project: key, title, ...extra })).identifier;
    const A = await mk("A", { cycle: "current", status: "Todo" });
    const B = await mk("B", { cycle: "current", status: "Done" });
    const C = await mk("C", { cycle: 2 });
    const D = await mk("D", {});
    const ids = async (cycle) => ((await call(client, "list_issues", { project: key, cycle, sort: "title" })).issues ?? []).map((i) => i.title).join("");
    check((await ids("current")) === "AB", `cycle=current → ${await ids("current")}`);
    check((await ids("none")) === "D", `cycle=none → ${await ids("none")}`);
    check((await ids(2)) === "C", `cycle=2 → ${await ids(2)}`);
    check((await ids("upcoming")) === "C", `cycle=upcoming → ${await ids("upcoming")}`);

    const list = await call(client, "list_cycles", { project: key });
    const cur = list.find?.((c) => c.number === 1);
    check(cur?.progress === "50%" && cur.issues.total === 2, `progresso do ciclo atual → ${cur?.progress} (${cur?.issues.completed}/${cur?.issues.total})`);

    await call(client, "update_issue", { identifier: A, cycle: null });
    const full = await call(client, "get_issue", { identifier: A });
    check(full.cycle === null && full.activity.some((a) => a.field === "cycle"), "tirar do ciclo registra no histórico");
    await call(client, "update_issue", { identifier: A, cycle: "current" });

    const r = await call(client, "rollover_cycle", { project: key, cycle: "current" });
    check(r.moved === 1 && r.to?.number === 2, `rollover move só as pendentes → ${r.moved} para #${r.to?.number}`);
    check((await ids(2)) === "AC" && (await ids(1)) === "B", `depois do rollover: #1=${await ids(1)} #2=${await ids(2)}`);

    const bad = await call(client, "update_issue", { identifier: D, cycle: 99 });
    check(!!bad.error, `ciclo inexistente → ${bad.error}`);
  } finally {
    await fetch(`${cfg.url}/api/projects/${key}`, { method: "DELETE", headers: { Authorization: `Bearer ${cfg.token}` } });
  }
}

/** PMB-6: escrita feita por uma IA via MCP precisa virar evento SSE em /api/events. */
async function realtimeCheck(client, me) {
  console.log("  — tempo real —");
  const ctrl = new AbortController();
  const res = await fetch(`${cfg.url}/api/events`, { headers: { Authorization: `Bearer ${cfg.token}` }, signal: ctrl.signal });
  check(res.headers.get("content-type")?.startsWith("text/event-stream"), `GET /api/events → ${res.status} ${res.headers.get("content-type")}`);
  const events = [];
  const reading = (async () => {
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += value;
        let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const chunk = buf.slice(0, i);
          buf = buf.slice(i + 2);
          if (/^event: /m.test(chunk)) continue;
          const data = chunk.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).join("");
          if (data) events.push(JSON.parse(data));
        }
      }
    } catch {
      /* abortado */
    }
  })();
  await new Promise((r) => setTimeout(r, 200));

  const created = await call(client, "create_issue", { project: "PMB", title: "[smoke] tempo real" });
  await call(client, "update_issue", { identifier: created.identifier, status: "In Progress" });
  await call(client, "add_comment", { identifier: created.identifier, body: "evento" });
  await call(client, "delete_issue", { identifier: created.identifier });
  await new Promise((r) => setTimeout(r, 400));
  ctrl.abort();
  await reading;

  const mine = events.filter((e) => e.identifier === created.identifier).map((e) => `${e.resource}:${e.action}`);
  check(
    JSON.stringify(mine) === JSON.stringify(["issues:created", "issues:updated", "comments:created", "issues:deleted"]),
    `eventos na ordem → ${mine.join(", ")}`,
  );
  check(events.every((e) => e.actor?.id === me.id && e.project === "PMB"), `autor e projeto nos eventos → ${me.name}, PMB`);
}

/** Filtros combinados, ordenação, prazo e visões salvas (PMB-2). Cria e remove seus próprios dados. */
async function filterChecks(client) {
  console.log("  — filtros —");
  const tag = `flt${Date.now().toString(36)}`; // label única isola os dados do teste
  const today = new Date().toISOString().slice(0, 10);
  const past = new Date(Date.now() - 3 * 86_400_000).toISOString().slice(0, 10);
  const specs = [
    { title: `${tag} A urgente atrasada`, priority: "urgent", status: "Todo", dueDate: past, assignee: "me" },
    { title: `${tag} B alta hoje`, priority: "high", status: "In Progress", dueDate: today },
    { title: `${tag} C sem prioridade`, priority: "none", status: "Todo", body: "palavra-secreta" },
    { title: `${tag} D baixa concluída`, priority: "low", status: "Done", dueDate: past, assignee: "me" },
  ];
  const ids = {};
  for (const s of specs) {
    const { body, ...rest } = s;
    const r = await call(client, "create_issue", { project: "PMB", labels: [tag], ...rest });
    ids[s.title.split(" ")[1]] = r.identifier;
    if (body) await call(client, "add_comment", { identifier: r.identifier, body });
  }
  const q = async (args) => (await call(client, "list_issues", { label: tag, ...args })).issues?.map((i) => i.title.split(" ")[1]) ?? [];
  const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  let r = await q({ status: ["Todo", "In Progress"], sort: "title" });
  check(eq(r, ["A", "B", "C"]), `status OU → ${r}`);
  r = await q({ priority: ["urgent", "high"], assignee: "me" });
  check(eq(r, ["A"]), `prioridade E responsável → ${r}`);
  r = await q({ sort: "priority" });
  check(eq(r, ["A", "B", "D", "C"]), `ordenar por prioridade (sem prioridade por último) → ${r}`);
  r = await q({ due: "overdue", sort: "title" });
  check(eq(r, ["A"]), `atrasadas (ignora concluídas) → ${r}`);
  r = await q({ due: "week" });
  check(eq(r, ["B"]), `próximos 7 dias → ${r}`);
  r = await q({ due: "none" });
  check(eq(r, ["C"]), `sem prazo → ${r}`);
  r = await q({ open: true, sort: "title" });
  check(eq(r, ["A", "B", "C"]), `ocultar concluídas → ${r}`);
  r = await q({ query: "palavra-secreta" });
  check(eq(r, ["C"]), `busca em comentários → ${r}`);
  r = (await call(client, "list_issues", { query: ids.B })).issues?.map((i) => i.identifier) ?? [];
  check(eq(r, [ids.B]), `busca por identificador → ${r}`);

  const view = await call(client, "create_view", { name: `${tag} urgentes`, project: "PMB", priority: ["urgent", "high"], sort: "priority" });
  check(!!view.id && view.url?.includes("view="), `create_view → ${view.name}`);
  const views = await call(client, "list_views", { project: "PMB" });
  check(views.some?.((v) => v.id === view.id && eq(v.filters.priority, ["urgent", "high"])), "list_views mostra a visão");
  r = await q({ view: `${tag} urgentes` });
  check(eq(r, ["A", "B"]), `list_issues(view) → ${r}`);
  r = await q({ view: view.id, priority: ["low"] });
  check(eq(r, ["D"]), `visão + filtro explícito sobrescreve → ${r}`);
  const bad = await call(client, "list_issues", { view: "não-existe-xyz" });
  check(!!bad.error, `visão inexistente → ${bad.error}`);

  // limpeza
  for (const id of Object.values(ids)) await call(client, "delete_issue", { identifier: id });
  const auth = { Authorization: `Bearer ${cfg.token}` };
  await fetch(`${cfg.url}/api/views/${view.id}`, { method: "DELETE", headers: auth });
  await deleteTestLabels((n) => n === tag);
}

/** Remove labels criadas pelos testes (create_issue cria labels novas automaticamente). */
async function deleteTestLabels(match) {
  const auth = { Authorization: `Bearer ${cfg.token}` };
  const { project } = await fetch(`${cfg.url}/api/projects/PMB`, { headers: auth }).then((r) => r.json());
  for (const l of project.labels.filter((l) => match(l.name))) {
    await fetch(`${cfg.url}/api/projects/PMB/labels/${l.id}`, { method: "DELETE", headers: auth });
  }
}

if (only !== "http") {
  await run("stdio", new StdioClientTransport({
      command: process.execPath,
      args: [serverPath, ...(profile ? ["--profile", profile] : [])],
      stderr: "inherit",
    }));
}
if (only !== "http") {
  // idioma: inglês por padrão; --lang pt-BR traduz descrições e mensagens (inclusive erros da API)
  console.log("\n[idioma]");
  for (const [lang, word, apiErr] of [
    [undefined, "Lists issues", "not found"],
    ["pt-BR", "Lista issues", "não encontrada"],
  ]) {
    const client = new Client({ name: "pmbr-smoke-lang", version: "0.0.0" });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [serverPath, ...(profile ? ["--profile", profile] : []), ...(lang ? ["--lang", lang] : [])],
        stderr: "ignore",
      }),
    );
    const { tools } = await client.listTools();
    const desc = tools.find((t) => t.name === "list_issues")?.description ?? "";
    check(desc.startsWith(word), `${lang ?? "padrão"}: descrição → "${desc.slice(0, 30)}…"`);
    const err = await call(client, "get_issue", { identifier: "PMB-999999" });
    check(err.error?.includes(apiErr), `${lang ?? "padrão"}: erro da API → ${err.error}`);
    await client.close();
  }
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

await deleteTestLabels((n) => /^flt[a-z0-9]+$/.test(n)); // sobras de execuções interrompidas
console.log(failures ? `\n${failures} falha(s)` : "\nTudo ok");
process.exit(failures ? 1 : 0);
