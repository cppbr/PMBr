import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { makeL } from "./i18n.mjs";

export const VERSION = "0.1.0";

const PRIORITY_NAMES = ["none", "urgent", "high", "medium", "low"];
const toPriority = (p) => (p === undefined ? undefined : PRIORITY_NAMES.indexOf(p));

const instructions = (L) =>
  L(
    `PMBr is the user's project manager (Linear-style).
- Projects have a short key (e.g. PMB). Issues are identified as "<KEY>-<number>" (e.g. PMB-12).
- Default statuses: Backlog, Todo, In Progress, In Review, Done, Canceled. Use get_project for the real statuses/labels.
- Priority: none, urgent, high, medium, low.
- Cycles (sprints): list_cycles shows the current/upcoming ones; add issues with cycle: "current" | number; rollover_cycle moves unfinished issues at the end.
- list_issues combines filters (lists = OR within a field, AND across fields), due dates (overdue/week), sorting and saved views (list_views).
- assignee accepts "me" (you), an e-mail or null to clear. list_users shows who exists.
- Descriptions and comments are Markdown (GFM).
- Before working on an issue, move it to "In Progress"; when done, move it to "Done" and comment what was done.
- Always cite issues by identifier and include the link (url field).`,
    `PMBr é o gerenciador de projetos (estilo Linear) do usuário.
- Projetos têm uma chave curta (ex.: PMB). Issues são identificadas por "<CHAVE>-<número>" (ex.: PMB-12).
- Status padrão: Backlog, Todo, In Progress, In Review, Done, Canceled. Use get_project para ver os status/labels reais.
- Prioridade: none, urgent, high, medium, low.
- Ciclos (sprints): list_cycles mostra o atual/próximos; issues entram num ciclo com cycle: "current" | número; rollover_cycle move as pendentes ao fim.
- list_issues combina filtros (listas = OU dentro do campo, E entre campos), prazo (overdue/week), ordenação e visões salvas (list_views).
- assignee aceita "me" (você), um e-mail ou null para remover. list_users mostra quem existe.
- Descrições e comentários são Markdown (GFM).
- Antes de começar a trabalhar numa issue, mova para "In Progress"; ao terminar, "Done" e comente o que foi feito.
- Sempre cite issues pelo identificador e inclua o link (campo url).`,
  );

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

const READ = { readOnlyHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

/**
 * Cria uma instância do servidor MCP ligada a um cliente da API (já autenticado).
 * @param {(method: string, path: string, body?: unknown) => Promise<any>} api
 * @param {{ webUrl: string, lang?: "en" | "pt-BR" }} opts
 */
export function buildServer(api, { webUrl, lang = "en" }) {
  const L = makeL(lang);
  const server = new McpServer({ name: "pmbr", title: "PMBr", version: VERSION }, { instructions: instructions(L) });
  const slim = (i, full) => slimIssue(i, webUrl, full);

  /** Erros viram resultado isError (o modelo vê a mensagem e pode corrigir). */
  const safe = (fn) => async (args) => {
    try {
      return await fn(args ?? {});
    } catch (e) {
      return { isError: true, content: [{ type: "text", text: `${L("Error", "Erro")}: ${e.message}` }] };
    }
  };

  const priorityInput = z
    .enum(["none", "urgent", "high", "medium", "low"])
    .describe(L("Priority: none, urgent, high, medium or low", "Prioridade: none, urgent, high, medium ou low"));
  const idInput = z.string().describe(L("E.g. PMB-12", "Ex.: PMB-12"));
  const projectInput = z.string().describe(L("Project key, e.g. PMB", "Chave do projeto, ex.: PMB"));

  server.registerTool(
    "whoami",
    {
      title: L("Who am I", "Quem sou eu"),
      description: L("Returns the PMBr user bound to this token.", "Retorna o usuário do PMBr ligado a este token."),
      annotations: READ,
    },
    safe(async () => ok((await api("GET", "/api/auth/me")).user)),
  );

  server.registerTool(
    "list_users",
    {
      title: L("List users", "Listar usuários"),
      description: L("Lists users (to assign issues).", "Lista os usuários (para atribuir issues)."),
      annotations: READ,
    },
    safe(async () => ok((await api("GET", "/api/users")).users)),
  );

  server.registerTool(
    "list_projects",
    {
      title: L("List projects", "Listar projetos"),
      description: L(
        "Lists projects with key, name and open/total issue counts.",
        "Lista os projetos com chave, nome e contagem de issues abertas/total.",
      ),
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
      title: L("Project details", "Detalhes do projeto"),
      description: L(
        "Returns a project with its statuses (in order) and available labels.",
        "Retorna um projeto com seus status (em ordem) e labels disponíveis.",
      ),
      inputSchema: { key: projectInput },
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
      title: L("Create project", "Criar projeto"),
      description: L("Creates a new project with the default statuses.", "Cria um projeto novo com os status padrão."),
      inputSchema: {
        key: z
          .string()
          .describe(
            L(
              "Short key, 2–10 letters/digits starting with a letter (e.g. APP)",
              "Chave curta, 2–10 letras/números começando com letra (ex.: APP)",
            ),
          ),
        name: z.string().describe(L("Project name", "Nome do projeto")),
        description: z.string().optional(),
        color: z.string().optional().describe(L("Color #RRGGBB", "Cor #RRGGBB")),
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
    .describe(
      L(
        "Sort: manual (default), priority, updated, created, due or title",
        "Ordenação: manual (padrão), priority, updated, created, due ou title",
      ),
    );
  const dueInput = z
    .enum(["overdue", "week", "none", "any"])
    .describe(
      L("Due date: overdue, week (next 7 days), none, any", "Prazo: overdue (atrasadas), week (próx. 7 dias), none, any"),
    );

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
    project: projectInput.optional(),
    status: many(z.string()).describe(L('Status name(s), e.g. ["Todo", "In Progress"]', 'Nome(s) de status, ex.: ["Todo", "In Progress"]')),
    assignee: many(z.string()).describe(L('"me", "none" and/or e-mails', '"me", "none" e/ou e-mails')),
    label: many(z.string()).describe(L("Label(s) — any of them matches", "Label(s) — basta ter uma delas")),
    priority: many(priorityInput),
    query: z
      .string()
      .optional()
      .describe(
        L(
          "Searches title, description and comments; accepts an identifier (PMB-12)",
          "Busca em título, descrição e comentários; aceita identificador (PMB-12)",
        ),
      ),
    due: dueInput.optional(),
    cycle: z
      .union([z.string(), z.number()])
      .optional()
      .describe(
        L(
          'Cycle: "current", "upcoming", "none" (no cycle) or cycle number (use with project)',
          'Ciclo: "current" (atual), "upcoming", "none" (sem ciclo) ou número do ciclo (use com project)',
        ),
      ),
    open: z.boolean().optional().describe(L("true = hide done/canceled", "true = oculta concluídas/canceladas")),
  };

  server.registerTool(
    "list_issues",
    {
      title: L("List issues", "Listar issues"),
      description: L(
        "Lists issues with combinable filters. Without filters, returns issues from all projects. " +
          "Can start from a saved view (view) and override fields.",
        "Lista issues com filtros combináveis. Sem filtros, retorna issues de todos os projetos. " +
          "Pode partir de uma visão salva (view) e sobrescrever campos.",
      ),
      inputSchema: {
        ...filterFields,
        view: z.string().optional().describe(L("Saved view name or id (see list_views)", "Nome ou id de visão salva (veja list_views)")),
        sort: sortInput.optional(),
        limit: z.number().int().min(1).max(200).optional().describe(L("Max results (default 50)", "Máximo de resultados (padrão 50)")),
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
    Object.fromEntries(Object.entries(f).map(([k, v]) => [k, k === "priority" ? v.map((p) => PRIORITY_NAMES[p]) : v]));

  server.registerTool(
    "list_views",
    {
      title: L("List saved views", "Listar visões salvas"),
      description: L(
        "Lists saved views (named filters). Use the name in list_issues(view=...).",
        "Lista visões salvas (filtros com nome). Use o nome em list_issues(view=...).",
      ),
      inputSchema: { project: z.string().optional().describe(L("Project key; omit for all", "Chave do projeto; omita para todas")) },
      annotations: READ,
    },
    safe(async ({ project }) => {
      const { views } = await api("GET", project ? `/api/views?project=${encodeURIComponent(project)}` : "/api/views");
      return ok(views.map((v) => ({ id: v.id, name: v.name, project: v.project?.key ?? null, filters: describeFilters(v.filters) })));
    }),
  );

  server.registerTool(
    "create_view",
    {
      title: L("Save view", "Salvar visão"),
      description: L(
        "Saves a named set of filters, visible to everyone (a tab in the project, or global without a project).",
        "Salva um conjunto de filtros com nome, visível para todos (aba no projeto, ou global se sem projeto).",
      ),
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
      title: L("Get issue", "Ver issue"),
      description: L(
        "Returns a full issue (description, comments and history).",
        "Retorna uma issue completa (descrição, comentários e histórico).",
      ),
      inputSchema: { identifier: idInput },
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
      .describe(
        L(
          "Markdown (GFM). To import a .md file, read it and pass its text here — PMBr stores text only.",
          "Markdown (GFM). Para importar um arquivo .md, leia o arquivo e passe o texto aqui — o PMBr guarda só o texto.",
        ),
      ),
    status: z.string().optional().describe(L('Status name, e.g. "Todo"', 'Nome do status, ex.: "Todo"')),
    priority: priorityInput.optional(),
    assignee: z.string().nullable().optional().describe(L('"me", an e-mail, or null to clear', '"me", e-mail, ou null para remover')),
    labels: z
      .array(z.string())
      .optional()
      .describe(L("Full list of labels (replaces the current ones; creates new ones)", "Lista completa de labels (substitui as atuais; cria as novas)")),
    dueDate: z.string().nullable().optional().describe(L("YYYY-MM-DD or null", "AAAA-MM-DD ou null")),
    cycle: z
      .union([z.string(), z.number()])
      .nullable()
      .optional()
      .describe(
        L(
          'Cycle: "current", "upcoming", cycle number, id, or null to remove from the cycle',
          'Ciclo: "current", "upcoming", número do ciclo, id, ou null para tirar do ciclo',
        ),
      ),
  };

  server.registerTool(
    "create_issue",
    {
      title: L("Create issue", "Criar issue"),
      description: L("Creates an issue in a project. Default status: Todo.", "Cria uma issue num projeto. Status padrão: Todo."),
      inputSchema: { project: projectInput, title: z.string(), ...issueFields },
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
      title: L("Update issue", "Atualizar issue"),
      description: L(
        "Changes fields of an issue (only the ones sent). Use it to change status, priority, assignee, etc.",
        "Altera campos de uma issue (só os enviados). Use para mudar status, prioridade, responsável etc.",
      ),
      inputSchema: { identifier: idInput, title: z.string().optional(), ...issueFields },
      annotations: { ...WRITE, idempotentHint: true },
    },
    safe(async ({ identifier, priority, ...rest }) => {
      const body = { ...rest, ...(priority !== undefined ? { priority: toPriority(priority) } : {}) };
      if (!Object.keys(body).length) throw new Error(L("Nothing to update", "Nada para atualizar"));
      const { issue } = await api("PATCH", `/api/issues/${encodeURIComponent(identifier)}`, body);
      return ok(slim(issue));
    }),
  );

  server.registerTool(
    "add_comment",
    {
      title: L("Comment", "Comentar"),
      description: L("Adds a Markdown comment to an issue.", "Adiciona um comentário (markdown) a uma issue."),
      inputSchema: { identifier: idInput, body: z.string() },
      annotations: WRITE,
    },
    safe(async ({ identifier, body }) => {
      await api("POST", `/api/issues/${encodeURIComponent(identifier)}/comments`, { body });
      return ok(L(`Comment added to ${identifier}.`, `Comentário adicionado em ${identifier}.`));
    }),
  );

  server.registerTool(
    "delete_issue",
    {
      title: L("Delete issue", "Excluir issue"),
      description: L(
        "Permanently deletes an issue. Confirm with the user first. Prefer the Canceled status.",
        "Exclui uma issue permanentemente. Confirme com o usuário antes. Prefira status Canceled.",
      ),
      inputSchema: { identifier: idInput },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    safe(async ({ identifier }) => {
      await api("DELETE", `/api/issues/${encodeURIComponent(identifier)}`);
      return ok(L(`${identifier} deleted.`, `${identifier} excluída.`));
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
    const c = r === "current" ? cycles.find((x) => x.status === "current") : cycles.find((x) => x.id === r || String(x.number) === r);
    if (!c) throw new Error(L(`Cycle "${r}" not found in ${project}`, `Ciclo "${r}" não encontrado em ${project}`));
    return c;
  }

  server.registerTool(
    "list_cycles",
    {
      title: L("List cycles", "Listar ciclos"),
      description: L(
        "Lists a project's cycles (sprints) with status (current/upcoming/completed), dates and progress.",
        "Lista os ciclos (sprints) de um projeto com status (current/upcoming/completed), datas e progresso.",
      ),
      inputSchema: { project: projectInput },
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
      title: L("Create cycle", "Criar ciclo"),
      description: L(
        "Creates a cycle (sprint). Without dates, it starts the day after the last cycle (or today) and lasts `weeks` weeks (default 2). Cycles cannot overlap.",
        "Cria um ciclo (sprint). Sem datas, começa no dia seguinte ao último ciclo (ou hoje) e dura `weeks` semanas (padrão 2). Ciclos não podem se sobrepor.",
      ),
      inputSchema: {
        project: z.string(),
        name: z.string().optional(),
        startsAt: z.string().optional().describe(L("YYYY-MM-DD", "AAAA-MM-DD")),
        endsAt: z.string().optional().describe(L("YYYY-MM-DD (inclusive)", "AAAA-MM-DD (inclusivo)")),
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
      title: L("Move unfinished issues to the next cycle", "Mover pendentes para o próximo ciclo"),
      description: L(
        "Moves a cycle's unfinished issues to the next one (creates it, with the same length, if needed). Use it when a cycle ends.",
        "Move as issues não concluídas de um ciclo para o próximo (cria o próximo, com a mesma duração, se não existir). Use ao encerrar um ciclo.",
      ),
      inputSchema: {
        project: z.string(),
        cycle: z.union([z.string(), z.number()]).describe(L('Number, id or "current"', 'Número, id ou "current"')),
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
      title: L("Search", "Buscar"),
      description: L(
        "Searches PMBr issues by text. Returns ids that can be passed to fetch.",
        "Busca issues no PMBr por texto. Retorna ids que podem ser passados para fetch.",
      ),
      inputSchema: { query: z.string() },
      annotations: READ,
    },
    safe(async ({ query }) => {
      const { issues } = await api("GET", `/api/issues?q=${encodeURIComponent(query)}&limit=20`);
      const results = issues.map((i) => ({ id: i.identifier, title: `${i.identifier} ${i.title}`, url: `${webUrl}/issue/${i.identifier}` }));
      return ok({ results });
    }),
  );

  server.registerTool(
    "fetch",
    {
      title: L("Fetch", "Abrir"),
      description: L(
        "Returns the full content of an issue by the id (identifier) from search.",
        "Retorna o conteúdo completo de uma issue pelo id (identificador) vindo de search.",
      ),
      inputSchema: { id: z.string() },
      annotations: READ,
    },
    safe(async ({ id }) => {
      const key = encodeURIComponent(id);
      const [{ issue }, { comments }] = await Promise.all([api("GET", `/api/issues/${key}`), api("GET", `/api/issues/${key}/comments`)]);
      const s = slim(issue, true);
      const text = [
        `${s.identifier} — ${s.title}`,
        L(
          `Project: ${s.project} | Status: ${s.status} | Priority: ${s.priority} | Assignee: ${s.assignee?.name ?? "-"}`,
          `Projeto: ${s.project} | Status: ${s.status} | Prioridade: ${s.priority} | Responsável: ${s.assignee?.name ?? "-"}`,
        ),
        s.labels.length ? `Labels: ${s.labels.join(", ")}` : "",
        "",
        s.description || L("(no description)", "(sem descrição)"),
        ...(comments.length ? ["", L("Comments:", "Comentários:"), ...comments.map((c) => `- ${c.author.name}: ${c.body}`)] : []),
      ].join("\n");
      return ok({ id: s.identifier, title: s.title, text, url: s.url, metadata: { status: s.status, project: s.project } });
    }),
  );

  return server;
}
