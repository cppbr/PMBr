import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearchParams } from "react-router";
import { api, type StatusOption, type View } from "../api";
import { Link, useNavigate } from "react-router";
import { CycleIcon, fmtRange } from "./cycles";
import { filterEntries, readFilters, sameFilters, activeCount, type Filters } from "../filters";
import { useCycles, useIssues, useLabelOptions, useProject, useStatusOptions, useUsers, useViews } from "../hooks";
import { useHotkeys } from "../hotkeys";
import { useContextIssue, usePalette, useRegisterCommands } from "../palette/PaletteProvider";
import { FilterBar } from "./FilterBar";
import { inColumn, IssueBoard, IssueList } from "./IssueViews";
import { Modal } from "./modals";

type Layout = "list" | "board";

const readLayout = (): Layout => {
  try {
    return (localStorage.getItem("pmbr.view") as Layout) || "list";
  } catch {
    return "list";
  }
};

/**
 * Lista/quadro de issues com filtros na URL e visões salvas.
 * Com projectKey: issues do projeto e visões do projeto. Sem: todos os projetos e visões globais.
 */
export function IssueExplorer({ projectKey, title }: { projectKey?: string; title: ReactNode }) {
  const qc = useQueryClient();
  const [sp, setSp] = useSearchParams();
  const filters = useMemo(() => readFilters(sp), [sp]);
  const viewId = sp.get("view");

  const { data: project } = useProject(projectKey ?? "");
  const { data: globalStatuses = [] } = useStatusOptions();
  const { data: globalLabels = [] } = useLabelOptions();
  const { data: users = [] } = useUsers();
  const { data: views = [] } = useViews(projectKey ?? "global");
  const { data: issues = [], isLoading } = useIssues({ project: projectKey, ...Object.fromEntries(filterEntries(filters)) });
  const { data: cycles = [] } = useCycles(projectKey);
  const cycleOptions = [
    { value: "current", label: "Ciclo atual" },
    { value: "upcoming", label: "Próximos ciclos" },
    { value: "none", label: "Sem ciclo" },
    ...cycles.map((c) => ({ value: c.id, label: `${c.displayName} · ${fmtRange(c.startsAt, c.endsAt)}` })),
  ];
  const currentCycle = cycles.find((c) => c.status === "current");

  const palette = usePalette();
  const navigate = useNavigate();
  const [layout, setLayout] = useState<Layout>(readLayout);
  const [saving, setSaving] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const statuses: StatusOption[] = projectKey ? (project?.statuses ?? []) : globalStatuses;
  const labels = projectKey ? (project?.labels ?? []) : globalLabels;
  const shownStatuses = filters.hideDone ? statuses.filter((s) => !["completed", "canceled"].includes(s.type)) : statuses;
  const activeView = views.find((v) => v.id === viewId);
  const viewDirty = activeView ? !sameFilters(filters, activeView.filters) : false;
  const canSave = !activeView && (activeCount(filters) > 0 || !!filters.q || !!filters.sort);

  // ordem visual (por grupo de status) — base para J/K
  const ordered = useMemo(
    () => shownStatuses.flatMap((s) => issues.filter((i) => inColumn(i, s))),
    [shownStatuses, issues],
  );
  const selected = ordered.find((i) => i.identifier === selectedId) ?? null;
  useContextIssue(selected);

  useEffect(() => {
    try {
      localStorage.setItem("pmbr.view", layout);
    } catch {
      /* ignore */
    }
  }, [layout]);

  const move = (delta: number) => {
    if (!ordered.length) return;
    const idx = ordered.findIndex((i) => i.identifier === selectedId);
    const next = idx === -1 ? (delta > 0 ? 0 : ordered.length - 1) : Math.min(Math.max(idx + delta, 0), ordered.length - 1);
    setSelectedId(ordered[next]!.identifier);
  };
  const toggleLayout = () => setLayout((l) => (l === "list" ? "board" : "list"));
  // "" (não undefined) na página global: força o seletor de projeto em vez de herdar o da issue selecionada
  const newIssue = (status?: string) => palette.openNewIssue({ project: projectKey ?? "", status });

  useHotkeys([
    { keys: ["j", "arrowdown"], handler: () => move(1) },
    { keys: ["k", "arrowup"], handler: () => move(-1) },
    { keys: ["enter", "o"], enabled: !!selected, handler: () => selected && navigate(`/issue/${selected.identifier}`) },
    { keys: "escape", enabled: !!selected, handler: () => setSelectedId(null) },
    { keys: "b", handler: toggleLayout },
    { keys: "c", handler: () => newIssue() }, // sobrepõe o global: usa o projeto desta página
  ]);

  useRegisterCommands([
    {
      id: "toggle-layout",
      section: "Esta página",
      title: layout === "list" ? "Ver como quadro" : "Ver como lista",
      keywords: "alternar layout board list kanban",
      shortcut: "b",
      run: toggleLayout,
    },
    {
      id: "toggle-done",
      section: "Esta página",
      title: filters.hideDone ? "Mostrar concluídas" : "Ocultar concluídas",
      keywords: "done completed filtro",
      run: () => setFilters((f) => ({ ...f, hideDone: f.hideDone ? undefined : true })),
    },
    ...(activeCount(filters) || filters.q
      ? [{ id: "clear-filters", section: "Esta página", title: "Limpar filtros", keywords: "reset", run: () => setFilters((f) => ({ sort: f.sort })) }]
      : []),
    ...(canSave || viewDirty
      ? [{ id: "save-view", section: "Esta página", title: "Salvar visão…", keywords: "view filtro salvar", run: () => setSaving(true) }]
      : []),
  ]);

  /**
   * Aceita filtros ou um atualizador. O atualizador lê a URL *atual* (window.location), não o estado
   * renderizado: o React Router renderiza navegações em transição, então cliques rápidos em sequência
   * veriam filtros antigos e um sobrescreveria o outro.
   */
  const setFilters = (u: Filters | ((cur: Filters) => Filters), view?: string | null) => {
    const live = new URLSearchParams(window.location.search);
    const f = typeof u === "function" ? u(readFilters(live)) : u;
    const next = new URLSearchParams(filterEntries(f));
    const v = view === undefined ? live.get("view") : view;
    if (v) next.set("view", v);
    setSp(next, { replace: true });
  };

  const openView = (v: View | null) => {
    if (!v) return setSp(new URLSearchParams(), { replace: false });
    const { project: _p, ...f } = v.filters;
    const next = new URLSearchParams(filterEntries(f));
    next.set("view", v.id);
    setSp(next);
  };

  const invalidateViews = () => qc.invalidateQueries({ queryKey: ["views"] });

  const updateView = useMutation({
    mutationFn: (v: View) => api(`/api/views/${v.id}`, { method: "PATCH", body: { filters } }),
    onSuccess: invalidateViews,
  });

  const deleteView = useMutation({
    mutationFn: (v: View) => api(`/api/views/${v.id}`, { method: "DELETE" }),
    onSuccess: () => {
      invalidateViews();
      setFilters(filters, null);
    },
  });

  return (
    <div className="flex h-full flex-col">
      <header className="flex items-center gap-3 border-b border-line px-4 py-2.5 md:px-6 md:py-3">
        <div className="hidden min-w-0 items-center gap-3 md:flex">{title}</div>
        {projectKey && (
          <Link
            to={`/p/${projectKey}/cycles`}
            className="chip h-7 shrink-0 hover:text-fg md:ml-2"
            title={currentCycle ? `${currentCycle.displayName}: ${currentCycle.progress}% concluído` : "Ciclos do projeto"}
          >
            <CycleIcon />
            {currentCycle ? (
              <>
                <span className="hidden sm:inline">{currentCycle.displayName}</span>
                <span className="text-muted">{currentCycle.progress}%</span>
              </>
            ) : (
              "Ciclos"
            )}
          </Link>
        )}
        <div className="flex rounded-md border border-line p-0.5 md:ml-4">
          {(["list", "board"] as const).map((v) => (
            <button
              key={v}
              className={`rounded px-3 py-1 text-xs md:px-2.5 md:py-0.5 ${layout === v ? "bg-panel-2 text-fg" : "text-muted"}`}
              onClick={() => setLayout(v)}
            >
              {v === "list" ? "Lista" : "Quadro"}
            </button>
          ))}
        </div>
        <button className="btn btn-primary ml-auto" onClick={() => newIssue()} title="Atalho: C">
          + Nova<span className="hidden sm:inline"> issue</span>
        </button>
      </header>

      {/* Abas de visões salvas */}
      <nav className="flex items-center gap-1 overflow-x-auto whitespace-nowrap border-b border-line px-4 pt-1.5 text-sm md:px-6" aria-label="Visões">
        <button
          className={`border-b-2 px-2.5 pb-1.5 ${!viewId ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"}`}
          onClick={() => openView(null)}
        >
          {projectKey ? "Todas" : "Todas as issues"}
        </button>
        {views.map((v) => (
          <span
            key={v.id}
            className={`group flex items-center gap-1 border-b-2 px-2.5 pb-1.5 ${
              v.id === viewId ? "border-accent text-fg" : "border-transparent text-muted hover:text-fg"
            }`}
          >
            <button onClick={() => openView(v)} title={`Criada por ${v.creator.name}`}>
              {v.name}
              {v.id === viewId && viewDirty && <span className="ml-1 text-amber-400">•</span>}
            </button>
            {v.id === viewId && (
              <button
                className="px-1 text-muted hover:text-red-400 md:opacity-0 md:group-hover:opacity-100"
                aria-label={`Excluir visão ${v.name}`}
                onClick={() => confirm(`Excluir a visão "${v.name}"? Ela some para todos.`) && deleteView.mutate(v)}
              >
                ×
              </button>
            )}
          </span>
        ))}
        <div className="ml-auto flex items-center gap-2 pb-1.5">
          {activeView && viewDirty && (
            <>
              <button className="text-xs text-muted hover:text-fg" onClick={() => openView(activeView)}>
                Descartar
              </button>
              <button className="btn btn-primary py-0.5 text-xs" onClick={() => updateView.mutate(activeView)}>
                Salvar na visão
              </button>
            </>
          )}
          {(canSave || (activeView && viewDirty)) && (
            <button className="btn btn-ghost py-0.5 text-xs" onClick={() => setSaving(true)}>
              {activeView ? "Salvar como nova…" : "Salvar visão…"}
            </button>
          )}
        </div>
      </nav>

      <FilterBar
        filters={filters}
        onChange={setFilters}
        statuses={statuses}
        labels={labels}
        users={users}
        total={isLoading ? undefined : issues.length}
        cycles={cycleOptions}
      />

      <div className="min-h-0 flex-1 overflow-auto">
        {!isLoading && issues.length === 0 && (activeCount(filters) > 0 || filters.q) ? (
          <div className="px-6 py-16 text-center text-muted">
            <p>Nenhuma issue corresponde aos filtros.</p>
            <button className="mt-2 text-sm text-accent hover:underline" onClick={() => setFilters({ sort: filters.sort })}>
              Limpar filtros
            </button>
          </div>
        ) : layout === "list" ? (
          <IssueList
            issues={issues}
            statuses={shownStatuses}
            showProject={!projectKey}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onAdd={(status) => newIssue(status)}
          />
        ) : (
          <IssueBoard
            issues={issues}
            statuses={shownStatuses}
            reorder={!filters.sort || filters.sort === "manual"}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onAdd={(status) => newIssue(status)}
          />
        )}
      </div>

      {saving && (
        <SaveViewModal
          projectKey={projectKey}
          filters={filters}
          onClose={() => setSaving(false)}
          onSaved={(v) => {
            invalidateViews();
            setSaving(false);
            openView(v);
          }}
        />
      )}
    </div>
  );
}

function SaveViewModal({
  projectKey,
  filters,
  onClose,
  onSaved,
}: {
  projectKey?: string;
  filters: Filters;
  onClose: () => void;
  onSaved: (v: View) => void;
}) {
  const [name, setName] = useState("");
  const save = useMutation({
    mutationFn: () =>
      api<{ view: View }>("/api/views", { method: "POST", body: { name, project: projectKey ?? null, filters } }),
    onSuccess: (r) => onSaved(r.view),
  });
  const summary = filterEntries(filters)
    .map(([k, v]) => `${k}: ${v}`)
    .join(" · ");
  return (
    <Modal title={projectKey ? `Salvar visão em ${projectKey}` : "Salvar visão global"} onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <input className="input" autoFocus placeholder="Nome (ex.: Urgentes da semana)" value={name} onChange={(e) => setName(e.target.value)} />
        <p className="text-xs text-muted">{summary || "Sem filtros"}</p>
        <p className="text-xs text-muted">
          {projectKey ? "Aparece como aba neste projeto" : "Aparece na barra lateral, cobrindo todos os projetos"} e fica visível para todos
          os usuários (inclusive IAs via MCP).
        </p>
        {save.error && <p className="text-sm text-red-400">{save.error.message}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={!name.trim() || save.isPending}>
            Salvar
          </button>
        </div>
      </form>
    </Modal>
  );
}
