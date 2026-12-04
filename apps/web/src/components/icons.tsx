import type { Status, User } from "../api";
import { t } from "../i18n";

export function StatusIcon({ status, size = 14 }: { status: Pick<Status, "type" | "color">; size?: number }) {
  const c = status.color;
  const r = 6;
  const common = { width: size, height: size, viewBox: "0 0 14 14", className: "shrink-0" };
  switch (status.type) {
    case "backlog":
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r={r} fill="none" stroke={c} strokeWidth="1.5" strokeDasharray="2 2" />
        </svg>
      );
    case "unstarted":
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r={r} fill="none" stroke={c} strokeWidth="1.5" />
        </svg>
      );
    case "started":
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r={r} fill="none" stroke={c} strokeWidth="1.5" />
          <path d="M7 3 A4 4 0 0 1 7 11 Z" fill={c} />
        </svg>
      );
    case "completed":
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r="7" fill={c} />
          <path d="M4 7.2 6.1 9.2 10 5" fill="none" stroke="#0f1011" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case "canceled":
      return (
        <svg {...common}>
          <circle cx="7" cy="7" r="7" fill={c} />
          <path d="M4.8 4.8 9.2 9.2M9.2 4.8 4.8 9.2" stroke="#0f1011" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
  }
}

export function PriorityIcon({ priority, size = 14 }: { priority: number; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 14 14", className: "shrink-0" };
  if (priority === 0)
    return (
      <svg {...common}>
        {[2, 6, 10].map((x) => (
          <rect key={x} x={x} y="6.25" width="2" height="1.5" rx="0.5" fill="#8a8f98" />
        ))}
      </svg>
    );
  if (priority === 1)
    return (
      <svg {...common}>
        <rect x="1" y="1" width="12" height="12" rx="3" fill="#f97316" />
        <rect x="6.25" y="3.5" width="1.5" height="4.5" rx="0.5" fill="#0f1011" />
        <rect x="6.25" y="9" width="1.5" height="1.5" rx="0.5" fill="#0f1011" />
      </svg>
    );
  const filled = 5 - priority; // alta=3, média=2, baixa=1
  return (
    <svg {...common}>
      {[0, 1, 2].map((i) => (
        <rect
          key={i}
          x={1.5 + i * 4}
          y={9 - i * 3}
          width="3"
          height={3 + i * 3}
          rx="0.75"
          fill={i < filled ? "#e6e6e8" : "#3a3b40"}
        />
      ))}
    </svg>
  );
}

const palette = ["#6366f1", "#22c55e", "#f59e0b", "#ef4444", "#06b6d4", "#a855f7", "#ec4899"];

export function Avatar({ user, size = 20 }: { user: User | null; size?: number }) {
  if (!user)
    return (
      <span
        className="inline-block shrink-0 rounded-full border border-dashed border-muted"
        style={{ width: size, height: size }}
        title={t("No assignee")}
      />
    );
  const hash = [...user.id].reduce((a, ch) => a + ch.charCodeAt(0), 0);
  const initials = user.name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, background: palette[hash % palette.length], fontSize: size * 0.42 }}
      title={user.name}
    >
      {initials}
    </span>
  );
}

export function PencilIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path d="M11 2.5l2.5 2.5L5.5 13H3v-2.5L11 2.5z" strokeLinejoin="round" />
    </svg>
  );
}

export function PaperclipIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path
        d="M13.5 7.5l-5.6 5.6a3.5 3.5 0 01-5-5L8.6 2.4a2.3 2.3 0 013.3 3.3L6.2 11.4a1.2 1.2 0 01-1.7-1.7L9.7 4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function FileImportIcon({ size = 14 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden>
      <path d="M9 1.75H4.5a1 1 0 00-1 1v10.5a1 1 0 001 1h7a1 1 0 001-1V5.25L9 1.75z" strokeLinejoin="round" />
      <path d="M9 1.75v3.5h3.5M8 7.5v4.5M6 10l2 2 2-2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
