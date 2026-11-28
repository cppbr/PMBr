import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { getToken } from "./api";
import { N_, t } from "./i18n";

export type ChangeEvent = {
  resource: "issues" | "comments" | "projects" | "views" | "cycles";
  action: "created" | "updated" | "deleted";
  identifier?: string;
  project?: string;
  actor: { id: string; name: string } | null;
  at: string;
};

export type RealtimeStatus = "connecting" | "live" | "offline";

/** Sem nenhum dado (nem ping) por este tempo, a conexão é considerada morta. */
const STALE_MS = 25_000;

/** Quais consultas cada tipo de evento deixa desatualizadas. */
function keysFor(e: ChangeEvent): QueryKey[] {
  const id = e.identifier;
  switch (e.resource) {
    case "issues":
    case "comments":
      return [
        ["issues"],
        ["projects"], // contagem de abertas na sidebar
        ["paletteSearch"],
        ["cycles"],
        ...(id ? [["issue", id], ["comments", id], ["activity", id]] : []),
      ];
    case "projects":
      // /api/projects/:key/cycles também cai aqui
      return [["projects"], ["project"], ["statusOptions"], ["labelOptions"], ["issues"], ["cycles"]];
    case "views":
      return [["views"]];
    case "cycles":
      return [["cycles"], ["cycle"], ["issues"], ["project"]];
  }
}

const MESSAGES: Record<string, string> = {
  "issues:created": N_("{actor} created {id}"),
  "issues:updated": N_("{actor} updated {id}"),
  "issues:deleted": N_("{actor} deleted {id}"),
  "comments:created": N_("{actor} commented on {id}"),
};

/** Texto do aviso para mudanças feitas por OUTRA pessoa/IA (null = sem aviso). */
export function describeChange(e: ChangeEvent): string | null {
  const msg = MESSAGES[`${e.resource}:${e.action}`];
  if (!msg || !e.actor) return null;
  return t(msg, { actor: e.actor.name, id: e.identifier ?? t("an issue") });
}

/**
 * Conecta em /api/events (SSE) e mantém o cache do React Query em dia.
 * Usa fetch + stream em vez de EventSource porque EventSource não envia o header Authorization.
 * Reconecta com recuo exponencial; ao reconectar, recarrega tudo (pode ter perdido eventos).
 */
export function useRealtime(userId: string | undefined, onRemoteChange?: (e: ChangeEvent) => void) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<RealtimeStatus>("connecting");
  const onRemote = useRef(onRemoteChange);
  onRemote.current = onRemoteChange;

  useEffect(() => {
    if (!userId) return;
    let stopped = false;
    let ctrl: AbortController | undefined;
    let attempt = 0;
    let connectedBefore = false;

    // várias mudanças seguidas (ex.: arrastar card) viram uma única rodada de invalidação
    const pending = new Map<string, QueryKey>();
    let flushTimer: ReturnType<typeof setTimeout> | undefined;
    const schedule = (keys: QueryKey[]) => {
      for (const k of keys) pending.set(JSON.stringify(k), k);
      clearTimeout(flushTimer);
      flushTimer = setTimeout(() => {
        for (const k of pending.values()) void qc.invalidateQueries({ queryKey: k });
        pending.clear();
      }, 150);
    };

    const handle = (e: ChangeEvent) => {
      schedule(keysFor(e));
      if (e.actor && e.actor.id !== userId) onRemote.current?.(e);
    };

    async function connect() {
      while (!stopped) {
        setStatus("connecting");
        ctrl = new AbortController();
        try {
          const res = await fetch("/api/events", {
            headers: { Authorization: `Bearer ${getToken()}` },
            signal: ctrl.signal,
          });
          if (res.status === 401) return setStatus("offline"); // sessão expirou: não insistir
          if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
          setStatus("live");
          attempt = 0;
          if (connectedBefore) void qc.invalidateQueries(); // pode ter perdido eventos
          connectedBefore = true;

          const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
          let buf = "";
          // cão de guarda: o servidor manda ping a cada 10s; sem nada por STALE_MS, a conexão está
          // "pendurada" (servidor caiu atrás de um proxy) → aborta e reconecta
          let watchdog = setTimeout(() => ctrl?.abort(), STALE_MS);
          for (;;) {
            const { value, done } = await reader.read();
            clearTimeout(watchdog);
            if (done) break;
            watchdog = setTimeout(() => ctrl?.abort(), STALE_MS);
            buf += value;
            let i: number;
            while ((i = buf.indexOf("\n\n")) >= 0) {
              const chunk = buf.slice(0, i);
              buf = buf.slice(i + 2);
              if (/^event: /m.test(chunk)) continue; // "hello" etc.
              const data = chunk
                .split("\n")
                .filter((l) => l.startsWith("data:"))
                .map((l) => l.slice(5).trim())
                .join("");
              if (data) {
                try {
                  handle(JSON.parse(data) as ChangeEvent);
                } catch {
                  /* evento malformado: ignora */
                }
              }
            }
          }
        } catch {
          /* rede caiu ou abortado */
        }
        if (stopped) return;
        setStatus("offline");
        const delay = Math.min(30_000, 1000 * 2 ** attempt++) * (0.75 + Math.random() * 0.5);
        await new Promise((r) => setTimeout(r, delay));
      }
    }
    void connect();

    return () => {
      stopped = true;
      ctrl?.abort();
      clearTimeout(flushTimer);
    };
  }, [userId, qc]);

  return status;
}
