import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { api, type Cycle } from "../api";
import { CycleIcon, CycleProgress, CycleStatusBadge, fmtRange } from "../components/cycles";
import { useCycles, useProject } from "../hooks";
import { usePalette } from "../palette/PaletteProvider";
import { t, tn } from "../i18n";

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
      palette.notify(t("{name} created ({range})", { name: cycle.displayName, range: fmtRange(cycle.startsAt, cycle.endsAt) }));
    },
  });

  const rollover = useMutation({
    mutationFn: (c: Cycle) => api<{ moved: number; to: Cycle }>(`/api/cycles/${c.id}/rollover`, { method: "POST", body: {} }),
    onSuccess: (r) => {
      refresh();
      palette.notify(tn(r.moved, "{n} issue moved to {name}", "{n} issues moved to {name}", { name: r.to.displayName }));
    },
  });

  const remove = useMutation({
    mutationFn: (c: Cycle) => api(`/api/cycles/${c.id}`, { method: "DELETE" }),
    onSuccess: refresh,
  });

  const groups: [string, Cycle[]][] = [
    [t("Current"), cycles?.filter((c) => c.status === "current") ?? []],
    [t("Upcoming"), [...(cycles?.filter((c) => c.status === "upcoming") ?? [])].reverse()],
    [t("Completed"), cycles?.filter((c) => c.status === "completed") ?? []],
  ];

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-8">
      <div className="mb-1 text-sm text-muted">
        <Link to={`/p/${key}`} className="hover:text-fg">
          {project?.name ?? key}
        </Link>{" "}
        › {t("Cycles")}
      </div>
      <h1 className="flex items-center gap-2 text-xl font-semibold">
        <CycleIcon size={18} /> {t("Cycles")}
      </h1>
      <p className="mt-1 text-sm text-muted">
        {t("Fixed work periods (sprints). Add issues to a cycle and track progress; when it ends, move what's left to the next one.")}
      </p>

      <form
        className="mt-5 flex flex-col gap-2 rounded-lg border border-line bg-panel p-3 sm:flex-row sm:items-center"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <input className="input sm:flex-1" placeholder={t("Name (optional, e.g. Beta launch)")} value={name} onChange={(e) => setName(e.target.value)} />
        <label className="flex items-center gap-2 text-sm text-muted">
          {t("Duration")}
          <select className="input w-auto" value={weeks} onChange={(e) => setWeeks(Number(e.target.value))}>
            {[1, 2, 3, 4].map((w) => (
              <option key={w} value={w}>
                {tn(w, "{n} week", "{n} weeks")}
              </option>
            ))}
          </select>
        </label>
        <button className="btn btn-primary justify-center" disabled={create.isPending}>
          + {t("New cycle")}
        </button>
      </form>
      <p className="mt-1.5 text-xs text-muted">{t("Starts the day after the last cycle (or today).")}</p>
      {create.error && <p className="mt-2 text-sm text-red-400">{create.error.message}</p>}

      {isLoading && <p className="mt-8 text-muted">{t("Loading…")}</p>}
      {cycles?.length === 0 && <p className="mt-8 text-center text-muted">{t("No cycles yet. Create the first one above.")}</p>}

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
                      {fmtRange(c.startsAt, c.endsAt)} · {tn(c.days, "{n} day", "{n} days")}
                    </span>
                    <span className="ml-auto text-sm tabular-nums">{c.progress}%</span>
                  </div>
                  <div className="mt-3">
                    <CycleProgress cycle={c} />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted">
                    <span>{tn(c.issues.total, "{n} issue", "{n} issues")}</span>
                    <span>{t("{n} done", { n: c.issues.completed })}</span>
                    <span>{t("{n} in progress", { n: c.issues.started })}</span>
                    <span>{t("{n} to do", { n: c.issues.open - c.issues.started })}</span>
                    <span className="ml-auto flex gap-3">
                      <Link to={`/p/${key}?cycle=${c.id}`} className="hover:text-fg">
                        {t("View issues")}
                      </Link>
                      {c.status !== "upcoming" && c.issues.open > 0 && (
                        <button
                          className="hover:text-fg"
                          disabled={rollover.isPending}
                          onClick={() => rollover.mutate(c)}
                          title={t("Moves unfinished issues to the next cycle (creates one if needed)")}
                        >
                          {tn(c.issues.open, "Move {n} open issue to the next cycle →", "Move {n} open issues to the next cycle →")}
                        </button>
                      )}
                      <button
                        className="hover:text-red-400"
                        onClick={() =>
                          confirm(t("Delete {name}? Its {n} issue(s) will have no cycle (they are not deleted).", { name: c.displayName, n: c.issues.total })) &&
                          remove.mutate(c)
                        }
                      >
                        {t("Delete")}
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
