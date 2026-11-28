import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { PRIORITIES } from "../api";
import { IssueBoard, IssueList } from "../components/IssueViews";
import { NewIssueModal } from "../components/modals";
import { useIssues, useProject, useUsers } from "../hooks";

type View = "list" | "board";

const readView = (): View => {
  try {
    return (localStorage.getItem("pmbr.view") as View) || "list";
  } catch {
    return "list";
  }
};

export function ProjectPage() {
  const { key = "" } = useParams();
  const { data: project, error } = useProject(key);
  const { data: users } = useUsers();
  const [view, setView] = useState<View>(readView);
  const [q, setQ] = useState("");
  const [assignee, setAssignee] = useState("");
  const [priority, setPriority] = useState("");
  const [hideDone, setHideDone] = useState(false);
  const [newIssue, setNewIssue] = useState<{ statusId?: string } | null>(null);
  const { data: issues = [] } = useIssues({
    project: key,
    q: q || undefined,
    assignee: assignee || undefined,
    priority: priority || undefined,
    statusType: hideDone ? "backlog,unstarted,started" : undefined,
  });

  useEffect(() => {
    try {
      localStorage.setItem("pmbr.view", view);
    } catch {
      /* ignore */
    }
  }, [view]);

  // atalho "c" para criar issue
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "c" && !e.ctrlKey && !e.metaKey && !["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) {
        e.preventDefault();
        setNewIssue({});
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (error) return <p className="p-8 text-red-400">{error.message}</p>;
  if (!project) return <p className="p-8 text-muted">Carregando…</p>;
  const statuses = (project.statuses ?? []).filter((s) => !hideDone || !["completed", "canceled"].includes(s.type));

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-3 border-b border-line px-6 py-3">
        <span className="h-3 w-3 rounded-sm" style={{ background: project.color }} />
        <h1 className="font-semibold">{project.name}</h1>
        <span className="font-mono text-xs text-muted">{project.key}</span>
        <div className="ml-4 flex rounded-md border border-line p-0.5">
          {(["list", "board"] as const).map((v) => (
            <button
              key={v}
              className={`rounded px-2.5 py-0.5 text-xs ${view === v ? "bg-panel-2 text-fg" : "text-muted"}`}
              onClick={() => setView(v)}
            >
              {v === "list" ? "Lista" : "Quadro"}
            </button>
          ))}
        </div>
        <button className="btn btn-primary ml-auto" onClick={() => setNewIssue({})} title="Atalho: C">
          + Nova issue
        </button>
      </header>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-6 py-2">
        <input className="input max-w-64 py-1" placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input w-auto py-1" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
          <option value="">Todos responsáveis</option>
          <option value="me">Atribuídas a mim</option>
          <option value="none">Sem responsável</option>
          {users?.map((u) => (
            <option key={u.id} value={u.email}>
              {u.name}
            </option>
          ))}
        </select>
        <select className="input w-auto py-1" value={priority} onChange={(e) => setPriority(e.target.value)}>
          <option value="">Qualquer prioridade</option>
          {PRIORITIES.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-1.5 text-xs text-muted">
          <input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} />
          Ocultar concluídas
        </label>
        <span className="ml-auto text-xs text-muted">{issues.length} issues</span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto">
        {view === "list" ? (
          <IssueList issues={issues} statuses={statuses} onAdd={(statusId) => setNewIssue({ statusId })} />
        ) : (
          <IssueBoard issues={issues} statuses={statuses} onAdd={(statusId) => setNewIssue({ statusId })} />
        )}
      </div>
      {newIssue && <NewIssueModal projectKey={project.key} defaultStatusId={newIssue.statusId} onClose={() => setNewIssue(null)} />}
    </div>
  );
}
