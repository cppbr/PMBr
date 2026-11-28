import { useState } from "react";
import { Markdown } from "./Markdown";

type Props = {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  ariaLabel?: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLTextAreaElement>;
  onBlur?: React.FocusEventHandler<HTMLTextAreaElement>;
  /** conteúdo extra à direita das abas (ex.: botão de importar) */
  toolbar?: React.ReactNode;
};

/** Textarea de Markdown com abas Escrever / Visualizar. */
export function MarkdownEditor({ value, onChange, placeholder, className = "min-h-32", autoFocus, ariaLabel, onKeyDown, onBlur, toolbar }: Props) {
  const [tab, setTab] = useState<"write" | "preview">("write");
  const tabCls = (t: typeof tab) =>
    `rounded px-2 py-0.5 text-xs ${tab === t ? "bg-panel-2 text-fg" : "text-muted hover:text-fg"}`;
  return (
    <div className="rounded-md border border-line bg-panel focus-within:border-accent">
      <div className="flex items-center gap-1 border-b border-line px-2 py-1" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "write"} className={tabCls("write")} onClick={() => setTab("write")}>
          Escrever
        </button>
        <button type="button" role="tab" aria-selected={tab === "preview"} className={tabCls("preview")} onClick={() => setTab("preview")}>
          Visualizar
        </button>
        <span className="ml-auto flex items-center gap-1 text-xs text-muted">
          {toolbar}
          <span className="hidden sm:inline">Markdown</span>
        </span>
      </div>
      {tab === "write" ? (
        <textarea
          className={`block w-full resize-y bg-transparent px-3 py-2 text-base leading-relaxed outline-none placeholder:text-muted sm:text-sm ${className}`}
          aria-label={ariaLabel}
          placeholder={placeholder}
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={onBlur}
        />
      ) : (
        <div className={`px-3 py-2 ${className}`}>
          {value.trim() ? <Markdown>{value}</Markdown> : <p className="text-sm text-muted">Nada para visualizar.</p>}
        </div>
      )}
    </div>
  );
}
