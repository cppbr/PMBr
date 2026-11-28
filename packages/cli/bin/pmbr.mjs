#!/usr/bin/env node
// PMBr CLI — sem dependências. Config em ~/.pmbr.json ou variáveis PMBR_URL / PMBR_TOKEN.
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

const CONFIG_PATH = join(homedir(), ".pmbr.json");
const PRIORITY = { none: 0, urgent: 1, urgente: 1, high: 2, alta: 2, medium: 3, media: 3, "média": 3, low: 4, baixa: 4 };
const PRIORITY_NAMES = ["—", "Urgente", "Alta", "Média", "Baixa"];

function readFile() {
  try {
    return JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
  } catch {
    return {};
  }
}

// --profile <nome> (ou PMBR_PROFILE) usa profiles.<nome> de ~/.pmbr.json — um token por IA/uso.
const PROFILE = (() => {
  const i = process.argv.indexOf("--profile");
  return i > -1 ? process.argv[i + 1] : process.env.PMBR_PROFILE;
})();

function loadConfig() {
  const file = readFile();
  const p = PROFILE ? (file.profiles?.[PROFILE] ?? {}) : file;
  return {
    url: process.env.PMBR_URL ?? p.url ?? file.url ?? "http://127.0.0.1:4000",
    token: process.env.PMBR_TOKEN ?? p.token,
  };
}

const cfg = loadConfig();

async function api(method, path, body) {
  if (!cfg.token) die("Sem token. Rode: pmbr login --token <token> [--url http://127.0.0.1:4000]");
  const res = await fetch(cfg.url.replace(/\/$/, "") + path, {
    method,
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }).catch((e) => die(`Não consegui conectar em ${cfg.url}: ${e.cause?.code ?? e.message}`));
  const data = await res.json().catch(() => ({}));
  if (!res.ok) die(`${res.status}: ${data.error ?? res.statusText}`);
  return data;
}

function die(msg) {
  console.error(`erro: ${msg}`);
  process.exit(1);
}

const pad = (s, n) => String(s ?? "").padEnd(n).slice(0, n);

function printIssues(issues) {
  if (!issues.length) return console.log("(nenhuma issue)");
  for (const i of issues) {
    console.log(
      `${pad(i.identifier, 9)} ${pad(i.status.name, 12)} ${pad(PRIORITY_NAMES[i.priority], 8)} ${pad(i.assignee?.name ?? "-", 12)} ${i.title}${
        i.labels.length ? `  [${i.labels.map((l) => l.name).join(", ")}]` : ""
      }`,
    );
  }
}

function issueBody(v) {
  const b = {};
  if (v.title) b.title = v.title;
  if (v.description !== undefined) b.description = v.description;
  if (v.status) b.status = v.status;
  if (v.priority !== undefined) {
    const p = PRIORITY[v.priority.toLowerCase()] ?? Number(v.priority);
    if (!(p >= 0 && p <= 4)) die("prioridade: none|urgent|high|medium|low ou 0-4");
    b.priority = p;
  }
  if (v.assignee !== undefined) b.assignee = v.assignee === "none" ? null : v.assignee;
  if (v.labels !== undefined) b.labels = v.labels ? v.labels.split(",").map((s) => s.trim()).filter(Boolean) : [];
  if (v.due !== undefined) b.dueDate = v.due === "none" ? null : v.due;
  return b;
}

const HELP = `PMBr CLI

Configuração:
  pmbr login --token <token> [--url <url>] [--profile nome]   salva em ~/.pmbr.json
  pmbr whoami
  --profile <nome> em qualquer comando usa o token daquele perfil (ex.: gemini, gpt)

Projetos:
  pmbr projects
  pmbr project show <KEY>
  pmbr project create <KEY> <nome> [--color #RRGGBB] [--description txt]

Issues:
  pmbr issues [--project KEY] [--status nome] [--assignee me|none|email] [--label x] [--q texto] [--open]
  pmbr issue show <PMB-1>
  pmbr issue create --project KEY --title "..." [--description] [--status] [--priority] [--assignee] [--labels a,b] [--due AAAA-MM-DD]
  pmbr issue update <PMB-1> [--title] [--description] [--status] [--priority] [--assignee] [--labels a,b] [--due]
  pmbr issue delete <PMB-1>
  pmbr comment <PMB-1> "texto"

Outros:
  pmbr api <GET|POST|PATCH|DELETE> <path> [json]   chamada crua
  Adicione --json em qualquer comando para saída JSON.

Prioridade: none | urgent | high | medium | low  (ou 0-4)`;

const { values: v, positionals: pos } = parseArgs({
  allowPositionals: true,
  options: {
    token: { type: "string" },
    url: { type: "string" },
    profile: { type: "string" },
    project: { type: "string", short: "p" },
    title: { type: "string", short: "t" },
    description: { type: "string", short: "d" },
    status: { type: "string", short: "s" },
    priority: { type: "string" },
    assignee: { type: "string", short: "a" },
    labels: { type: "string" },
    label: { type: "string" },
    due: { type: "string" },
    color: { type: "string" },
    q: { type: "string" },
    open: { type: "boolean" },
    json: { type: "boolean" },
    help: { type: "boolean", short: "h" },
  },
});

const out = (data, human) => (v.json ? console.log(JSON.stringify(data, null, 2)) : human(data));
const [cmd, sub, ...rest] = pos;

if (v.help || !cmd) {
  console.log(HELP);
  process.exit(0);
}

switch (cmd) {
  case "login": {
    if (!v.token) die("use: pmbr login --token <token> [--url <url>]");
    const conf = { url: v.url ?? cfg.url, token: v.token };
    cfg.url = conf.url;
    cfg.token = conf.token;
    const { user } = await api("GET", "/api/auth/me");
    const file = readFile();
    if (PROFILE) file.profiles = { ...file.profiles, [PROFILE]: conf };
    else Object.assign(file, conf);
    writeFileSync(CONFIG_PATH, JSON.stringify(file, null, 2));
    console.log(`ok: ${PROFILE ? `perfil "${PROFILE}" → ` : ""}${user.name} <${user.email}> em ${conf.url}`);
    break;
  }
  case "whoami": {
    const { user } = await api("GET", "/api/auth/me");
    out(user, (u) => console.log(`${u.name} <${u.email}> @ ${cfg.url}`));
    break;
  }
  case "projects": {
    const { projects } = await api("GET", "/api/projects");
    out(projects, (ps) => {
      if (!ps.length) return console.log("(nenhum projeto)");
      for (const p of ps) console.log(`${pad(p.key, 8)} ${pad(p.name, 30)} ${p.openIssueCount} abertas / ${p.issueCount} total`);
    });
    break;
  }
  case "project": {
    if (sub === "create") {
      const [key, ...nameParts] = rest;
      if (!key || !nameParts.length) die('use: pmbr project create <KEY> "<nome>"');
      const { project } = await api("POST", "/api/projects", {
        key,
        name: nameParts.join(" "),
        ...(v.color ? { color: v.color } : {}),
        ...(v.description ? { description: v.description } : {}),
      });
      out(project, (p) => console.log(`criado: ${p.key} — ${p.name}`));
    } else if (sub === "show") {
      const { project } = await api("GET", `/api/projects/${rest[0] ?? die("informe a KEY")}`);
      out(project, (p) => {
        console.log(`${p.key} — ${p.name}\n${p.description || ""}`);
        console.log(`Status: ${p.statuses.map((s) => s.name).join(" · ")}`);
        console.log(`Labels: ${p.labels.map((l) => l.name).join(", ") || "-"}`);
      });
    } else die("use: pmbr project <create|show>");
    break;
  }
  case "issues": {
    const qs = new URLSearchParams();
    if (v.project) qs.set("project", v.project);
    if (v.status) qs.set("status", v.status);
    if (v.assignee) qs.set("assignee", v.assignee);
    if (v.label) qs.set("label", v.label);
    if (v.q) qs.set("q", v.q);
    if (v.open) qs.set("statusType", "backlog,unstarted,started");
    const { issues } = await api("GET", `/api/issues?${qs}`);
    out(issues, printIssues);
    break;
  }
  case "issue": {
    if (sub === "create") {
      if (!v.project || !v.title) die('use: pmbr issue create --project KEY --title "..."');
      const { issue } = await api("POST", "/api/issues", { project: v.project, ...issueBody(v) });
      out(issue, (i) => console.log(`criada: ${i.identifier} — ${i.title}`));
    } else if (sub === "update") {
      const id = rest[0] ?? die("informe o identificador, ex.: PMB-1");
      const body = issueBody(v);
      if (!Object.keys(body).length) die("nada para atualizar");
      const { issue } = await api("PATCH", `/api/issues/${id}`, body);
      out(issue, (i) => console.log(`atualizada: ${i.identifier} — ${i.status.name} — ${i.title}`));
    } else if (sub === "show") {
      const id = rest[0] ?? die("informe o identificador, ex.: PMB-1");
      const [{ issue }, { comments }] = await Promise.all([
        api("GET", `/api/issues/${id}`),
        api("GET", `/api/issues/${id}/comments`),
      ]);
      out({ ...issue, comments }, (i) => {
        console.log(`${i.identifier}  ${i.title}`);
        console.log(
          `Status: ${i.status.name} | Prioridade: ${PRIORITY_NAMES[i.priority]} | Responsável: ${i.assignee?.name ?? "-"} | Prazo: ${i.dueDate?.slice(0, 10) ?? "-"}`,
        );
        if (i.labels.length) console.log(`Labels: ${i.labels.map((l) => l.name).join(", ")}`);
        if (i.description) console.log(`\n${i.description}`);
        if (comments.length) {
          console.log("\n--- comentários ---");
          for (const c of comments) console.log(`[${c.createdAt.slice(0, 16).replace("T", " ")}] ${c.author.name}: ${c.body}`);
        }
      });
    } else if (sub === "delete") {
      const id = rest[0] ?? die("informe o identificador");
      await api("DELETE", `/api/issues/${id}`);
      console.log(`excluída: ${id}`);
    } else die("use: pmbr issue <create|show|update|delete>");
    break;
  }
  case "comment": {
    const id = sub ?? die('use: pmbr comment <PMB-1> "texto"');
    const body = rest.join(" ") || die("texto vazio");
    const { comment } = await api("POST", `/api/issues/${id}/comments`, { body });
    out(comment, () => console.log(`comentário adicionado em ${id}`));
    break;
  }
  case "api": {
    const method = (sub ?? "GET").toUpperCase();
    const path = rest[0] ?? die("use: pmbr api GET /api/projects");
    console.log(JSON.stringify(await api(method, path, rest[1] ? JSON.parse(rest[1]) : undefined), null, 2));
    break;
  }
  default:
    die(`comando desconhecido: ${cmd}. Use pmbr --help`);
}
