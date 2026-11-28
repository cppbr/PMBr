import { useEffect, useRef, useState, type ReactNode } from "react";
import { PRIORITIES, type LabelOption, type StatusOption, type User } from "../api";
import { useHotkeys } from "../hotkeys";
import { activeCount, DUE_OPTIONS, SORT_OPTIONS, type Due, type Filters, type Sort } from "../filters";
import { Avatar, PriorityIcon, StatusIcon } from "./icons";
import { t, tn } from "../i18n";

type Option<T> = { value: T; label: string; icon?: ReactNode };

function useClickOutside(ref: React.RefObject<HTMLElement | null>, onOutside: () => void, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && onOutside();
    const k = (e: KeyboardEvent) => e.key === "Escape" && onOutside();
    document.addEventListener("mousedown", h);
    document.addEventListener("keydown", k);
    return () => {
      document.removeEventListener("mousedown", h);
      document.removeEventListener("keydown", k);
    };
  }, [ref, onOutside, active]);
}

/** Botão de filtro com menu de múltipla escolha (OU dentro do campo). */
function MultiFilter<T extends string | number>({
  label,
  options,
  selected,
  onChange,
}: {
  label: string;
  options: Option<T>[];
  selected?: T[];
  onChange: (update: (prev: T[] | undefined) => T[] | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useClickOutside(ref, () => setOpen(false), open);
  const sel = selected ?? [];
  const shown = options.filter((o) => o.label.toLowerCase().includes(search.toLowerCase()));
  const summary =
    sel.length === 0 ? "" : sel.length === 1 ? options.find((o) => o.value === sel[0])?.label ?? String(sel[0]) : `${sel.length}`;

  const toggle = (v: T) =>
    onChange((prev = []) => {
      const next = prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v];
      return next.length ? next : undefined;
    });

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className={`chip h-8 gap-1 sm:h-7 ${sel.length ? "border-accent/60 bg-accent/10 text-fg" : "hover:text-fg"}`}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        {label}
        {summary && <span className="max-w-32 truncate font-medium">: {summary}</span>}
        {sel.length > 0 && (
          <span
            role="button"
            aria-label={t("Clear {filter}", { filter: label })}
            className="ml-0.5 text-muted hover:text-fg"
            onClick={(e) => {
              e.stopPropagation();
              onChange(() => undefined);
            }}
          >
            ×
          </span>
        )}
      </button>
      {open && (
        <div className="absolute left-0 top-8 z-40 w-60 max-w-[calc(100vw-2rem)] rounded-lg border border-line bg-panel p-1 shadow-2xl">
          {options.length > 7 && (
            <input
              autoFocus
              className="input mb-1 py-1 text-xs"
              placeholder={t("Filter…")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          )}
          <ul className="max-h-72 overflow-y-auto">
            {shown.map((o) => (
              <li key={String(o.value)}>
                <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-2.5 text-sm hover:bg-panel-2 sm:py-1.5">
                  <input type="checkbox" checked={sel.includes(o.value)} onChange={() => toggle(o.value)} />
                  {o.icon}
                  <span className="truncate">{o.label}</span>
                </label>
              </li>
            ))}
            {shown.length === 0 && <li className="px-2 py-1.5 text-xs text-muted">{t("Nothing found")}</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

function SingleFilter<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Option<T>[];
  value?: T;
  onChange: (update: (prev: T | undefined) => T | undefined) => void;
}) {
  // escolha única: marcar uma opção substitui a anterior; desmarcar limpa
  return (
    <MultiFilter<T>
      label={label}
      options={options}
      selected={value ? [value] : undefined}
      onChange={(u) => onChange((prev) => u(prev ? [prev] : undefined)?.filter((x) => x !== prev)[0])}
    />
  );
}

/** Campo de busca com debounce e atalho "/". */
function SearchBox({ value, onChange }: { value?: string; onChange: (q: string | undefined) => void }) {
  const [text, setText] = useState(value ?? "");
  const ref = useRef<HTMLInputElement>(null);
  const first = useRef(true);

  useEffect(() => setText(value ?? ""), [value]);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const timer = setTimeout(() => {
      if ((text.trim() || undefined) !== (value || undefined)) onChange(text.trim() || undefined);
    }, 250);
    return () => clearTimeout(timer);
  }, [text]); // eslint-disable-line react-hooks/exhaustive-deps

  useHotkeys([{ keys: "/", handler: () => ref.current?.focus() }]);

  return (
    <div className="relative w-full sm:w-auto">
      <input
        ref={ref}
        type="search"
        className="input h-9 w-full py-0 pr-7 sm:h-7 sm:w-56 sm:text-xs"
        placeholder={t("Search title, description, comments…  /")}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            setText("");
            onChange(undefined);
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      {text && (
        <button
          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted hover:text-fg"
          aria-label={t("Clear search")}
          onClick={() => {
            setText("");
            onChange(undefined);
          }}
        >
          ×
        </button>
      )}
    </div>
  );
}

export function FilterBar({
  filters,
  onChange,
  statuses,
  labels,
  users,
  total,
  right,
  cycles,
}: {
  /** opções do filtro de ciclo (atual/próximos/sem + ciclos do projeto) */
  cycles?: { value: string; label: string }[];
  filters: Filters;
  /** Sempre recebe um atualizador (ver setFilters em IssueExplorer). */
  onChange: (update: (cur: Filters) => Filters) => void;
  statuses: StatusOption[];
  labels: LabelOption[];
  users: User[];
  total?: number;
  right?: ReactNode;
}) {
  type Upd<K extends keyof Filters> = Filters[K] | ((prev: Filters[K]) => Filters[K]);
  const set = <K extends keyof Filters>(k: K, u: Upd<K>) =>
    onChange((cur) => ({ ...cur, [k]: typeof u === "function" ? (u as (p: Filters[K]) => Filters[K])(cur[k]) : u }));
  const n = activeCount(filters) + (filters.q ? 1 : 0);

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-2 md:px-6">
      <SearchBox value={filters.q} onChange={(q) => set("q", q)} />
      <MultiFilter
        label="Status"
        options={statuses.map((s) => ({ value: s.name, label: s.name, icon: <StatusIcon status={s} /> }))}
        selected={filters.status}
        onChange={(v) => set("status", v)}
      />
      <MultiFilter
        label={t("Priority")}
        options={[1, 2, 3, 4, 0].map((p) => ({
          value: p,
          label: PRIORITIES[p]!.label,
          icon: <PriorityIcon priority={p} />,
        }))}
        selected={filters.priority}
        onChange={(v) => set("priority", v)}
      />
      <MultiFilter
        label={t("Assignee")}
        options={[
          { value: "me", label: t("Me") },
          { value: "none", label: t("No assignee"), icon: <Avatar user={null} size={16} /> },
          ...users.map((u) => ({ value: u.email, label: u.name, icon: <Avatar user={u} size={16} /> })),
        ]}
        selected={filters.assignee}
        onChange={(v) => set("assignee", v)}
      />
      <MultiFilter
        label="Label"
        options={labels.map((l) => ({
          value: l.name,
          label: l.name,
          icon: <span className="h-2 w-2 rounded-full" style={{ background: l.color }} />,
        }))}
        selected={filters.label}
        onChange={(v) => set("label", v)}
      />
      <SingleFilter<Due> label={t("Due date")} options={DUE_OPTIONS} value={filters.due} onChange={(v) => set("due", v)} />
      {cycles && cycles.length > 0 && (
        <SingleFilter<string> label={t("Cycle")} options={cycles} value={filters.cycle} onChange={(v) => set("cycle", v)} />
      )}
      <label className="flex items-center gap-1.5 text-xs text-muted">
        <input type="checkbox" checked={!!filters.hideDone} onChange={(e) => set("hideDone", e.target.checked || undefined)} />
        {t("Hide completed")}
      </label>
      {n > 0 && (
        <button className="text-xs text-muted underline-offset-2 hover:text-fg hover:underline" onClick={() => onChange((cur) => ({ sort: cur.sort }))}>
          {t("Clear filters")}
        </button>
      )}
      <div className="ml-auto flex items-center gap-2">
        {total !== undefined && <span className="text-xs text-muted">{tn(total, "{n} issue", "{n} issues")}</span>}
        <label className="flex items-center gap-1 text-xs text-muted">
          {t("Sort")}
          <select
            className="input h-8 w-auto py-0 sm:h-7 sm:text-xs"
            value={filters.sort ?? "manual"}
            onChange={(e) => set("sort", e.target.value === "manual" ? undefined : (e.target.value as Sort))}
          >
            {SORT_OPTIONS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        {right}
      </div>
    </div>
  );
}
