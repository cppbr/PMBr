import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, PRIORITIES, type Activity } from "../api";
import { Avatar, PriorityIcon, StatusIcon } from "../components/icons";
import { CycleIcon, fmtRange } from "../components/cycles";
import { Markdown } from "../components/Markdown";
import { MarkdownEditor } from "../components/MarkdownEditor";
import { useActivity, useComments, useCycles, useIssue, useProject, useUpdateIssue, useUsers } from "../hooks";
import { useHotkeys } from "../hotkeys";
import { useContextIssue } from "../palette/PaletteProvider";

const fmt = (d: string) =>
  new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

const FIELD_NAMES: Record<string, string> = {
  title: "o título",
  description: "a descrição",
  status: "o status",
  priority: "a prioridade",
  assignee: "o responsável",
  dueDate: "o prazo",
  labels: "as labels",
  cycle: "o ciclo",
};

function describe(a: Activity) {
  if (a.action === "created") return "criou a issue";
  if (!a.field) return a.action;
  if (a.field === "description" || a.field === "title") return `alterou ${FIELD_NAMES[a.field]}`;
  return `alterou ${FIELD_NAMES[a.field] ?? a.field}: ${a.fromValue ?? "—"} → ${a.toValue ?? "—"}`;
}

export function IssuePage() {
  const { identifier = "" } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: issue, error } = useIssue(identifier);
  const { data: project } = useProject(issue?.project.key ?? identifier.split("-")[0]!);
  const { data: users } = useUsers();
  const { data: cycles } = useCycles(issue?.project.key);
  const { data: comments } = useComments(identifier);
  const { data: activity } = useActivity(identifier);
  const update = useUpdateIssue();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [labelInput, setLabelInput] = useState("");
  const [comment, setComment] = useState("");
  const [editingDesc, setEditingDesc] = useState(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);

  // título quebra linha em telas estreitas: ajusta a altura ao conteúdo
  useLayoutEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    const fit = () => {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [title]);

  // S / P / A / I agem sobre esta issue; Esc volta para a lista do projeto
  useContextIssue(issue);
  useHotkeys([
    {
      keys: "escape",
      enabled: !!issue,
      handler: () => {
        if (document.querySelector('[role="dialog"]')) return; // Esc é do diálogo aberto
        navigate(`/p/${issue!.project.key}`);
      },
    },
  ]);

  useEffect(() => {
    if (issue) {
      setTitle(issue.title);
      setDescription(issue.description);
    }
  }, [issue?.id, issue?.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  const addComment = useMutation({
    mutationFn: () => api(`/api/issues/${identifier}/comments`, { method: "POST", body: { body: comment } }),
    onSuccess: () => {
      setComment("");
      qc.invalidateQueries({ queryKey: ["comments", identifier] });
      qc.invalidateQueries({ queryKey: ["issues"] });
    },
  });

  const remove = useMutation({
    mutationFn: () => api(`/api/issues/${identifier}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["issues"] });
      qc.invalidateQueries({ queryKey: ["projects"] });
      navigate(`/p/${issue!.project.key}`);
    },
  });

  if (error) return <p className="p-8 text-red-400">{error.message}</p>;
  if (!issue) return <p className="p-8 text-muted">Carregando…</p>;

  const patch = (p: Parameters<typeof update.mutate>[0]["patch"]) => update.mutate({ identifier, patch: p });
  const labelNames = issue.labels.map((l) => l.name);

  const timeline = [
    ...(comments ?? []).map((c) => ({ kind: "comment" as const, at: c.createdAt, c })),
    ...(activity ?? []).map((a) => ({ kind: "activity" as const, at: a.createdAt, a })),
  ].sort((x, y) => x.at.localeCompare(y.at));

  return (
    // Grid: no desktop, propriedades numa coluna à direita (sticky); em telas estreitas,
    // elas aparecem logo após título/descrição e antes da atividade — sem duplicar o painel.
    <div className="grid min-h-full lg:grid-cols-[minmax(0,1fr)_18rem] lg:grid-rows-[auto_auto_1fr]">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3 text-sm text-muted md:px-6 lg:col-start-1 lg:row-start-1">
        <Link to={`/p/${issue.project.key}`} className="truncate hover:text-fg">
          {issue.project.name}
        </Link>
        <span>›</span>
        <span className="font-mono">{issue.identifier}</span>
      </div>

      <div className="w-full min-w-0 lg:col-start-1 lg:row-start-2">
        <div className="mx-auto max-w-3xl px-4 pt-5 sm:px-8 sm:pt-6">
          <textarea
            ref={titleRef}
            rows={1}
            aria-label="Título"
            className="w-full resize-none overflow-hidden bg-transparent text-xl font-semibold outline-none sm:text-2xl"
            value={title}
            onChange={(e) => setTitle(e.target.value.replace(/\s*\n\s*/g, " "))}
            onBlur={() => title.trim() && title !== issue.title && patch({ title: title.trim() })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                (e.target as HTMLTextAreaElement).blur();
              }
            }}
          />
          <div className="mt-3 sm:mt-4">
            {editingDesc ? (
              <MarkdownEditor
                ariaLabel="Descrição"
                className="min-h-40"
                autoFocus
                placeholder="Adicione uma descrição (Markdown)…"
                value={description}
                onChange={setDescription}
                onBlur={() => description !== issue.description && patch({ description })}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    setEditingDesc(false);
                  }
                }}
                toolbar={
                  <button type="button" className="rounded px-2 py-0.5 hover:text-fg" onClick={() => setEditingDesc(false)}>
                    Concluir
                  </button>
                }
              />
            ) : issue.description.trim() ? (
              <div className="cursor-text" onDoubleClick={() => setEditingDesc(true)}>
                <Markdown>{issue.description}</Markdown>
                <button className="btn btn-ghost mt-2 -ml-3 px-3 text-xs" onClick={() => setEditingDesc(true)}>
                  Editar descrição
                </button>
              </div>
            ) : (
              <button className="w-full py-2 text-left text-muted hover:text-fg" onClick={() => setEditingDesc(true)}>
                Adicione uma descrição (Markdown)…
              </button>
            )}
          </div>
        </div>
      </div>

      <aside
        className="@container border-y border-line bg-panel text-sm lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:border-y-0 lg:border-l"
        aria-label="Propriedades"
      >
        <div className="p-4 sm:px-8 lg:sticky lg:top-0 lg:p-5">
        {/* colunas pela largura do próprio painel (container query), não da tela */}
        <dl className="grid grid-cols-2 gap-x-3 gap-y-3 @xl:grid-cols-4 lg:flex lg:flex-col lg:gap-4">
          <div>
            <dt className="mb-1 text-xs text-muted">Status</dt>
            <dd className="flex items-center gap-2">
              <StatusIcon status={issue.status} />
              <select className="input py-1" value={issue.statusId} onChange={(e) => patch({ statusId: e.target.value })}>
                {project?.statuses?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </dd>
          </div>
          <div>
            <dt className="mb-1 text-xs text-muted">Prioridade</dt>
            <dd className="flex items-center gap-2">
              <PriorityIcon priority={issue.priority} />
              <select className="input py-1" value={issue.priority} onChange={(e) => patch({ priority: Number(e.target.value) })}>
                {PRIORITIES.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
            </dd>
          </div>
          <div>
            <dt className="mb-1 text-xs text-muted">Responsável</dt>
            <dd className="flex items-center gap-2">
              <Avatar user={issue.assignee} />
              <select
                className="input py-1"
                value={issue.assignee?.id ?? ""}
                onChange={(e) => patch({ assigneeId: e.target.value || null })}
              >
                <option value="">Sem responsável</option>
                {users?.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </dd>
          </div>
          <div>
            <dt className="mb-1 text-xs text-muted">Prazo</dt>
            <dd>
              <input
                type="date"
                className="input py-1"
                value={issue.dueDate?.slice(0, 10) ?? ""}
                onChange={(e) => patch({ dueDate: e.target.value || null })}
              />
            </dd>
          </div>
          <div>
            <dt className="mb-1 text-xs text-muted">Ciclo</dt>
            <dd className="flex items-center gap-2 text-muted">
              <CycleIcon />
              <select
                className="input py-1"
                value={issue.cycle?.id ?? ""}
                onChange={(e) => patch({ cycle: e.target.value || null })}
                aria-label="Ciclo"
              >
                <option value="">Sem ciclo</option>
                {cycles
                  ?.filter((c) => c.status !== "completed" || c.id === issue.cycle?.id)
                  .slice()
                  .reverse()
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.displayName}
                      {c.status === "current" ? " (atual)" : c.status === "completed" ? " (concluído)" : ""} · {fmtRange(c.startsAt, c.endsAt)}
                    </option>
                  ))}
              </select>
            </dd>
          </div>
          <div className="col-span-full">
            <dt className="mb-1 text-xs text-muted">Labels</dt>
            <dd className="flex flex-wrap gap-1.5">
              {issue.labels.map((l) => (
                <button
                  key={l.id}
                  className="chip hover:border-red-400/60"
                  title="Remover"
                  onClick={() => patch({ labels: labelNames.filter((n) => n !== l.name) })}
                >
                  <span className="h-2 w-2 rounded-full" style={{ background: l.color }} />
                  {l.name} ×
                </button>
              ))}
            </dd>
            <form
              className="mt-2"
              onSubmit={(e) => {
                e.preventDefault();
                const v = labelInput.trim();
                if (v && !labelNames.includes(v)) patch({ labels: [...labelNames, v] });
                setLabelInput("");
              }}
            >
              <input
                className="input py-1"
                list="labels"
                placeholder="Adicionar label…"
                value={labelInput}
                onChange={(e) => setLabelInput(e.target.value)}
              />
              <datalist id="labels">
                {project?.labels?.map((l) => (
                  <option key={l.id} value={l.name} />
                ))}
              </datalist>
            </form>
          </div>
          <div className="col-span-full flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line pt-3 text-xs text-muted lg:block lg:pt-4">
            <p>
              Criada por {issue.creator.name} · {fmt(issue.createdAt)}
            </p>
            <p className="lg:mt-1">Atualizada {fmt(issue.updatedAt)}</p>
            <button
              className="btn btn-ghost ml-auto px-2 text-red-400 hover:text-red-300 lg:ml-0 lg:mt-4 lg:w-full lg:justify-center"
              onClick={() => confirm(`Excluir ${issue.identifier}? Isso não pode ser desfeito.`) && remove.mutate()}
            >
              Excluir issue
            </button>
          </div>
        </dl>
        </div>
      </aside>

      <section className="w-full min-w-0 lg:col-start-1 lg:row-start-3" aria-label="Atividade">
        <div className="mx-auto max-w-3xl px-4 pb-10 sm:px-8">
          <h3 className="mt-6 text-sm font-medium lg:mt-8 lg:border-t lg:border-line lg:pt-6">Atividade</h3>
          <ul className="mt-3 flex flex-col gap-3">
            {timeline.map((t) =>
              t.kind === "comment" ? (
                <li key={t.c.id} className="rounded-lg border border-line bg-panel p-3">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <Avatar user={t.c.author} size={18} />
                    <span className="font-medium text-fg">{t.c.author.name}</span>
                    {fmt(t.c.createdAt)}
                  </div>
                  <Markdown className="text-sm">{t.c.body}</Markdown>
                </li>
              ) : (
                <li key={t.a.id} className="flex items-start gap-2 px-1 text-xs text-muted">
                  <Avatar user={t.a.actor} size={16} />
                  <span className="min-w-0 break-words">
                    <span className="text-fg/80">{t.a.actor.name}</span> {describe(t.a)}
                    <span className="whitespace-nowrap"> · {fmt(t.a.createdAt)}</span>
                  </span>
                </li>
              ),
            )}
          </ul>
          <form
            className="mt-4 flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (comment.trim()) addComment.mutate();
            }}
          >
            <MarkdownEditor
              ariaLabel="Comentário"
              className="min-h-20"
              placeholder="Escreva um comentário… (Ctrl+Enter envia)"
              value={comment}
              onChange={setComment}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && comment.trim()) addComment.mutate();
              }}
            />
            <button className="btn btn-primary self-end" disabled={!comment.trim() || addComment.isPending}>
              Comentar
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
