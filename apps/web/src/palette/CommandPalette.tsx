import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { api, PRIORITIES, type Issue, type View } from "../api";
import { useAuth } from "../auth";
import { Avatar, PriorityIcon, StatusIcon } from "../components/icons";
import { filterEntries } from "../filters";
import { CycleIcon, fmtRange } from "../components/cycles";
import { useCycles, useProject, useProjects, useUpdateIssue, useUsers } from "../hooks";
import { keyLabel } from "../hotkeys";
import { fuzzyScore } from "./fuzzy";
import { copyText, usePalette, type Command, type PalettePage } from "./PaletteProvider";
import { t } from "../i18n";

const Glyph = ({ children }: { children: ReactNode }) => (
  <span className="flex h-4 w-4 shrink-0 items-center justify-center text-muted" aria-hidden>
    {children}
  </span>
);

export function Kbd({ k }: { k: string }) {
  return (
    <span className="flex gap-1">
      {keyLabel(k).map((p, i) => (
        <kbd key={i} className="min-w-5 rounded border border-line bg-panel px-1 text-center font-sans text-[11px] text-muted">
          {p}
        </kbd>
      ))}
    </span>
  );
}

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setV(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return v;
}

const PAGE_TITLES = {
  status: () => t("Change status"),
  priority: () => t("Change priority"),
  assignee: () => t("Assign to"),
  cycle: () => t("Move to cycle"),
} as const;

export function CommandPalette({
  initialPage,
  contextIssue,
  currentProject,
  pageCommands,
  onClose,
  onAssignMe,
}: {
  initialPage: PalettePage;
  contextIssue: Issue | null;
  currentProject?: string;
  pageCommands: () => Command[];
  onClose: () => void;
  onAssignMe: (issue: Issue) => void;
}) {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const palette = usePalette();
  const update = useUpdateIssue();
  const [page, setPage] = useState<PalettePage>(initialPage);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const { data: projects = [] } = useProjects();
  const { data: users = [] } = useUsers();
  const { data: views = [] } = useQuery({
    queryKey: ["views", "all"],
    queryFn: () => api<{ views: View[] }>("/api/views").then((r) => r.views),
  });
  const targetIssue = page.id === "root" ? null : page.issue;
  const { data: targetProject } = useProject(targetIssue?.project.key ?? "");
  const { data: targetCycles = [] } = useCycles(page.id === "cycle" ? page.issue.project.key : undefined);

  // issues buscadas no servidor (só na página raiz, a partir de 2 caracteres)
  const q = useDebounced(query.trim(), 150);
  const { data: found = [], isFetching } = useQuery({
    queryKey: ["paletteSearch", q],
    queryFn: () =>
      api<{ issues: Issue[] }>(`/api/issues?q=${encodeURIComponent(q)}&limit=8&sort=updated`).then((r) => r.issues),
    enabled: page.id === "root" && q.length >= 2,
    staleTime: 5_000,
  });

  const go = (path: string) => () => navigate(path);
  const patch = (issue: Issue, p: Parameters<typeof update.mutate>[0]["patch"], msg: string) => () => {
    update.mutate({ identifier: issue.identifier, patch: p });
    palette.notify(msg);
  };

  const commands: Command[] = useMemo(() => {
    if (page.id === "status") {
      const i = page.issue;
      return (targetProject?.statuses ?? []).map((s) => ({
        id: `status-${s.id}`,
        section: `${i.identifier} · ${t("Status")}`,
        title: s.name,
        icon: <StatusIcon status={s} />,
        current: s.name === i.status.name,
        run: patch(i, { status: s.name }, `${i.identifier} → ${s.name}`),
      }));
    }
    if (page.id === "priority") {
      const i = page.issue;
      return [0, 1, 2, 3, 4].map((p) => ({
        id: `prio-${p}`,
        section: `${i.identifier} · ${t("Priority")}`,
        title: PRIORITIES[p]!.label,
        icon: <PriorityIcon priority={p} />,
        shortcut: String(p),
        current: p === i.priority,
        run: patch(i, { priority: p }, `${i.identifier} → ${PRIORITIES[p]!.label}`),
      }));
    }
    if (page.id === "cycle") {
      const i = page.issue;
      const sec = `${i.identifier} · ${t("Cycle")}`;
      return [
        {
          id: "cycle-none",
          section: sec,
          title: t("No cycle"),
          icon: <Glyph>∅</Glyph>,
          current: !i.cycle,
          run: patch(i, { cycle: null }, t("{id}: no cycle", { id: i.identifier })),
        },
        ...targetCycles
          .filter((c) => c.status !== "completed")
          .slice()
          .reverse()
          .map((c) => ({
            id: `cycle-${c.id}`,
            section: sec,
            title: c.status === "current" ? `${c.displayName} (${t("current")})` : c.displayName,
            keywords: `${c.number} ${c.status === "current" ? "atual current" : "proximo next"}`,
            icon: <CycleIcon />,
            meta: fmtRange(c.startsAt, c.endsAt),
            current: i.cycle?.id === c.id,
            run: patch(i, { cycle: c.id }, `${i.identifier} → ${c.displayName}`),
          })),
      ];
    }
    if (page.id === "assignee") {
      const i = page.issue;
      return [
        {
          id: "assign-none",
          section: `${i.identifier} · ${t("Assignee")}`,
          title: t("No assignee"),
          icon: <Avatar user={null} size={16} />,
          current: !i.assignee,
          run: patch(i, { assigneeId: null }, t("{id}: no assignee", { id: i.identifier })),
        },
        ...users.map((u) => ({
          id: `assign-${u.id}`,
          section: `${i.identifier} · ${t("Assignee")}`,
          title: u.id === user?.id ? `${u.name} (${t("you")})` : u.name,
          keywords: u.email,
          icon: <Avatar user={u} size={16} />,
          current: i.assignee?.id === u.id,
          run: patch(i, { assigneeId: u.id }, `${i.identifier} → ${u.name}`),
        })),
      ];
    }

    const list: Command[] = [];
    const ci = contextIssue;
    if (ci) {
      const sec = t("Issue {id}", { id: ci.identifier });
      list.push(
        { id: "ci-status", section: sec, title: t("Change status…"), keywords: "status mover change", icon: <StatusIcon status={ci.status} />, shortcut: "s", page: { id: "status", issue: ci } },
        { id: "ci-prio", section: sec, title: t("Change priority…"), keywords: "priority prioridade", icon: <PriorityIcon priority={ci.priority} />, shortcut: "p", page: { id: "priority", issue: ci } },
        { id: "ci-assign", section: sec, title: t("Assign to…"), keywords: "assignee responsavel atribuir", icon: <Avatar user={ci.assignee} size={16} />, shortcut: "a", page: { id: "assignee", issue: ci } },
        { id: "ci-cycle", section: sec, title: t("Move to cycle…"), keywords: "cycle sprint ciclo", icon: <CycleIcon />, page: { id: "cycle", issue: ci } },
        { id: "ci-me", section: sec, title: t("Assign to me"), keywords: "assign me eu atribuir mim", icon: <Avatar user={user} size={16} />, shortcut: "i", run: () => onAssignMe(ci) },
        { id: "ci-open", section: sec, title: t("Open {id}", { id: ci.identifier }), icon: <Glyph>↗</Glyph>, run: go(`/issue/${ci.identifier}`) },
        {
          id: "ci-link",
          section: sec,
          title: t("Copy link"),
          keywords: "url share compartilhar copiar",
          icon: <Glyph>🔗</Glyph>,
          run: async () => palette.notify((await copyText(`${location.origin}/issue/${ci.identifier}`)) ? t("Link copied") : t("Could not copy")),
        },
        {
          id: "ci-id",
          section: sec,
          title: t("Copy identifier ({id})", { id: ci.identifier }),
          icon: <Glyph>#</Glyph>,
          run: async () => palette.notify((await copyText(ci.identifier)) ? t("{id} copied", { id: ci.identifier }) : t("Could not copy")),
        },
      );
    }

    list.push(...pageCommands());

    list.push(
      {
        id: "new-issue",
        section: t("Create"),
        title: currentProject ? t("New issue in {key}", { key: currentProject }) : t("New issue"),
        keywords: "criar create issue tarefa",
        icon: <Glyph>+</Glyph>,
        shortcut: "c",
        run: () => palette.openNewIssue({ project: currentProject }),
      },
      { id: "new-project", section: t("Create"), title: t("New project"), keywords: "criar create project", icon: <Glyph>+</Glyph>, run: palette.openNewProject },
      { id: "nav-mine", section: t("Navigate"), title: t("My issues"), keywords: "ir inicio my", icon: <Glyph>→</Glyph>, shortcut: "g i", run: go("/") },
      { id: "nav-all", section: t("Navigate"), title: t("All issues"), keywords: "ir buscar all", icon: <Glyph>→</Glyph>, shortcut: "g a", run: go("/issues") },
      ...(currentProject
        ? [
            {
              id: "nav-cycles",
              section: t("Navigate"),
              title: t("{key} cycles", { key: currentProject }),
              keywords: "sprint cycles ciclo",
              icon: <CycleIcon />,
              run: go(`/p/${currentProject}/cycles`),
            },
            {
              id: "nav-current-cycle",
              section: t("Navigate"),
              title: t("Current cycle issues ({key})", { key: currentProject }),
              keywords: "sprint current atual ciclo",
              icon: <CycleIcon />,
              run: go(`/p/${currentProject}?cycle=current`),
            },
          ]
        : []),
      { id: "nav-settings", section: t("Navigate"), title: t("Settings"), keywords: "ir tokens senha settings", icon: <Glyph>→</Glyph>, shortcut: "g s", run: go("/settings") },
      ...projects.map((p) => ({
        id: `proj-${p.key}`,
        section: t("Projects"),
        title: p.name,
        keywords: `projeto ${p.key}`,
        icon: <span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />,
        run: go(`/p/${p.key}`),
      })),
      ...views.map((v) => {
        const qs = new URLSearchParams([...filterEntries(v.filters), ["view", v.id]]);
        return {
          id: `view-${v.id}`,
          section: t("Views"),
          title: v.project ? `${v.name} · ${v.project.key}` : v.name,
          keywords: "visao view filtro",
          icon: <Glyph>◇</Glyph>,
          run: go(v.project ? `/p/${v.project.key}?${qs}` : `/issues?${qs}`),
        };
      }),
      { id: "help", section: t("General"), title: t("Keyboard shortcuts"), keywords: "ajuda help shortcuts", icon: <Glyph>?</Glyph>, shortcut: "?", run: palette.openShortcuts },
      { id: "logout", section: t("General"), title: t("Sign out"), keywords: "logout", icon: <Glyph>⎋</Glyph>, run: logout },
    );
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, targetProject, targetCycles, users, user, contextIssue, projects, views, currentProject]);

  // Filtra/ordena; seções ordenadas pelo melhor resultado. Issues do servidor entram por último na raiz.
  const groups = useMemo(() => {
    const scored = commands
      .map((c) => {
        // título pesa mais que palavras-chave (sinônimos)
        const st = fuzzyScore(query, c.title);
        const sk = c.keywords ? fuzzyScore(query, c.keywords) : null;
        const s = st === null && sk === null ? null : Math.max(st ?? -Infinity, sk === null ? -Infinity : sk / 2);
        return { c, s };
      })
      .filter((x) => x.s !== null) as { c: Command; s: number }[];
    if (query.trim()) scored.sort((a, b) => b.s - a.s);

    const sections = new Map<string, Command[]>();
    for (const { c } of scored) sections.set(c.section, [...(sections.get(c.section) ?? []), c]);

    if (page.id === "root" && q.length >= 2 && found.length) {
      sections.set(
        "Issues",
        found.map((i) => ({
          id: `issue-${i.id}`,
          section: "Issues",
          title: i.title,
          icon: <StatusIcon status={i.status} />,
          keywords: i.identifier,
          run: go(`/issue/${i.identifier}`),
          meta: i.identifier,
        })),
      );
    }
    return [...sections.entries()];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commands, query, found, q, page.id]);

  const flat = groups.flatMap(([, cs]) => cs);

  // ao trocar de página/consulta, seleciona o primeiro (ou a opção atual nas subpáginas)
  useEffect(() => {
    const cur = query ? -1 : flat.findIndex((c) => c.current);
    setActive(cur >= 0 ? cur : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, query, flat.length]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  useEffect(() => inputRef.current?.focus(), [page]);

  const run = async (c: Command | undefined) => {
    if (!c) return;
    if (c.page) {
      setPage(c.page);
      setQuery("");
      return;
    }
    onClose();
    await c.run?.();
  };

  const back = () => {
    if (page.id !== "root" && initialPage.id === "root") {
      setPage({ id: "root" });
      setQuery("");
    } else onClose();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown" || (e.key === "n" && e.ctrlKey)) {
      e.preventDefault();
      setActive((a) => (flat.length ? (a + 1) % flat.length : 0));
    } else if (e.key === "ArrowUp" || (e.key === "p" && e.ctrlKey)) {
      e.preventDefault();
      setActive((a) => (flat.length ? (a - 1 + flat.length) % flat.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      void run(flat[active]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      back();
    } else if (e.key === "Backspace" && !query && page.id !== "root") {
      e.preventDefault();
      back();
    } else if (page.id === "priority" && !query && /^[0-4]$/.test(e.key)) {
      // atalho numérico na página de prioridade
      e.preventDefault();
      void run(flat.find((c) => c.shortcut === e.key));
    }
  };

  let index = -1;
  const placeholder =
    page.id === "root" ? t("Type a command or search issues…") : `${PAGE_TITLES[page.id]()} ${page.issue.identifier}…`;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center bg-black/60 px-3 pt-[8vh] sm:pt-[14vh]"
      onMouseDown={onClose}
      data-palette
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("Command palette")}
        data-palette
        className="flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-line bg-panel shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-line px-4">
          {page.id !== "root" && (
            <span className="shrink-0 rounded bg-panel-2 px-1.5 py-0.5 font-mono text-xs text-muted">{page.issue.identifier}</span>
          )}
          <input
            ref={inputRef}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={flat[active] ? `palette-opt-${active}` : undefined}
            aria-autocomplete="list"
            className="h-12 w-full bg-transparent text-base outline-none placeholder:text-muted"
            placeholder={placeholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
          />
          {isFetching && <span className="text-xs text-muted">…</span>}
        </div>
        <div ref={listRef} id="palette-list" role="listbox" aria-label={t("Results")} className="overflow-y-auto p-1.5">
          {groups.map(([section, cs]) => (
            <div key={section} role="group" aria-label={section}>
              <div className="px-2.5 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-muted">{section}</div>
              {cs.map((c) => {
                index++;
                const i = index;
                const meta = c.meta;
                return (
                  <div
                    key={c.id}
                    id={`palette-opt-${i}`}
                    role="option"
                    aria-selected={i === active}
                    data-index={i}
                    className={`flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-sm ${
                      i === active ? "bg-panel-2 text-fg" : "text-fg/85"
                    }`}
                    onMouseMove={() => i !== active && setActive(i)}
                    onClick={() => void run(c)}
                  >
                    {c.icon ?? <Glyph>·</Glyph>}
                    <span className="min-w-0 flex-1 truncate">{c.title}</span>
                    {meta && <span className="font-mono text-xs text-muted">{meta}</span>}
                    {c.current && <span className="text-accent" aria-label={t("current")}>✓</span>}
                    {c.shortcut && (
                      <span className="hidden sm:inline">
                        <Kbd k={c.shortcut} />
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
          {flat.length === 0 && (
            <p className="px-3 py-6 text-center text-sm text-muted">
              {q.length >= 2 && isFetching ? t("Searching…") : t("Nothing found.")}
            </p>
          )}
        </div>
        <div className="hidden items-center gap-4 border-t border-line px-4 py-2 text-[11px] text-muted sm:flex">
          <span className="flex items-center gap-1">
            <Kbd k="arrowup" />
            <Kbd k="arrowdown" /> {t("navigate")}
          </span>
          <span className="flex items-center gap-1">
            <Kbd k="enter" /> {t("run")}
          </span>
          <span className="flex items-center gap-1">
            <Kbd k="escape" /> {page.id === "root" || initialPage.id !== "root" ? t("close") : t("back")}
          </span>
        </div>
      </div>
    </div>
  );
}
