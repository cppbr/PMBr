import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { api, type Cycle } from "../api";
import { CycleIcon, CycleProgress, CycleStatusBadge, fmtRange } from "../components/cycles";
import { useCycles, useProject } from "../hooks";
import { usePalette } from "../palette/PaletteProvider";

/** Ciclos (sprints) de um projeto: atual, próximos e concluídos, com progresso. */
export function CyclesPage() {
  const { key = "" } = useParams();
  const qc = useQueryClient();
  const palette = usePalette();
  const { data: project } = useProject(key);
  const { data: cycles, isLoading } = useCycles(key);
  const [weeks, setWeeks] = useState(2);
  const [name, setName] = useState("");

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["cycles"] });
    qc.invalidateQueries({ queryKey: ["issues"] });
  };

  const create = useMutation({
    mutationFn: () => api<{ cycle: Cycle }>(`/api/projects/${key}/cycles`, { method: "POST", body: { weeks, name: name.trim() || undefined } }),
    onSuccess: ({ cycle }) => {
      setName("");
      refresh();
      palette.notify(`${cycle.displayName} criado (${fmtRange(cycle.startsAt, cycle.endsAt)})`);
    },
  });

  const rollover = useMutation({
    mutationFn: (c: Cycle) => api<{ moved: number; to: Cycle }>(`/api/cycles/${c.id}/rollover`, { method: "POST", body: {} }),
    onSuccess: (r) => {
      refresh();
      palette.notify(`${r.moved} issue(s) movida(s) para ${r.to.displayName}`);
    },
  });

  const remove = useMutation({
    mutationFn: (c: Cycle) => api(`/api/cycles/${c.id}`, { method: "DELETE" }),
    onSuccess: refresh,
  });

  const groups: [string, Cycle[]][] = [
    ["Atual", cycles?.filter((c) => c.status === "current") ?? []],
    ["Próximos", [...(cycles?.filter((c) => c.status === "upcoming") ?? [])].reverse()],
    ["Concluídos", cycles?.filter((c) => c.status === "completed") ?? []],
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-8">
      <div className="mb-1 text-sm text-muted">
        <Link to={`/p/${key}`} className="hover:text-fg">
          {project?.name ?? key}
        </Link>{" "}
        › Ciclos
      </div>
      <h1 className="flex items-center gap-2 text-xl font-semibold">
        <CycleIcon size={18} /> Ciclos
      </h1>
      <p className="mt-1 text-sm text-muted">
        Períodos fixos de trabalho (sprints). Atribua issues a um ciclo e acompanhe o progresso; ao terminar, mova as pendentes
        para o próximo.
      </p>

      <form
        className="mt-5 flex flex-col gap-2 rounded-lg border border-line bg-panel p-3 sm:flex-row sm:items-center"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <input className="input sm:flex-1" placeholder="Nome (opcional, ex.: Lançamento beta)" value={name} onChange={(e) => setName(e.target.value)} />
        <label className="flex items-center gap-2 text-sm text-muted">
          Duração
          <select className="input w-auto" value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
            {[1, 2, 3, 4].map((w) => (
              <option key={w} value={w}>
                {w} semana{w > 1 ? "s" : ""}
              </option>
            ))}
          </select>
        </label>
        <button className="btn btn-primary justify-center" disabled={create.isPending}>
          + Novo ciclo
        </button>
      </form>
      <p className="mt-1.5 text-xs text-muted">Começa no dia seguinte ao último ciclo (ou hoje).</p>
      {create.error && <p className="mt-2 text-sm text-red-400">{create.error.message}</p>}

      {isLoading && <p className="mt-8 text-muted">Carregando…</p>}
      {cycles?.length === 0 && <p className="mt-8 text-center text-muted">Nenhum ciclo ainda. Crie o primeiro acima.</p>}

      {groups.map(([title, list]) =>
        list.length ? (
          <section key={title} className="mt-8">
            <h2 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{title}</h2>
            <ul className="flex flex-col gap-2">
              {list.map((c) => (
                <li key={c.id} className={`rounded-lg border bg-panel p-4 ${c.status === "current" ? "border-accent/40" : "border-line"}`}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Link to={`/p/${key}?cycle=${c.id}`} className="font-medium hover:underline">
                      {c.displayName}
                    </Link>
                    <CycleStatusBadge status={c.status} />
                    <span className="text-sm text-muted">
                      {fmtRange(c.startsAt, c.endsAt)} · {c.days} dias
                    </span>
                    <span className="ml-auto text-sm tabular-nums">{c.progress}%</span>
                  </div>
                  <div className="mt-3">
                    <CycleProgress cycle={c} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
                    <span>{c.issues.total} issues</span>
                    <span>{c.issues.completed} concluídas</span>
                    <span>{c.issues.started} em andamento</span>
                    <span>{c.issues.open - c.issues.started} a fazer</span>
                    <span className="ml-auto flex gap-3">
                      <Link to={`/p/${key}?cycle=${c.id}`} className="hover:text-fg">
                        Ver issues
                      </Link>
                      {c.status !== "upcoming" && c.issues.open > 0 && (
                        <button
                          className="hover:text-fg"
                          disabled={rollover.isPending}
                          onClick={() => rollover.mutate(c)}
                          title="Move as issues não concluídas para o próximo ciclo (cria um se não existir)"
                        >
                          Mover {c.issues.open} pendente(s) para o próximo →
                        </button>
                      )}
                      <button
                        className="hover:text-red-400"
                        onClick={() =>
                          confirm(`Excluir ${c.displayName}? As ${c.issues.total} issue(s) ficam sem ciclo (não são apagadas).`) &&
                          remove.mutate(c)
                        }
                      >
                        Excluir
                      </button>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null,
      )}
      {rollover.error && <p className="mt-2 text-sm text-red-400">{rollover.error.message}</p>}
    </div>
  );
}
