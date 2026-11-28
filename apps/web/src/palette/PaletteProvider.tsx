import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import type { Issue } from "../api";
import { useAuth } from "../auth";
import { NewIssueModal, NewProjectModal } from "../components/modals";
import { useUpdateIssue } from "../hooks";
import { useHotkeys } from "../hotkeys";
import { describeChange, useRealtime, type RealtimeStatus } from "../realtime";
import { CommandPalette } from "./CommandPalette";
import { ShortcutsHelp } from "./ShortcutsHelp";
import { t } from "../i18n";

export type Command = {
  id: string;
  title: string;
  section: string;
  /** termos extras para a busca (sinônimos, inglês…) */
  keywords?: string;
  icon?: ReactNode;
  /** atalho exibido, no formato de useHotkeys ("c", "g i", "mod+k") */
  shortcut?: string;
  /** marca a opção atual numa subpágina (ex.: status atual) */
  current?: boolean;
  /** texto secundário à direita (ex.: identificador da issue) */
  meta?: string;
  run?: () => void | Promise<void>;
  /** em vez de executar, abre uma subpágina da paleta */
  page?: PalettePage;
};

export type IssuePageId = "status" | "priority" | "assignee" | "cycle";
export type PalettePage = { id: "root" } | { id: IssuePageId; issue: Issue };

type Ctx = {
  openPalette: (page?: PalettePage) => void;
  openNewIssue: (opts?: { project?: string; status?: string }) => void;
  openNewProject: () => void;
  openShortcuts: () => void;
  notify: (text: string) => void;
  setContextIssue: (issue: Issue | null) => void;
  registerCommands: (ref: { current: Command[] }) => () => void;
  /** estado da conexão de tempo real (SSE) */
  realtime: RealtimeStatus;
};

const PaletteCtx = createContext<Ctx>(null!);
export const usePalette = () => useContext(PaletteCtx);

/** Comandos contextuais de uma página (ex.: alternar lista/quadro). Ficam ativos enquanto ela estiver montada. */
export function useRegisterCommands(commands: Command[]) {
  const { registerCommands } = usePalette();
  const ref = useRef(commands);
  ref.current = commands;
  useEffect(() => registerCommands(ref), [registerCommands]);
}

/** Define a issue "em foco" (página da issue ou item selecionado na lista) para S / P / A / I. */
export function useContextIssue(issue: Issue | null | undefined) {
  const { setContextIssue } = usePalette();
  useEffect(() => {
    setContextIssue(issue ?? null);
    return () => setContextIssue(null);
  }, [issue, setContextIssue]);
}

export const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};

export function PaletteProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { user } = useAuth();
  const update = useUpdateIssue();

  const [palette, setPalette] = useState<PalettePage | null>(null);
  const [newIssue, setNewIssue] = useState<{ project?: string; status?: string } | null>(null);
  const [newProject, setNewProject] = useState(false);
  const [help, setHelp] = useState(false);
  const [toast, setToast] = useState<{ text: string; id: number } | null>(null);
  const [contextIssue, setContextIssueState] = useState<Issue | null>(null);
  const registry = useRef(new Set<{ current: Command[] }>());

  const overlayOpen = !!palette || !!newIssue || newProject || help;
  const currentProject = pathname.match(/^\/p\/([^/]+)/)?.[1] ?? contextIssue?.project.key;

  const notify = useCallback((text: string) => setToast({ text, id: Date.now() }), []);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2500);
    return () => clearTimeout(timer);
  }, [toast]);

  // Tempo real: mantém os dados em dia e avisa sobre mudanças feitas por outras pessoas/IAs
  const realtime = useRealtime(user?.id, (e) => {
    const text = describeChange(e);
    if (text) notify(text);
  });

  const setContextIssue = useCallback((i: Issue | null) => setContextIssueState(i), []);
  const registerCommands = useCallback((ref: { current: Command[] }) => {
    registry.current.add(ref);
    return () => void registry.current.delete(ref);
  }, []);

  const ctx = useMemo<Ctx>(
    () => ({
      openPalette: (page = { id: "root" }) => setPalette(page),
      // project "" = escolher no modal; undefined = projeto atual (da URL ou da issue em foco)
      openNewIssue: (opts) => setNewIssue({ project: opts?.project ?? currentProject, status: opts?.status }),
      openNewProject: () => setNewProject(true),
      openShortcuts: () => setHelp(true),
      notify,
      setContextIssue,
      registerCommands,
      realtime,
    }),
    [currentProject, notify, setContextIssue, registerCommands, realtime],
  );

  const assignMe = (issue: Issue) => {
    if (!user) return;
    update.mutate({ identifier: issue.identifier, patch: { assigneeId: user.id } });
    notify(t("{id} assigned to you", { id: issue.identifier }));
  };

  // Atalhos globais (desligados enquanto há um modal/paleta aberto)
  const off = !overlayOpen;
  const ci = contextIssue;
  useHotkeys([
    {
      keys: "mod+k",
      allowInInput: true,
      // não abre por cima de outro diálogo (ex.: criando issue); fecha se a própria paleta estiver aberta
      handler: () => {
        if (!palette && document.querySelector('[role="dialog"]')) return;
        setPalette((p) => (p ? null : { id: "root" }));
      },
    },
    { keys: "?", enabled: off, handler: () => setHelp(true) },
    { keys: "c", enabled: off, handler: () => ctx.openNewIssue() },
    { keys: "g i", enabled: off, handler: () => navigate("/") },
    { keys: "g a", enabled: off, handler: () => navigate("/issues") },
    { keys: "g s", enabled: off, handler: () => navigate("/settings") },
    { keys: "s", enabled: off && !!ci, handler: () => ci && setPalette({ id: "status", issue: ci }) },
    { keys: "p", enabled: off && !!ci, handler: () => ci && setPalette({ id: "priority", issue: ci }) },
    { keys: "a", enabled: off && !!ci, handler: () => ci && setPalette({ id: "assignee", issue: ci }) },
    { keys: "i", enabled: off && !!ci, handler: () => ci && assignMe(ci) },
  ]);

  return (
    <PaletteCtx.Provider value={ctx}>
      {children}
      {palette && (
        <CommandPalette
          initialPage={palette}
          contextIssue={contextIssue}
          currentProject={currentProject}
          pageCommands={() => [...registry.current].flatMap((r) => r.current)}
          onClose={() => setPalette(null)}
          onAssignMe={assignMe}
        />
      )}
      {newIssue && (
        <NewIssueModal
          projectKey={newIssue.project}
          defaultStatus={newIssue.status}
          onClose={() => setNewIssue(null)}
          onCreated={(i) => notify(t("{id} created", { id: i.identifier }))}
        />
      )}
      {newProject && <NewProjectModal onClose={() => setNewProject(false)} />}
      {help && <ShortcutsHelp onClose={() => setHelp(false)} />}
      {toast && (
        <div
          key={toast.id}
          role="status"
          className="fixed bottom-5 left-1/2 z-[70] -translate-x-1/2 rounded-lg border border-line bg-panel-2 px-4 py-2 text-sm shadow-2xl"
        >
          {toast.text}
        </div>
      )}
    </PaletteCtx.Provider>
  );
}
