import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, PRIORITIES, type Activity } from "../api";
import { Avatar, PriorityIcon, StatusIcon } from "../components/icons";
import { useActivity, useComments, useIssue, useProject, useUpdateIssue, useUsers } from "../hooks";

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
  const { data: comments } = useComments(identifier);
  const { data: activity } = useActivity(identifier);
  const update = useUpdateIssue();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [labelInput, setLabelInput] = useState("");
  const [comment, setComment] = useState("");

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
    <div className="flex h-full">
      <div className="min-w-0 flex-1 overflow-y-auto">
        <div className="flex items-center gap-2 border-b border-line px-6 py-3 text-sm text-muted">
          <Link to={`/p/${issue.project.key}`} className="hover:text-fg">
            {issue.project.name}
          </Link>
          <span>›</span>
          <span className="font-mono">{issue.identifier}</span>
        </div>
        <div className="mx-auto max-w-3xl px-8 py-6">
          <input
            className="w-full bg-transparent text-2xl font-semibold outline-none"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => title.trim() && title !== issue.title && patch({ title: title.trim() })}
            onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          />
          <textarea
            className="mt-4 min-h-40 w-full resize-y bg-transparent leading-relaxed text-fg/90 outline-none placeholder:text-muted"
            placeholder="Adicione uma descrição (markdown)…"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            onBlur={() => description !== issue.description && patch({ description })}
          />

          <h3 className="mt-8 border-t border-line pt-6 text-sm font-medium">Atividade</h3>
          <ul className="mt-3 flex flex-col gap-3">
            {timeline.map((t) =>
              t.kind === "comment" ? (
                <li key={t.c.id} className="rounded-lg border border-line bg-panel p-3">
                  <div className="mb-1.5 flex items-center gap-2 text-xs text-muted">
                    <Avatar user={t.c.author} size={18} />
                    <span className="font-medium text-fg">{t.c.author.name}</span>
                    {fmt(t.c.createdAt)}
                  </div>
                  <p className="whitespace-pre-wrap text-sm">{t.c.body}</p>
                </li>
              ) : (
                <li key={t.a.id} className="flex items-center gap-2 px-1 text-xs text-muted">
                  <Avatar user={t.a.actor} size={16} />
                  <span className="text-fg/80">{t.a.actor.name}</span> {describe(t.a)}
                  <span>· {fmt(t.a.createdAt)}</span>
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
            <textarea
              className="input min-h-20"
              placeholder="Escreva um comentário… (Ctrl+Enter envia)"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && comment.trim()) addComment.mutate();
              }}
            />
            <button className="btn btn-primary self-end" disabled={!comment.trim() || addComment.isPending}>
              Comentar
            </button>
          </form>
        </div>
      </div>

      <aside className="w-72 shrink-0 border-l border-line bg-panel p-5 text-sm">
        <dl className="flex flex-col gap-4">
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
          <div className="border-t border-line pt-4 text-xs text-muted">
            <p>Criada por {issue.creator.name}</p>
            <p>{fmt(issue.createdAt)}</p>
            <p className="mt-1">Atualizada {fmt(issue.updatedAt)}</p>
          </div>
          <button
            className="btn btn-ghost justify-center text-red-400 hover:text-red-300"
            onClick={() => confirm(`Excluir ${issue.identifier}? Isso não pode ser desfeito.`) && remove.mutate()}
          >
            Excluir issue
          </button>
        </dl>
      </aside>
    </div>
  );
}
