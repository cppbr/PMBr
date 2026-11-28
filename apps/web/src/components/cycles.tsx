import type { Cycle, CycleStatus } from "../api";

/** "2026-11-28" → "28 nov" (datas de dia são UTC; não converter para o fuso local) */
export const fmtDay = (d: string) =>
  new Date(`${d}T00:00:00Z`).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" }).replace(".", "");

export const fmtRange = (a: string, b: string) => `${fmtDay(a)} – ${fmtDay(b)}`;

export function CycleIcon({ size = 13 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 14 14" aria-hidden className="shrink-0">
      <circle cx="7" cy="7" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
      <path d="M7 3.8V7l2.2 1.4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

const STATUS_LABEL: Record<CycleStatus, string> = { current: "Atual", upcoming: "Próximo", completed: "Concluído" };
const STATUS_CLS: Record<CycleStatus, string> = {
  current: "border-accent/50 bg-accent/15 text-fg",
  upcoming: "border-line text-muted",
  completed: "border-line text-muted",
};

export const CycleStatusBadge = ({ status }: { status: CycleStatus }) => (
  <span className={`rounded-full border px-2 py-0.5 text-[11px] ${STATUS_CLS[status]}`}>{STATUS_LABEL[status]}</span>
);

/** Barra de progresso: concluídas (cheio) + em andamento (meio-tom). Canceladas ficam fora do total. */
export function CycleProgress({ cycle }: { cycle: Cycle }) {
  const scope = cycle.issues.total - cycle.issues.canceled;
  const done = scope ? (cycle.issues.completed / scope) * 100 : 0;
  const started = scope ? (cycle.issues.started / scope) * 100 : 0;
  return (
    <div
      className="flex h-1.5 w-full overflow-hidden rounded-full bg-line"
      role="progressbar"
      aria-valuenow={cycle.progress}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`${cycle.displayName}: ${cycle.progress}% concluído`}
    >
      <div className="bg-accent" style={{ width: `${done}%` }} />
      <div className="bg-amber-400/70" style={{ width: `${started}%` }} />
    </div>
  );
}
