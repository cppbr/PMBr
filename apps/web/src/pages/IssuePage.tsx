import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { api, PRIORITIES, type Activity } from "../api";
import { Avatar, PencilIcon, PriorityIcon, StatusIcon } from "../components/icons";
import { CycleIcon, fmtRange } from "../components/cycles";
import { Markdown } from "../components/Markdown";
import { MarkdownEditor } from "../components/MarkdownEditor";
import { useImageDrafts } from "../attachments";
import { useActivity, useComments, useCycles, useIssue, useProject, useUpdateIssue, useUsers } from "../hooks";
import { useHotkeys } from "../hotkeys";
import { appendText } from "../mdImport";
import { useContextIssue } from "../palette/PaletteProvider";
import { fmtDateTime, t } from "../i18n";

const fmt = fmtDateTime;

const CHANGED: Record<string, () => string> = {
  title: () => t("changed the title"),
  description: () => t("changed the description"),
  status: () => t("changed the status"),
  priority: () => t("changed the priority"),
  assignee: () => t("changed the assignee"),
  dueDate: () => t("changed the due date"),
  labels: () => t("changed the labels"),
  cycle: () => t("changed the cycle"),
};

function describe(a: Activity) {
  if (a.action === "created") return t("created the issue");
  if (!a.field) return a.action;
  const changed = CHANGED[a.field]?.() ?? t("changed {field}", { field: a.field });
  if (a.field === "description" || a.field === "title") return changed;
  return `${changed}: ${a.fromValue ?? "—"} → ${a.toValue ?? "—"}`;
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
  const [editing, setEditing] = useState(false);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  // imagens enviadas na edição da descrição / no comentário em rascunho
  const descImages = useImageDrafts();
  const commentImages = useImageDrafts();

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
  }, [title, editing]);

  // S / P / A / I agem sobre esta issue; Esc volta para a lista do projeto
  useContextIssue(issue);
  useHotkeys([
    { keys: "e", enabled: !!issue && !editing, handler: () => startEdit() },
    {
      keys: "escape",
      enabled: !!issue,
      handler: () => {
        if (document.querySelector('[role="dialog"]')) return; // Esc é do diálogo aberto
        navigate(`/p/${issue!.project.key}`);
      },
    },
  ]);

  // fora do modo de edição, acompanha a issue (inclusive mudanças em tempo real);
  // editando, o rascunho não é sobrescrito
  useEffect(() => {
    if (issue && !editing) {
      setTitle(issue.title);
      setDescription(issue.description);
    }
  }, [issue?.id, issue?.updatedAt, editing]); // eslint-disable-line react-hooks/exhaustive-deps

  // sai do modo de edição ao trocar de issue
  useEffect(() => {
    setEditing(false);
    descImages.discard();
    commentImages.discard();
  }, [identifier]); // eslint-disable-line react-hooks/exhaustive-deps

  const startEdit = () => {
    if (!issue) return;
    setTitle(issue.title);
    setDescription(issue.description);
    setEditing(true);
    requestAnimationFrame(() => titleRef.current?.focus());
  };
  const dirty = !!issue && (title.trim() !== issue.title || description !== issue.description);
  const cancelEdit = () => {
    if (dirty && !confirm(t("Discard your changes?"))) return;
    setEditing(false);
    descImages.discard();
  };
  const saveEdit = () => {
    if (!issue || !title.trim()) return;
    if (!dirty) {
      descImages.discard();
      return setEditing(false);
    }
    update.mutate(
      {
        identifier,
        patch: {
          ...(title.trim() !== issue.title ? { title: title.trim() } : {}),
          ...(description !== issue.description ? { description } : {}),
        },
      },
      {
        onSuccess: () => {
          setEditing(false);
          descImages.discard(); // só sobram as imagens que ficaram no texto salvo
        },
      },
    );
  };

  // fechar/recarregar a aba com rascunho não salvo pede confirmação
  useEffect(() => {
    if (!editing || !dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [editing, dirty]);

  const addComment = useMutation({
    mutationFn: () => api(`/api/issues/${identifier}/comments`, { method: "POST", body: { body: comment } }),
    onSuccess: () => {
      setComment("");
      commentImages.discard();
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
  if (!issue) return <p className="p-8 text-muted">{t("Loading…")}</p>;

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
          {editing ? (
            <form
              className="flex flex-col gap-3"
              aria-label={t("Edit issue")}
              onSubmit={(e) => {
                e.preventDefault();
                saveEdit();
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  cancelEdit();
                } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  saveEdit();
                }
              }}
            >
              <textarea
                ref={titleRef}
                rows={1}
                aria-label={t("Title")}
                className="input resize-none overflow-hidden text-xl font-semibold sm:text-2xl"
                value={title}
                onChange={(e) => setTitle(e.target.value.replace(/\s*\n\s*/g, " "))}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.ctrlKey && !e.metaKey) e.preventDefault();
                }}
              />
              <MarkdownEditor
                ariaLabel={t("Description")}
                className="min-h-48"
                placeholder={t("Add a description (Markdown)…")}
                value={description}
                onChange={setDescription}
                onImport={(text) => setDescription((d) => appendText(d, text))}
                onImageUploaded={descImages.track}
              />
              {update.error && <p className="text-sm text-red-400">{update.error.message}</p>}
              <div className="flex items-center justify-end gap-2">
                <span className="mr-auto hidden text-xs text-muted sm:inline">{t("Ctrl+Enter saves · Esc cancels")}</span>
                <button type="button" className="btn btn-ghost" onClick={cancelEdit}>
                  {t("Cancel")}
                </button>
                <button className="btn btn-primary" disabled={!title.trim() || update.isPending}>
                  {update.isPending ? t("Saving…") : t("Save")}
                </button>
              </div>
            </form>
          ) : (
            <>
              <div className="flex items-start gap-3">
                <h1 className="min-w-0 flex-1 break-words text-xl font-semibold sm:text-2xl">{issue.title}</h1>
                <button className="btn btn-ghost shrink-0 border border-line" onClick={startEdit} title={t("Edit (E)")}>
                  <PencilIcon /> {t("Edit")}
                </button>
              </div>
              <div className="mt-3 sm:mt-4">
                {issue.description.trim() ? (
                  <Markdown>{issue.description}</Markdown>
                ) : (
                  <button className="w-full py-2 text-left text-muted hover:text-fg" onClick={startEdit}>
                    {t("Add a description (Markdown)…")}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      <aside
        className="@container border-y border-line bg-panel text-sm lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:border-y-0 lg:border-l"
        aria-label={t("Properties")}
      >
        <div className="p-4 sm:px-8 lg:sticky lg:top-0 lg:p-5">
        {/* colunas pela largura do próprio painel (container query), não da tela */}
        <dl className="grid grid-cols-2 gap-x-3 gap-y-3 @xl:grid-cols-4 lg:flex lg:flex-col lg:gap-4">
          <div>
            <dt className="mb-1 text-xs text-muted">{t("Status")}</dt>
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
            <dt className="mb-1 text-xs text-muted">{t("Priority")}</dt>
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
            <dt className="mb-1 text-xs text-muted">{t("Assignee")}</dt>
            <dd className="flex items-center gap-2">
              <Avatar user={issue.assignee} />
              <select
                className="input py-1"
                value={issue.assignee?.id ?? ""}
                onChange={(e) => patch({ assigneeId: e.target.value || null })}
              >
                <option value="">{t("No assignee")}</option>
                {users?.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </dd>
          </div>
          <div>
            <dt className="mb-1 text-xs text-muted">{t("Due date")}</dt>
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
            <dt className="mb-1 text-xs text-muted">{t("Cycle")}</dt>
            <dd className="flex items-center gap-2 text-muted">
              <CycleIcon />
              <select
                className="input py-1"
                value={issue.cycle?.id ?? ""}
                onChange={(e) => patch({ cycle: e.target.value || null })}
                aria-label={t("Cycle")}
              >
                <option value="">{t("No cycle")}</option>
                {cycles
                  ?.filter((c) => c.status !== "completed" || c.id === issue.cycle?.id)
                  .slice()
                  .reverse()
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.displayName}
                      {c.status === "current" ? ` (${t("current")})` : c.status === "completed" ? ` (${t("completed")})` : ""} · {fmtRange(c.startsAt, c.endsAt)}
                    </option>
                  ))}
              </select>
            </dd>
          </div>
          <div className="col-span-full">
            <dt className="mb-1 text-xs text-muted">{t("Labels")}</dt>
            <dd className="flex flex-wrap gap-1.5">
              {issue.labels.map((l) => (
                <button
                  key={l.id}
                  className="chip hover:border-red-400/60"
                  title={t("Remove")}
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
                placeholder={t("Add label…")}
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
              {t("Created by {name}", { name: issue.creator.name })} · {fmt(issue.createdAt)}
            </p>
            <p className="lg:mt-1">{t("Updated {date}", { date: fmt(issue.updatedAt) })}</p>
            <button
              className="btn btn-ghost ml-auto px-2 text-red-400 hover:text-red-300 lg:ml-0 lg:mt-4 lg:w-full lg:justify-center"
              onClick={() => confirm(t("Delete {id}? This cannot be undone.", { id: issue.identifier })) && remove.mutate()}
            >
              {t("Delete issue")}
            </button>
          </div>
        </dl>
        </div>
      </aside>

      <section className="w-full min-w-0 lg:col-start-1 lg:row-start-3" aria-label={t("Activity")}>
        <div className="mx-auto max-w-3xl px-4 pb-10 sm:px-8">
          <h3 className="mt-6 text-sm font-medium lg:mt-8 lg:border-t lg:border-line lg:pt-6">{t("Activity")}</h3>
          <ul className="mt-3 flex flex-col gap-3">
            {timeline.map((item) =>
              item.kind === "comment" ? (
                <li key={item.c.id} className="rounded-lg border border-line bg-panel p-3">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                    <Avatar user={item.c.author} size={18} />
                    <span className="font-medium text-fg">{item.c.author.name}</span>
                    {fmt(item.c.createdAt)}
                  </div>
                  <Markdown className="text-sm">{item.c.body}</Markdown>
                </li>
              ) : (
                <li key={item.a.id} className="flex items-start gap-2 px-1 text-xs text-muted">
                  <Avatar user={item.a.actor} size={16} />
                  <span className="min-w-0 break-words">
                    <span className="text-fg/80">{item.a.actor.name}</span> {describe(item.a)}
                    <span className="whitespace-nowrap"> · {fmt(item.a.createdAt)}</span>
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
              ariaLabel={t("Comment")}
              className="min-h-20"
              placeholder={t("Write a comment… (Ctrl+Enter sends)")}
              value={comment}
              onChange={setComment}
              onImport={(text) => setComment((c) => appendText(c, text))}
              onImageUploaded={commentImages.track}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && comment.trim()) addComment.mutate();
              }}
            />
            <button className="btn btn-primary self-end" disabled={!comment.trim() || addComment.isPending}>
              {t("Comment")}
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
