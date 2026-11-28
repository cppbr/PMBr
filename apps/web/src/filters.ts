import { N_, t } from "./i18n";
// Estado de filtros da lista de issues. Mesmo formato da API (apps/api/src/filters.ts),
// serializado na URL para que filtros sejam compartilháveis e sobrevivam ao recarregar.

export type Sort = "manual" | "priority" | "updated" | "created" | "due" | "title";
export type Due = "overdue" | "week" | "none" | "any";

export type Filters = {
  q?: string;
  status?: string[];
  priority?: number[];
  assignee?: string[];
  label?: string[];
  due?: Due;
  hideDone?: boolean;
  sort?: Sort;
  /** "current" | "upcoming" | "none" | id do ciclo */
  cycle?: string;
};

// rótulos são getters: traduzidos no idioma atual a cada leitura
const opt = <T>(value: T, label: string) => ({
  value,
  get label() {
    return t(label);
  },
});

export const SORT_OPTIONS: { value: Sort; label: string }[] = [
  opt<Sort>("manual", N_("Manual")),
  opt<Sort>("priority", N_("Priority")),
  opt<Sort>("updated", N_("Recently updated")),
  opt<Sort>("created", N_("Recently created")),
  opt<Sort>("due", N_("Due date")),
  opt<Sort>("title", N_("Title")),
];

export const DUE_OPTIONS: { value: Due; label: string }[] = [
  opt<Due>("overdue", N_("Overdue")),
  opt<Due>("week", N_("Next 7 days")),
  opt<Due>("any", N_("Has due date")),
  opt<Due>("none", N_("No due date")),
];

const LIST_KEYS = ["status", "assignee", "label"] as const;

const split = (v: string | null) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : undefined);

export function readFilters(sp: URLSearchParams): Filters {
  const f: Filters = {};
  if (sp.get("q")) f.q = sp.get("q")!;
  for (const k of LIST_KEYS) {
    const v = split(sp.get(k));
    if (v?.length) f[k] = v;
  }
  const pr = split(sp.get("priority"))?.map(Number).filter((n) => n >= 0 && n <= 4);
  if (pr?.length) f.priority = pr;
  const due = sp.get("due");
  if (DUE_OPTIONS.some((d) => d.value === due)) f.due = due as Due;
  const sort = sp.get("sort");
  if (SORT_OPTIONS.some((s) => s.value === sort) && sort !== "manual") f.sort = sort as Sort;
  if (sp.get("hideDone") === "true") f.hideDone = true;
  if (sp.get("cycle")) f.cycle = sp.get("cycle")!;
  return f;
}

/** Filtros → pares chave/valor (omite vazios). Serve para a URL e para a API. */
export function filterEntries(f: Filters): [string, string][] {
  const out: [string, string][] = [];
  if (f.q?.trim()) out.push(["q", f.q.trim()]);
  for (const k of LIST_KEYS) if (f[k]?.length) out.push([k, f[k]!.join(",")]);
  if (f.priority?.length) out.push(["priority", f.priority.join(",")]);
  if (f.due) out.push(["due", f.due]);
  if (f.cycle) out.push(["cycle", f.cycle]);
  if (f.hideDone) out.push(["hideDone", "true"]);
  if (f.sort && f.sort !== "manual") out.push(["sort", f.sort]);
  return out;
}

const normalize = (f: Filters) =>
  JSON.stringify(
    Object.fromEntries(
      filterEntries(f).map(([k, v]) => [k, k === "q" ? v : v.split(",").sort().join(",")]).sort(([a], [b]) => a.localeCompare(b)),
    ),
  );

export const sameFilters = (a: Filters, b: Filters) => normalize(a) === normalize(b);

/** Quantos filtros (não contando busca/ordenação) estão ativos. */
export const activeCount = (f: Filters) =>
  (f.status?.length ? 1 : 0) +
  (f.priority?.length ? 1 : 0) +
  (f.assignee?.length ? 1 : 0) +
  (f.label?.length ? 1 : 0) +
  (f.due ? 1 : 0) +
  (f.cycle ? 1 : 0) +
  (f.hideDone ? 1 : 0);
