#!/usr/bin/env node
// PMBr CLI — sem dependências. Config em ~/.pmbr.json ou variáveis PMBR_URL / PMBR_TOKEN.
// Textos em inglês por padrão; pt-BR com --lang pt-BR, PMBR_LANG ou "pmbr lang pt-BR".
import { readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";

const CONFIG_PATH = join(homedir(), ".pmbr.json");
const PRIORITY = { none: 0, urgent: 1, urgente: 1, high: 2, alta: 2, medium: 3, media: 3, "média": 3, low: 4, baixa: 4 };

function readFile() {
  try {
    return JSON.parse(readFileSync(CONFIG_PATH, "utf8"));
  } catch {
    return {};
  }
}

const argValue = (flag) => {
  const i = process.argv.indexOf(flag);
  return i > -1 ? process.argv[i + 1] : undefined;
};

// --profile <nome> (ou PMBR_PROFILE) usa profiles.<nome> de ~/.pmbr.json — um token por IA/uso.
const PROFILE = argValue("--profile") ?? process.env.PMBR_PROFILE;
const normalizeLang = (l) => (/^pt/i.test(String(l ?? "")) ? "pt-BR" : "en");

function loadConfig() {
  const file = readFile();
  const p = PROFILE ? (file.profiles?.[PROFILE] ?? {}) : file;
  return {
    url: process.env.PMBR_URL ?? p.url ?? file.url ?? "http://127.0.0.1:4000",
    token: process.env.PMBR_TOKEN ?? p.token,
    lang: normalizeLang(argValue("--lang") ?? process.env.PMBR_LANG ?? p.lang ?? file.lang),
  };
}

const cfg = loadConfig();
/** L("English", "Português") */
const L = (en, pt) => (cfg.lang === "pt-BR" ? pt : en);
const PRIORITY_NAMES = ["—", L("Urgent", "Urgente"), L("High", "Alta"), L("Medium", "Média"), L("Low", "Baixa")];

async function api(method, path, body) {
  if (!cfg.token) die(L("No token. Run: pmbr login --token <token> [--url http://127.0.0.1:4000]", "Sem token. Rode: pmbr login --token <token> [--url http://127.0.0.1:4000]"));
  const res = await fetch(cfg.url.replace(/\/$/, "") + path, {
    method,
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Accept-Language": cfg.lang,
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }).catch((e) => die(L(`Could not connect to ${cfg.url}: `, `Não consegui conectar em ${cfg.url}: `) + (e.cause?.code ?? e.message)));
  const data = await res.json().catch(() => ({}));
  if (!res.ok) die(`${res.status}: ${data.error ?? res.statusText}`);
  return data;
}

function die(msg) {
  console.error(`${L("error", "erro")}: ${msg}`);
  process.exit(1);
}

const pad = (s, n) => String(s ?? "").padEnd(n).slice(0, n);

function printIssues(issues) {
  if (!issues.length) return console.log(L("(no issues)", "(nenhuma issue)"));
  for (const i of issues) {
    console.log(
      `${pad(i.identifier, 9)} ${pad(i.status.name, 12)} ${pad(PRIORITY_NAMES[i.priority], 8)} ${pad(i.assignee?.name ?? "-", 12)} ${i.title}${
        i.labels.length ? `  [${i.labels.map((l) => l.name).join(", ")}]` : ""
      }`,
    );
  }
}

// --from-file nota.md: só o texto vai para a API (o arquivo não é enviado nem guardado)
const MAX_MD_BYTES = 200 * 1024;
function readMarkdown(path) {
  let buf;
  try {
    buf = readFileSync(path);
  } catch (e) {
    die(L(`could not read ${path}: ${e.message}`, `não consegui ler ${path}: ${e.message}`));
  }
  if (buf.length > MAX_MD_BYTES) die(L(`file too large (max. ${MAX_MD_BYTES / 1024} KB)`, `arquivo grande demais (máx. ${MAX_MD_BYTES / 1024} KB)`));
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    die(L("the file is not UTF-8 text", "o arquivo não é texto UTF-8"));
  }
  if (text.includes("\0")) die(L("the file is not text", "o arquivo não é texto"));
  return text.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
}

/** Primeiro "# Título" (no início do arquivo) vira título; o resto, a descrição. */
function splitTitle(md) {
  const m = /^\s*#[ \t]+(.+?)[ \t#]*(?:\n|$)/.exec(md);
  return m ? { title: m[1].trim(), body: md.slice(m[0].length).trim() } : { title: null, body: md.trim() };
}

const badPriority = () => die(L("priority: none|urgent|high|medium|low or 0-4", "prioridade: none|urgent|high|medium|low ou 0-4"));

function issueBody(v) {
  const b = {};
  if (v.title) b.title = v.title;
  if (v.description !== undefined) b.description = v.description;
  if (v.status) b.status = v.status;
  if (v.priority !== undefined) {
    const p = PRIORITY[v.priority.toLowerCase()] ?? Number(v.priority);
    if (!(p >= 0 && p <= 4)) badPriority();
    b.priority = p;
  }
  if (v.assignee !== undefined) b.assignee = v.assignee === "none" ? null : v.assignee;
  if (v.labels !== undefined) b.labels = v.labels ? v.labels.split(",").map((s) => s.trim()).filter(Boolean) : [];
  if (v.due !== undefined) b.dueDate = v.due === "none" ? null : v.due;
  if (v.cycle !== undefined) b.cycle = v.cycle === "none" ? null : v.cycle;
  return b;
}

/** Flags de filtro → query string da API. Listas separadas por vírgula = OU. */
function filterQuery(v) {
  const qs = new URLSearchParams();
  if (v.project) qs.set("project", v.project);
  if (v.view) qs.set("view", v.view);
  if (v.status) qs.set("status", v.status);
  if (v.assignee) qs.set("assignee", v.assignee);
  if (v.label) qs.set("label", v.label);
  if (v.priority) {
    const ps = v.priority.split(",").map((p) => PRIORITY[p.trim().toLowerCase()] ?? Number(p));
    if (ps.some((p) => !(p >= 0 && p <= 4))) badPriority();
    qs.set("priority", ps.join(","));
  }
  if (v.q) qs.set("q", v.q);
  if (v.due) qs.set("due", v.due);
  if (v.cycle) qs.set("cycle", v.cycle);
  if (v.sort) qs.set("sort", v.sort);
  if (v.open) qs.set("hideDone", "true");
  return qs;
}

const HELP = L(
  `PMBr CLI

Setup:
  pmbr login --token <token> [--url <url>] [--profile name]   saves to ~/.pmbr.json
  pmbr whoami
  pmbr lang <en|pt-BR>          CLI language (saved to ~/.pmbr.json; or --lang / PMBR_LANG)
  --profile <name> on any command uses that profile's token (e.g. gemini, gpt)

Projects:
  pmbr projects
  pmbr project show <KEY>
  pmbr project create <KEY> <name> [--color #RRGGBB] [--description txt]

Issues:
  pmbr issues [--project KEY] [--status a,b] [--assignee me,none,email] [--label a,b] [--priority urgent,high]
              [--due overdue|week|none|any] [--q text] [--open] [--sort priority|updated|created|due|title]
              [--view "view name"]        (comma lists = OR; different fields = AND)
              [--cycle current|upcoming|none|N]
  pmbr issue show <PMB-1>
  pmbr issue create --project KEY --title "..." [--description] [--status] [--priority] [--assignee] [--labels a,b] [--due YYYY-MM-DD]
  pmbr issue update <PMB-1> [--title] [--description] [--status] [--priority] [--assignee] [--labels a,b] [--due]
  --from-file note.md   (issue create/update, comment) uses the .md text as description/comment;
                        on create without --title, the first "# Title" becomes the title
  pmbr issue delete <PMB-1>
  pmbr comment <PMB-1> "text"
  (issue create/update accept --cycle current|upcoming|N|none)

Views:
  pmbr views [--project KEY]
  pmbr view create "<name>" [--project KEY] [same filters as issues]

Cycles (sprints):
  pmbr cycles --project KEY
  pmbr cycle create --project KEY [--name "..."] [--start YYYY-MM-DD] [--end YYYY-MM-DD] [--weeks 2]
  pmbr cycle rollover --project KEY <N|current>   moves unfinished issues to the next cycle

Other:
  pmbr api <GET|POST|PATCH|DELETE> <path> [json]   raw call
  Add --json to any command for JSON output.

Priority: none | urgent | high | medium | low  (or 0-4)`,
  `PMBr CLI

Configuração:
  pmbr login --token <token> [--url <url>] [--profile nome]   salva em ~/.pmbr.json
  pmbr whoami
  pmbr lang <en|pt-BR>          idioma da CLI (salvo em ~/.pmbr.json; ou --lang / PMBR_LANG)
  --profile <nome> em qualquer comando usa o token daquele perfil (ex.: gemini, gpt)

Projetos:
  pmbr projects
  pmbr project show <KEY>
  pmbr project create <KEY> <nome> [--color #RRGGBB] [--description txt]

Issues:
  pmbr issues [--project KEY] [--status a,b] [--assignee me,none,email] [--label a,b] [--priority urgent,high]
              [--due overdue|week|none|any] [--q texto] [--open] [--sort priority|updated|created|due|title]
              [--view "nome da visão"]        (listas com vírgula = OU; campos diferentes = E)
              [--cycle current|upcoming|none|N]
  pmbr issue show <PMB-1>
  pmbr issue create --project KEY --title "..." [--description] [--status] [--priority] [--assignee] [--labels a,b] [--due AAAA-MM-DD]
  pmbr issue update <PMB-1> [--title] [--description] [--status] [--priority] [--assignee] [--labels a,b] [--due]
  --from-file nota.md   (issue create/update, comment) usa o texto do .md como descrição/comentário;
                        no create sem --title, o primeiro "# Título" vira o título
  pmbr issue delete <PMB-1>
  pmbr comment <PMB-1> "texto"
  (issue create/update aceitam --cycle current|upcoming|N|none)

Visões:
  pmbr views [--project KEY]
  pmbr view create "<nome>" [--project KEY] [mesmos filtros de issues]

Ciclos (sprints):
  pmbr cycles --project KEY
  pmbr cycle create --project KEY [--name "..."] [--start AAAA-MM-DD] [--end AAAA-MM-DD] [--weeks 2]
  pmbr cycle rollover --project KEY <N|current>   move pendentes para o próximo ciclo

Outros:
  pmbr api <GET|POST|PATCH|DELETE> <path> [json]   chamada crua
  Adicione --json em qualquer comando para saída JSON.

Prioridade: none | urgent | high | medium | low  (ou 0-4)`,
);

const { values: v, positionals: pos } = parseArgs({
  allowPositionals: true,
  options: {
    token: { type: "string" },
    url: { type: "string" },
    profile: { type: "string" },
    lang: { type: "string" },
    project: { type: "string", short: "p" },
    title: { type: "string", short: "t" },
    description: { type: "string", short: "d" },
    "from-file": { type: "string", short: "f" },
    status: { type: "string", short: "s" },
    priority: { type: "string" },
    assignee: { type: "string", short: "a" },
    labels: { type: "string" },
    label: { type: "string" },
    due: { type: "string" },
    sort: { type: "string" },
    view: { type: "string" },
    cycle: { type: "string" },
    name: { type: "string" },
    start: { type: "string" },
    end: { type: "string" },
    weeks: { type: "string" },
    color: { type: "string" },
    q: { type: "string" },
    open: { type: "boolean" },
    json: { type: "boolean" },
    help: { type: "boolean", short: "h" },
  },
});

const out = (data, human) => (v.json ? console.log(JSON.stringify(data, null, 2)) : human(data));
const [cmd, sub, ...rest] = pos;
const needId = () => die(L("give the identifier, e.g. PMB-1", "informe o identificador, ex.: PMB-1"));

if (v.help || !cmd) {
  console.log(HELP);
  process.exit(0);
}

switch (cmd) {
  case "login": {
    if (!v.token) die(L("usage", "use") + ": pmbr login --token <token> [--url <url>]");
    const conf = { url: v.url ?? cfg.url, token: v.token };
    cfg.url = conf.url;
    cfg.token = conf.token;
    const { user } = await api("GET", "/api/auth/me");
    const file = readFile();
    if (PROFILE) file.profiles = { ...file.profiles, [PROFILE]: { ...file.profiles?.[PROFILE], ...conf } };
    else Object.assign(file, conf);
    writeFileSync(CONFIG_PATH, JSON.stringify(file, null, 2));
    const prof = PROFILE ? L(`profile "${PROFILE}" → `, `perfil "${PROFILE}" → `) : "";
    console.log(`ok: ${prof}${user.name} <${user.email}> ${L("at", "em")} ${conf.url}`);
    break;
  }
  case "lang": {
    if (!sub) {
      console.log(cfg.lang);
      break;
    }
    const lang = normalizeLang(sub);
    const file = readFile();
    if (PROFILE) file.profiles = { ...file.profiles, [PROFILE]: { ...file.profiles?.[PROFILE], lang } };
    else file.lang = lang;
    writeFileSync(CONFIG_PATH, JSON.stringify(file, null, 2));
    cfg.lang = lang;
    console.log(L(`language: ${lang}`, `idioma: ${lang}`));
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
      if (!ps.length) return console.log(L("(no projects)", "(nenhum projeto)"));
      for (const p of ps)
        console.log(`${pad(p.key, 8)} ${pad(p.name, 30)} ${p.openIssueCount} ${L("open", "abertas")} / ${p.issueCount} total`);
    });
    break;
  }
  case "project": {
    if (sub === "create") {
      const [key, ...nameParts] = rest;
      if (!key || !nameParts.length) die(L('usage: pmbr project create <KEY> "<name>"', 'use: pmbr project create <KEY> "<nome>"'));
      const { project } = await api("POST", "/api/projects", {
        key,
        name: nameParts.join(" "),
        ...(v.color ? { color: v.color } : {}),
        ...(v.description ? { description: v.description } : {}),
      });
      out(project, (p) => console.log(`${L("created", "criado")}: ${p.key} — ${p.name}`));
    } else if (sub === "show") {
      const { project } = await api("GET", `/api/projects/${rest[0] ?? die(L("give the KEY", "informe a KEY"))}`);
      out(project, (p) => {
        console.log(`${p.key} — ${p.name}\n${p.description || ""}`);
        console.log(`Status: ${p.statuses.map((s) => s.name).join(" · ")}`);
        console.log(`Labels: ${p.labels.map((l) => l.name).join(", ") || "-"}`);
      });
    } else die(L("usage", "use") + ": pmbr project <create|show>");
    break;
  }
  case "issues": {
    const { issues } = await api("GET", `/api/issues?${filterQuery(v)}`);
    out(issues, printIssues);
    break;
  }
  case "views": {
    const { views } = await api("GET", v.project ? `/api/views?project=${v.project}` : "/api/views");
    out(views, (vs) => {
      if (!vs.length) return console.log(L("(no views)", "(nenhuma visão)"));
      for (const x of vs) {
        const f = Object.entries(x.filters)
          .filter(([k]) => k !== "project")
          .map(([k, val]) => `${k}=${Array.isArray(val) ? val.join(",") : val}`)
          .join(" ");
        console.log(`${pad(x.project?.key ?? "global", 8)} ${pad(x.name, 28)} ${f}`);
      }
    });
    break;
  }
  case "cycles": {
    if (!v.project) die(L("usage", "use") + ": pmbr cycles --project KEY");
    const { cycles } = await api("GET", `/api/projects/${v.project}/cycles`);
    out(cycles, (cs) => {
      if (!cs.length) return console.log(L("(no cycles)", "(nenhum ciclo)"));
      const label = {
        current: L("CURRENT", "ATUAL"),
        upcoming: L("upcoming", "próximo"),
        completed: L("completed", "concluído"),
      };
      for (const c of cs)
        console.log(
          `${pad(`#${c.number}`, 5)} ${pad(c.displayName, 22)} ${c.startsAt} → ${c.endsAt}  ${pad(label[c.status], 10)} ${pad(`${c.progress}%`, 5)} ${c.issues.completed}/${c.issues.total - c.issues.canceled} ${L("done", "concluídas")}`,
        );
    });
    break;
  }
  case "cycle": {
    if (!v.project) die(L("give --project KEY", "informe --project KEY"));
    if (sub === "create") {
      const body = {};
      if (v.name) body.name = v.name;
      if (v.start) body.startsAt = v.start;
      if (v.end) body.endsAt = v.end;
      if (v.weeks) body.weeks = Number(v.weeks);
      const { cycle } = await api("POST", `/api/projects/${v.project}/cycles`, body);
      out(cycle, (c) => console.log(`${L("created", "criado")}: ${c.displayName} (${c.startsAt} → ${c.endsAt}, ${c.status})`));
    } else if (sub === "rollover") {
      const ref = rest[0] ?? die(L("usage", "use") + ": pmbr cycle rollover --project KEY <N|current>");
      const { cycles } = await api("GET", `/api/projects/${v.project}/cycles`);
      const c =
        ref === "current" ? cycles.find((x) => x.status === "current") : cycles.find((x) => String(x.number) === ref || x.id === ref);
      if (!c) die(L(`cycle ${ref} not found`, `ciclo ${ref} não encontrado`));
      const r = await api("POST", `/api/cycles/${c.id}/rollover`, {});
      out(r, (x) => console.log(`${x.moved} ${L("issue(s) from", "issue(s) de")} ${c.displayName} → ${x.to.displayName}`));
    } else die(L("usage", "use") + ": pmbr cycle <create|rollover>");
    break;
  }
  case "view": {
    if (sub !== "create" || !rest.length)
      die(L('usage: pmbr view create "<name>" [--project KEY] [filters…]', 'use: pmbr view create "<nome>" [--project KEY] [filtros…]'));
    const qs = filterQuery(v);
    const filters = {};
    for (const k of ["status", "assignee", "label"]) if (qs.get(k)) filters[k] = qs.get(k).split(",");
    if (qs.get("priority")) filters.priority = qs.get("priority").split(",").map(Number);
    if (qs.get("q")) filters.q = qs.get("q");
    if (qs.get("due")) filters.due = qs.get("due");
    if (qs.get("sort")) filters.sort = qs.get("sort");
    if (qs.get("cycle")) filters.cycle = qs.get("cycle");
    if (qs.get("hideDone")) filters.hideDone = true;
    const { view } = await api("POST", "/api/views", { name: rest.join(" "), project: v.project ?? null, filters });
    out(view, (x) => console.log(`${L("view created", "visão criada")}: ${x.name} (${x.project?.key ?? "global"})`));
    break;
  }
  case "issue": {
    if (sub === "create") {
      if (v["from-file"]) {
        const md = readMarkdown(v["from-file"]);
        if (v.title) v.description = md.trim();
        else ({ title: v.title, body: v.description } = splitTitle(md));
      }
      if (!v.project || !v.title)
        die(
          L(
            'usage: pmbr issue create --project KEY --title "..." (or --from-file note.md with a "# Title")',
            'use: pmbr issue create --project KEY --title "..." (ou --from-file nota.md com "# Título")',
          ),
        );
      const { issue } = await api("POST", "/api/issues", { project: v.project, ...issueBody(v) });
      out(issue, (i) => console.log(`${L("created", "criada")}: ${i.identifier} — ${i.title}`));
    } else if (sub === "update") {
      const id = rest[0] ?? needId();
      if (v["from-file"]) v.description = readMarkdown(v["from-file"]).trim();
      const body = issueBody(v);
      if (!Object.keys(body).length) die(L("nothing to update", "nada para atualizar"));
      const { issue } = await api("PATCH", `/api/issues/${id}`, body);
      out(issue, (i) => console.log(`${L("updated", "atualizada")}: ${i.identifier} — ${i.status.name} — ${i.title}`));
    } else if (sub === "show") {
      const id = rest[0] ?? needId();
      const [{ issue }, { comments }] = await Promise.all([api("GET", `/api/issues/${id}`), api("GET", `/api/issues/${id}/comments`)]);
      out({ ...issue, comments }, (i) => {
        console.log(`${i.identifier}  ${i.title}`);
        console.log(
          [
            `Status: ${i.status.name}`,
            `${L("Priority", "Prioridade")}: ${PRIORITY_NAMES[i.priority]}`,
            `${L("Assignee", "Responsável")}: ${i.assignee?.name ?? "-"}`,
            `${L("Due", "Prazo")}: ${i.dueDate?.slice(0, 10) ?? "-"}`,
            `${L("Cycle", "Ciclo")}: ${i.cycle?.name ?? "-"}`,
          ].join(" | "),
        );
        if (i.labels.length) console.log(`Labels: ${i.labels.map((l) => l.name).join(", ")}`);
        if (i.description) console.log(`\n${i.description}`);
        if (comments.length) {
          console.log(`\n--- ${L("comments", "comentários")} ---`);
          for (const c of comments) console.log(`[${c.createdAt.slice(0, 16).replace("T", " ")}] ${c.author.name}: ${c.body}`);
        }
      });
    } else if (sub === "delete") {
      const id = rest[0] ?? needId();
      await api("DELETE", `/api/issues/${id}`);
      console.log(`${L("deleted", "excluída")}: ${id}`);
    } else die(L("usage", "use") + ": pmbr issue <create|show|update|delete>");
    break;
  }
  case "comment": {
    const id = sub ?? die(L('usage: pmbr comment <PMB-1> "text"  (or --from-file note.md)', 'use: pmbr comment <PMB-1> "texto"  (ou --from-file nota.md)'));
    const body = (v["from-file"] ? readMarkdown(v["from-file"]).trim() : rest.join(" ")) || die(L("empty text", "texto vazio"));
    const { comment } = await api("POST", `/api/issues/${id}/comments`, { body });
    out(comment, () => console.log(L(`comment added to ${id}`, `comentário adicionado em ${id}`)));
    break;
  }
  case "api": {
    const method = (sub ?? "GET").toUpperCase();
    const path = rest[0] ?? die(L("usage", "use") + ": pmbr api GET /api/projects");
    console.log(JSON.stringify(await api(method, path, rest[1] ? JSON.parse(rest[1]) : undefined), null, 2));
    break;
  }
  default:
    die(L(`unknown command: ${cmd}. Use pmbr --help`, `comando desconhecido: ${cmd}. Use pmbr --help`));
}
