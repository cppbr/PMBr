import { useEffect, useRef } from "react";
import { isTyping } from "./keys";

/**
 * Atalhos de teclado com um único listener global.
 *
 * keys: "c", "?", "mod+k" (Ctrl no Windows/Linux, ⌘ no Mac), "arrowdown", "enter", "escape",
 *       ou sequências separadas por espaço: "g i" (G e depois I em até 1s).
 * Componentes montados por último têm prioridade (ex.: a lista sobrepõe atalhos globais).
 */
export type Hotkey = {
  keys: string | string[];
  handler: (e: KeyboardEvent) => void;
  /** dispara mesmo com foco em campo de texto (ex.: mod+k) */
  allowInInput?: boolean;
  enabled?: boolean;
};

const registry: { current: Hotkey[] }[] = [];
let pending: string | null = null;
let pendingTimer: ReturnType<typeof setTimeout> | undefined;

export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
export const MOD_LABEL = isMac ? "⌘" : "Ctrl";

function combo(e: KeyboardEvent) {
  const k = e.key === " " ? "space" : e.key.toLowerCase();
  return `${e.ctrlKey || e.metaKey ? "mod+" : ""}${e.altKey ? "alt+" : ""}${k}`;
}

const keysOf = (h: Hotkey) => (Array.isArray(h.keys) ? h.keys : [h.keys]);

function onKeyDown(e: KeyboardEvent) {
  if (e.defaultPrevented || e.isComposing || ["shift", "control", "meta", "alt"].includes(e.key.toLowerCase())) return;
  const c = combo(e);
  const typing = isTyping(e.target);
  // mais recentes primeiro
  const active = registry
    .slice()
    .reverse()
    .flatMap((r) => r.current)
    .filter((h) => h.enabled !== false && (!typing || h.allowInInput));

  if (pending) {
    const full = `${pending} ${c}`;
    pending = null;
    clearTimeout(pendingTimer);
    const h = active.find((x) => keysOf(x).includes(full));
    if (h) {
      e.preventDefault();
      h.handler(e);
      return;
    }
  }

  const h = active.find((x) => keysOf(x).includes(c));
  if (h) {
    e.preventDefault();
    h.handler(e);
    return;
  }

  // início de sequência ("g" de "g i")
  if (!c.startsWith("mod+") && active.some((x) => keysOf(x).some((k) => k.startsWith(`${c} `)))) {
    pending = c;
    clearTimeout(pendingTimer);
    pendingTimer = setTimeout(() => (pending = null), 1000);
  }
}

let installed = false;

/** Registra atalhos enquanto o componente estiver montado. Os handlers podem mudar a cada render. */
export function useHotkeys(hotkeys: Hotkey[]) {
  const ref = useRef(hotkeys);
  ref.current = hotkeys;
  useEffect(() => {
    if (!installed) {
      window.addEventListener("keydown", onKeyDown);
      installed = true;
    }
    registry.push(ref);
    return () => {
      const i = registry.indexOf(ref);
      if (i !== -1) registry.splice(i, 1);
    };
  }, []);
}

/** Rótulo legível: "mod+k" → ["Ctrl", "K"], "g i" → ["G", "I"]. */
export function keyLabel(keys: string): string[] {
  return keys.split(/[ +]/).map((k) =>
    k === "mod" ? MOD_LABEL : k === "arrowdown" ? "↓" : k === "arrowup" ? "↑" : k === "enter" ? "Enter" : k === "escape" ? "Esc" : k.toUpperCase(),
  );
}
