import { Fragment, useSyncExternalStore } from "react";
import { ptBR } from "./pt-BR";

/*
 * i18n no estilo gettext: o texto em inglês no código é a chave — t("My issues") —
 * e cada idioma tem um arquivo com as traduções (./pt-BR.ts). Sem tradução, vale o inglês.
 * `npm run i18n:check -w @pmbr/web` lista chaves sem tradução e traduções órfãs.
 *
 * Idioma: preferência do usuário (salva na API) > escolha local > idioma do navegador.
 * Trocar o idioma remonta as páginas (<LocaleRoot>), então t() pode ser chamado em qualquer lugar.
 */

export type Locale = "en" | "pt-BR";
export const LOCALES: { value: Locale; label: string }[] = [
  { value: "en", label: "English" },
  { value: "pt-BR", label: "Português (Brasil)" },
];

const DICTS: Record<Locale, Record<string, string>> = { en: {}, "pt-BR": ptBR };
const PREF_KEY = "pmbr.locale";

const isLocale = (v: unknown): v is Locale => v === "en" || v === "pt-BR";

export function browserLocale(): Locale {
  const langs = typeof navigator !== "undefined" ? (navigator.languages ?? [navigator.language]) : [];
  for (const l of langs) {
    if (/^pt\b/i.test(l)) return "pt-BR";
    if (/^en\b/i.test(l)) return "en";
  }
  return "en";
}

function readPref(): Locale | null {
  try {
    const v = localStorage.getItem(PREF_KEY);
    return isLocale(v) ? v : null;
  } catch {
    return null;
  }
}

let pref: Locale | null = readPref();
let current: Locale = pref ?? browserLocale();
const listeners = new Set<() => void>();
if (typeof document !== "undefined") document.documentElement.lang = current;

export const getLocale = () => current;
/** preferência explícita (null = seguir o navegador) */
export const getLocalePref = () => pref;

export function setLocale(next: string | null | undefined) {
  pref = isLocale(next) ? next : null;
  try {
    if (pref) localStorage.setItem(PREF_KEY, pref);
    else localStorage.removeItem(PREF_KEY);
  } catch {
    /* ignore */
  }
  const resolved = pref ?? browserLocale();
  if (resolved === current) return;
  current = resolved;
  document.documentElement.lang = current;
  listeners.forEach((f) => f());
}

type Vars = Record<string, string | number>;

/** Marca um texto para tradução sem traduzir agora (tabelas traduzidas depois com t(x)). */
export const N_ = <T extends string>(msg: T) => msg;

/** Traduz `msg` (texto em inglês) e troca {variáveis}. */
export function t(msg: string, vars?: Vars): string {
  const s = DICTS[current][msg] ?? msg;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}

/** Plural: tn(n, "{n} issue", "{n} issues"). */
export function tn(n: number, one: string, other: string, vars?: Vars) {
  const form = new Intl.PluralRules(current).select(n) === "one" ? one : other;
  return t(form, { n: fmtNumber(n), ...vars });
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};
export const useLocale = () => useSyncExternalStore(subscribe, getLocale);

/** Remonta os filhos quando o idioma muda. */
export function LocaleRoot({ children }: { children: React.ReactNode }) {
  const locale = useLocale();
  return <Fragment key={locale}>{children}</Fragment>;
}

// ---- formatação (Intl) ----

export const fmtNumber = (n: number) => new Intl.NumberFormat(current).format(n);

/** Data e hora de um instante (comentários, histórico). */
export const fmtDateTime = (d: string | Date) =>
  new Date(d).toLocaleString(current, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

/** Datas "de dia" ficam como meia-noite UTC: formatar sempre em UTC. */
export const fmtDay = (d: string | Date, opts: Intl.DateTimeFormatOptions = { day: "2-digit", month: "short" }) =>
  new Date(d).toLocaleDateString(current, { ...opts, timeZone: "UTC" });
