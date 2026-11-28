import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

export const VERSION = "0.1.0";

const PRIORITY_NAMES = ["none", "urgent", "high", "medium", "low"];
const priorityInput = z
  .enum(["none", "urgent", "high", "medium", "low"])
  .describe("Prioridade: none, urgent, high, medium ou low");
const toPriority = (p) => (p === undefined ? undefined : PRIORITY_NAMES.indexOf(p));

const INSTRUCTIONS = `PMBr é o gerenciador de projetos (estilo Linear) do usuário.
- Projetos têm uma chave curta (ex.: PMB). Issues são identificadas por "<CHAVE>-<número>" (ex.: PMB-12).
- Status padrão: Backlog, Todo, In Progress, In Review, Done, Canceled. Use get_project para ver os status/labels reais.
- Prioridade: none, urgent, high, medium, low.
- Ciclos (sprints): list_cycles mostra o atual/próximos; issues entram num ciclo com cycle: "current" | número; rollover_cycle move as pendentes ao fim.
- list_issues combina filtros (listas = OU dentro do campo, E entre campos), prazo (overdue/week), ordenação e visões salvas (list_views).
- assignee aceita "me" (você), um e-mail ou null para remover. list_users mostra quem existe.
- Antes de começar a trabalhar numa issue, mova para "In Progress"; ao terminar, "Done" e comente o que foi feito.
- Sempre cite issues pelo identificador e inclua o link (campo url).`;

/** Formato enxuto de issue, pensado para LLMs. */
function slimIssue(i, webUrl, full = false) {
  return {
    identifier: i.identifier,
    title: i.title,
    project: i.project.key,
    status: i.status.name,
    statusType: i.status.type,
    priority: PRIORITY_NAMES[i.priority],
    assignee: i.assignee ? { name: i.assignee.name, email: i.assignee.email } : null,
    labels: i.labels.map((l) => l.name),
    dueDate: i.dueDate?.slice(0, 10) ?? null,
    cycle: i.cycle ? i.cycle.name : null,
    commentCount: i.commentCount,
    updatedAt: i.updatedAt,
    url: `${webUrl}/issue/${i.identifier}`,
    ...(full ? { description: i.description, creator: i.creator.name, createdAt: i.createdAt } : {}),
  };
}

const ok = (data) => ({
  content: [{ type: "text", text: typeof data === "string" ? data : JSON.stringify(data, null, 2) }],
});

/** Envolve o handler para que erros virem resultado isError (o modelo vê a mensagem e pode corrigir). */
const safe = (fn) => async (args) => {
  try {
    return await fn(args ?? {});
  } catch (e) {
    return { isError: true, content: [{ type: "text", text: `Erro: ${e.message}` }] };
  }
};

const READ = { readOnlyHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

/**
 * Cria uma instância do servidor MCP ligada a um cliente da API (já autenticado).
 * @param {(method: string, path: string, body?: unknown) => Promise<any>} api
 * @param {{ webUrl: string }} opts
 */
export function buildServer(api, { webUrl }) {
  const server = new McpServer({ name: "pmbr", title: "PMBr", version: VERSION }, { instructions: INSTRUCTIONS });
  const slim = (i, full) => slimIssue(i, webUrl, full);

  server.registerTool(
    "whoami",
    { title: "Quem sou eu", description: "Retorna o usuário do PMBr ligado a este token.", annotations: READ },
    safe(async () => ok((await api("GET", "/api/auth/me")).user)),
  );

  server.registerTool(
    "list_users",
    { title: "Listar usuários", description: "Lista os usuários (para atribuir issues).", annotations: READ },
    safe(async () => ok((await api("GET", "/api/users")).users)),
  );

  server.registerTool(
    "list_projects",
    {
      title: "Listar projetos",
      description: "Lista os projetos com chave, nome e contagem de issues abertas/total.",
      annotations: READ,
    },
    safe(async () => {
      const { projects } = await api("GET", "/api/projects");
      return ok(
        projects.map((p) => ({
          key: p.key,
          name: p.name,
          description: p.description,
          openIssues: p.openIssueCount,
          totalIssues: p.issueCount,
          url: `${webUrl}/p/${p.key}`,
        })),
      );
    }),
  );

  server.registerTool(
    "get_project",
    {
      title: "Detalhes do projeto",
      description: "Retorna um projeto com seus status (em ordem) e labels disponíveis.",
      inputSchema: { key: z.string().describe("Chave do projeto, ex.: PMB") },
      annotations: READ,
    },
    safe(async ({ key }) => {
      const { project: p } = await api("GET", `/api/projects/${encodeURIComponent(key)}`);
      return ok({
        key: p.key,
        name: p.name,
        description: p.description,
        statuses: p.statuses.map((s) => ({ name: s.name, type: s.type })),
        labels: p.labels.map((l) => l.name),
        url: `${webUrl}/p/${p.key}`,
      });
    }),
  );

  server.registerTool(
    "create_project",
    {
      title: "Criar projeto",
      description: "Cria um projeto novo com os status padrão.",
      inputSchema: {
        key: z.string().describe("Chave curta, 2–10 letras/números começando com letra (ex.: APP)"),
        name: z.string().describe("Nome do projeto"),
        description: z.string().optional(),
        color: z.string().optional().describe("Cor #RRGGBB"),
      },
      annotations: WRITE,
    },
    safe(async (args) => {
      const { project } = await api("POST", "/api/projects", args);
      return ok({ key: project.key, name: project.name, url: `${webUrl}/p/${project.key}` });
    }),
  );

  // Listas: OU dentro do campo, E entre campos (como no Linear). Aceita string única ou lista.
  const many = (inner) => z.union([inner, z.array(inner)]).optional();
  const arr = (v) => (v === undefined ? undefined : Array.isArray(v) ? v : [v]);
  const sortInput = z
    .enum(["manual", "priority", "updated", "created", "due", "title"])
    .describe("Ordenação: manual (padrão), priority, updated, created, due ou title");
  const dueInput = z.enum(["overdue", "week", "none", "any"]).describe("Prazo: overdue (atrasadas), week (próx. 7 dias), none, any");

  /** Converte argumentos de filtro do MCP para a query string da API. */
  function filterQuery(a) {
    const qs = new URLSearchParams();
    if (a.project) qs.set("project", a.project);
    if (a.view) qs.set("view", a.view);
    const lists = { status: arr(a.status), assignee: arr(a.assignee), label: arr(a.label) };
    for (const [k, v] of Object.entries(lists)) if (v?.length) qs.set(k, v.join(","));
    const pr = arr(a.priority);
    if (pr?.length) qs.set("priority", pr.map(toPriority).join(","));
    if (a.query) qs.set("q", a.query);
    if (a.due) qs.set("due", a.due);
    if (a.cycle !== undefined) qs.set("cycle", String(a.cycle));
    if (a.sort) qs.set("sort", a.sort);
    if (a.open) qs.set("hideDone", "true");
    return qs;
  }

  const filterFields = {
    project: z.string().optional().describe("Chave do projeto, ex.: PMB"),
    status: many(z.string()).describe('Nome(s) de status, ex.: ["Todo", "In Progress"]'),
    assignee: many(z.string()).describe('"me", "none" e/ou e-mails'),
    label: many(z.string()).describe("Label(s) — basta ter uma delas"),
    priority: many(priorityInput),
    query: z.string().optional().describe("Busca em título, descrição e comentários; aceita identificador (PMB-12)"),
    due: dueInput.optional(),
    cycle: z
      .union([z.string(), z.number()])
      .optional()
      .describe('Ciclo: "current" (atual), "upcoming", "none" (sem ciclo) ou número do ciclo (use com project)'),
    open: z.boolean().optional().describe("true = oculta concluídas/canceladas"),
  };

  server.registerTool(
    "list_issues",
    {
      title: "Listar issues",
      description:
        "Lista issues com filtros combináveis. Sem filtros, retorna issues de todos os projetos. " +
        "Pode partir de uma visão salva (view) e sobrescrever campos.",
      inputSchema: {
        ...filterFields,
        view: z.string().optional().describe("Nome ou id de visão salva (veja list_views)"),
        sort: sortInput.optional(),
        limit: z.number().int().min(1).max(200).optional().describe("Máximo de resultados (padrão 50)"),
      },
      annotations: READ,
    },
    safe(async ({ limit = 50, ...a }) => {
      const qs = filterQuery(a);
      qs.set("limit", String(limit));
      const { issues } = await api("GET", `/api/issues?${qs}`);
      return ok({ count: issues.length, issues: issues.map((i) => slim(i)) });
    }),
  );

  const describeFilters = (f) =>
    Object.fromEntries(
      Object.entries(f).map(([k, v]) => [k, k === "priority" ? v.map((p) => PRIORITY_NAMES[p]) : v]),
    );

  server.registerTool(
    "list_views",
    {
      title: "Listar visões salvas",
      description: "Lista visões salvas (filtros com nome). Use o nome em list_issues(view=...).",
      inputSchema: { project: z.string().optional().describe("Chave do projeto; omita para todas") },
      annotations: READ,
    },
    safe(async ({ project }) => {
      const { views } = await api("GET", project ? `/api/views?project=${encodeURIComponent(project)}` : "/api/views");
      return ok(
        views.map((v) => ({
          id: v.id,
          name: v.name,
          project: v.project?.key ?? null,
          filters: describeFilters(v.filters),
        })),
      );
    }),
  );

  server.registerTool(
    "create_view",
    {
      title: "Salvar visão",
      description: "Salva um conjunto de filtros com nome, visível para todos (aba no projeto, ou global se sem projeto).",
      inputSchema: { name: z.string(), ...filterFields, sort: sortInput.optional() },
      annotations: WRITE,
    },
    safe(async ({ name, project, ...a }) => {
      const filters = {};
      for (const k of ["status", "assignee", "label"]) if (arr(a[k])?.length) filters[k] = arr(a[k]);
      if (arr(a.priority)?.length) filters.priority = arr(a.priority).map(toPriority);
      if (a.query) filters.q = a.query;
      if (a.due) filters.due = a.due;
      if (a.cycle !== undefined) filters.cycle = String(a.cycle);
      if (a.sort) filters.sort = a.sort;
      if (a.open) filters.hideDone = true;
      const { view } = await api("POST", "/api/views", { name, project: project ?? null, filters });
      const qs = new URLSearchParams([...filterQuery({ ...a }).entries(), ["view", view.id]]);
      return ok({
        id: view.id,
        name: view.name,
        project: view.project?.key ?? null,
        url: view.project ? `${webUrl}/p/${view.project.key}?${qs}` : `${webUrl}/issues?${qs}`,
      });
    }),
  );

  server.registerTool(
    "get_issue",
    {
      title: "Ver issue",
      description: "Retorna uma issue completa (descrição, comentários e histórico).",
      inputSchema: { identifier: z.string().describe("Ex.: PMB-12") },
      annotations: READ,
    },
    safe(async ({ identifier }) => {
      const id = encodeURIComponent(identifier);
      const [{ issue }, { comments }, { activity }] = await Promise.all([
        api("GET", `/api/issues/${id}`),
        api("GET", `/api/issues/${id}/comments`),
        api("GET", `/api/issues/${id}/activity`),
      ]);
      return ok({
        ...slim(issue, true),
        comments: comments.map((c) => ({ author: c.author.name, at: c.createdAt, body: c.body })),
        activity: activity.map((a) => ({
          actor: a.actor.name,
          at: a.createdAt,
          action: a.action,
          ...(a.field ? { field: a.field, from: a.fromValue, to: a.toValue } : {}),
        })),
      });
    }),
  );

  const issueFields = {
    description: z
      .string()
      .max(100_000)
      .optional()
      .describe("Markdown (GFM). Para importar um arquivo .md, leia o arquivo e passe o texto aqui — o PMBr guarda só o texto."),
    status: z.string().optional().describe('Nome do status, ex.: "Todo"'),
    priority: priorityInput.optional(),
    assignee: z.string().nullable().optional().describe('"me", e-mail, ou null para remover'),
    labels: z.array(z.string()).optional().describe("Lista completa de labels (substitui as atuais; cria as novas)"),
    dueDate: z.string().nullable().optional().describe("AAAA-MM-DD ou null"),
    cycle: z
      .union([z.string(), z.number()])
      .nullable()
      .optional()
      .describe('Ciclo: "current", "upcoming", número do ciclo, id, ou null para tirar do ciclo'),
  };

  server.registerTool(
    "create_issue",
    {
      title: "Criar issue",
      description: "Cria uma issue num projeto. Status padrão: Todo.",
      inputSchema: { project: z.string().describe("Chave do projeto"), title: z.string(), ...issueFields },
      annotations: WRITE,
    },
    safe(async ({ priority, ...rest }) => {
      const { issue } = await api("POST", "/api/issues", { ...rest, priority: toPriority(priority) });
      return ok(slim(issue));
    }),
  );

  server.registerTool(
    "update_issue",
    {
      title: "Atualizar issue",
      description: "Altera campos de uma issue (só os enviados). Use para mudar status, prioridade, responsável etc.",
      inputSchema: { identifier: z.string().describe("Ex.: PMB-12"), title: z.string().optional(), ...issueFields },
      annotations: { ...WRITE, idempotentHint: true },
    },
    safe(async ({ identifier, priority, ...rest }) => {
      const body = { ...rest, ...(priority !== undefined ? { priority: toPriority(priority) } : {}) };
      if (!Object.keys(body).length) throw new Error("Nada para atualizar");
      const { issue } = await api("PATCH", `/api/issues/${encodeURIComponent(identifier)}`, body);
      return ok(slim(issue));
    }),
  );

  server.registerTool(
    "add_comment",
    {
      title: "Comentar",
      description: "Adiciona um comentário (markdown) a uma issue.",
      inputSchema: { identifier: z.string().describe("Ex.: PMB-12"), body: z.string() },
      annotations: WRITE,
    },
    safe(async ({ identifier, body }) => {
      await api("POST", `/api/issues/${encodeURIComponent(identifier)}/comments`, { body });
      return ok(`Comentário adicionado em ${identifier}.`);
    }),
  );

  server.registerTool(
    "delete_issue",
    {
      title: "Excluir issue",
      description: "Exclui uma issue permanentemente. Confirme com o usuário antes. Prefira status Canceled.",
      inputSchema: { identifier: z.string().describe("Ex.: PMB-12") },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    safe(async ({ identifier }) => {
      await api("DELETE", `/api/issues/${encodeURIComponent(identifier)}`);
      return ok(`${identifier} excluída.`);
    }),
  );

  // ---- Ciclos (sprints) ----
  const slimCycle = (c) => ({
    id: c.id,
    number: c.number,
    name: c.displayName,
    status: c.status, // upcoming | current | completed
    startsAt: c.startsAt,
    endsAt: c.endsAt,
    issues: c.issues,
    progress: `${c.progress}%`,
    url: `${webUrl}/p/${c.project}?cycle=${c.id}`,
  });

  async function findCycle(project, ref) {
    const { cycles } = await api("GET", `/api/projects/${encodeURIComponent(project)}/cycles`);
    const r = String(ref);
    const c =
      r === "current"
        ? cycles.find((x) => x.status === "current")
        : cycles.find((x) => x.id === r || String(x.number) === r);
    if (!c) throw new Error(`Ciclo "${r}" não encontrado em ${project}`);
    return c;
  }

  server.registerTool(
    "list_cycles",
    {
      title: "Listar ciclos",
      description: "Lista os ciclos (sprints) de um projeto com status (current/upcoming/completed), datas e progresso.",
      inputSchema: { project: z.string().describe("Chave do projeto") },
      annotations: READ,
    },
    safe(async ({ project }) => {
      const { cycles } = await api("GET", `/api/projects/${encodeURIComponent(project)}/cycles`);
      return ok(cycles.map(slimCycle));
    }),
  );

  server.registerTool(
    "create_cycle",
    {
      title: "Criar ciclo",
      description:
        "Cria um ciclo (sprint). Sem datas, começa no dia seguinte ao último ciclo (ou hoje) e dura `weeks` semanas (padrão 2). Ciclos não podem se sobrepor.",
      inputSchema: {
        project: z.string(),
        name: z.string().optional(),
        startsAt: z.string().optional().describe("AAAA-MM-DD"),
        endsAt: z.string().optional().describe("AAAA-MM-DD (inclusivo)"),
        weeks: z.number().int().min(1).max(8).optional(),
      },
      annotations: WRITE,
    },
    safe(async ({ project, ...body }) => {
      const { cycle } = await api("POST", `/api/projects/${encodeURIComponent(project)}/cycles`, body);
      return ok(slimCycle(cycle));
    }),
  );

  server.registerTool(
    "rollover_cycle",
    {
      title: "Mover pendentes para o próximo ciclo",
      description:
        "Move as issues não concluídas de um ciclo para o próximo (cria o próximo, com a mesma duração, se não existir). Use ao encerrar um ciclo.",
      inputSchema: {
        project: z.string(),
        cycle: z.union([z.string(), z.number()]).describe('Número, id ou "current"'),
      },
      annotations: { ...WRITE, idempotentHint: true },
    },
    safe(async ({ project, cycle }) => {
      const c = await findCycle(project, cycle);
      const r = await api("POST", `/api/cycles/${c.id}/rollover`, {});
      return ok({ moved: r.moved, from: c.displayName, to: slimCycle(r.to) });
    }),
  );

  // ---- search/fetch no formato que o ChatGPT (conectores / deep research) espera ----
  server.registerTool(
    "search",
    {
      title: "Buscar",
      description: "Busca issues no PMBr por texto. Retorna ids que podem ser passados para fetch.",
      inputSchema: { query: z.string() },
      annotations: READ,
    },
    safe(async ({ query }) => {
      const { issues } = await api("GET", `/api/issues?q=${encodeURIComponent(query)}&limit=20`);
      const results = issues.map((i) => ({
        id: i.identifier,
        title: `${i.identifier} ${i.title}`,
        url: `${webUrl}/issue/${i.identifier}`,
      }));
      return ok({ results });
    }),
  );

  server.registerTool(
    "fetch",
    {
      title: "Abrir",
      description: "Retorna o conteúdo completo de uma issue pelo id (identificador) vindo de search.",
      inputSchema: { id: z.string() },
      annotations: READ,
    },
    safe(async ({ id }) => {
      const key = encodeURIComponent(id);
      const [{ issue }, { comments }] = await Promise.all([
        api("GET", `/api/issues/${key}`),
        api("GET", `/api/issues/${key}/comments`),
      ]);
      const s = slim(issue, true);
      const text = [
        `${s.identifier} — ${s.title}`,
        `Projeto: ${s.project} | Status: ${s.status} | Prioridade: ${s.priority} | Responsável: ${s.assignee?.name ?? "-"}`,
        s.labels.length ? `Labels: ${s.labels.join(", ")}` : "",
        "",
        s.description || "(sem descrição)",
        ...(comments.length ? ["", "Comentários:", ...comments.map((c) => `- ${c.author.name}: ${c.body}`)] : []),
      ].join("\n");
      return ok({ id: s.identifier, title: s.title, text, url: s.url, metadata: { status: s.status, project: s.project } });
    }),
  );

  return server;
}
