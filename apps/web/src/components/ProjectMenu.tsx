import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { api, type Project } from "../api";
import { copyText, usePalette } from "../palette/PaletteProvider";
import { t, tn } from "../i18n";

const MENU_W = 192;

/** Botão "⋯" ao lado de um projeto na barra lateral, com as ações do projeto. */
export function ProjectMenu({ project }: { project: Project }) {
  const palette = usePalette();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  // posição fixa: a lista da barra lateral rola e cortaria um menu absoluto
  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const h = menu.current?.offsetHeight ?? 0;
    const top = r.bottom + 4 + h > window.innerHeight ? Math.max(8, r.top - 4 - h) : r.bottom + 4;
    setPos({ top, left: Math.max(8, Math.min(r.right - MENU_W, window.innerWidth - MENU_W - 8)) });
    menu.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
  }, [open]);

  // fecha ao clicar fora, rolar ou redimensionar
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e.type === "pointerdown" && (menu.current?.contains(e.target as Node) || btn.current?.contains(e.target as Node))) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    window.addEventListener("resize", close);
    document.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("pointerdown", close);
      window.removeEventListener("resize", close);
      document.removeEventListener("scroll", close, true);
    };
  }, [open]);

  const remove = useMutation({
    mutationFn: () => api(`/api/projects/${project.key}`, { method: "DELETE" }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      qc.invalidateQueries({ queryKey: ["issues"] });
      qc.invalidateQueries({ queryKey: ["views"] });
      palette.notify(t("Project {name} deleted", { name: project.name }));
      if (pathname === `/p/${project.key}` || pathname.startsWith(`/p/${project.key}/`) || pathname.startsWith(`/issue/${project.key}-`))
        navigate("/");
    },
    onError: (e) => palette.notify(e instanceof Error ? e.message : String(e)),
  });

  const rename = useMutation({
    mutationFn: (name: string) => api(`/api/projects/${project.key}`, { method: "PATCH", body: { name } }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      qc.invalidateQueries({ queryKey: ["project", project.key] });
      qc.invalidateQueries({ queryKey: ["issues"] });
      palette.notify(t("Project renamed"));
    },
    onError: (e) => palette.notify(e instanceof Error ? e.message : String(e)),
  });

  const askRename = () => {
    const name = prompt(t("New name for {key}:", { key: project.key }), project.name)?.trim();
    if (!name || name === project.name) return;
    if (name.length > 100) return palette.notify(t("The name can have at most 100 characters"));
    rename.mutate(name);
  };

  const askDelete = () => {
    const n = project.issueCount ?? 0;
    if (n === 0) {
      if (confirm(t('Delete the project "{name}"? This cannot be undone.', { name: project.name }))) remove.mutate();
      return;
    }
    const typed = prompt(
      tn(
        n,
        'Delete the project "{name}" and its {n} issue? This cannot be undone.\n\nType {key} to confirm.',
        'Delete the project "{name}" and its {n} issues? This cannot be undone.\n\nType {key} to confirm.',
        { name: project.name, key: project.key },
      ),
    );
    if (typed === null) return;
    if (typed.trim().toUpperCase() === project.key) remove.mutate();
    else palette.notify(t("Project not deleted: the key did not match"));
  };

  const items: { label: string; run: () => void; danger?: boolean }[] = [
    { label: t("New issue"), run: () => palette.openNewIssue({ project: project.key }) },
    { label: t("Rename project"), run: askRename },
    { label: t("Cycles"), run: () => navigate(`/p/${project.key}/cycles`) },
    {
      label: t("Copy link"),
      run: async () => palette.notify((await copyText(`${location.origin}/p/${project.key}`)) ? t("Link copied") : t("Could not copy")),
    },
    { label: t("Delete project"), run: askDelete, danger: true },
  ];

  const onMenuKey = (e: React.KeyboardEvent) => {
    const els = [...(menu.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const i = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      btn.current?.focus();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      els[(i + (e.key === "ArrowDown" ? 1 : -1) + els.length) % els.length]?.focus();
    } else if (e.key === "Tab") setOpen(false);
  };

  return (
    <>
      <button
        ref={btn}
        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded text-muted hover:bg-panel-2 hover:text-fg focus-visible:opacity-100 md:h-6 md:w-6 ${
          open ? "bg-panel-2 text-fg" : "md:opacity-0 md:group-hover:opacity-100"
        }`}
        title={t("Project options")}
        aria-label={t("Options for {name}", { name: project.name })}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden>
          <circle cx="3" cy="8" r="1.4" fill="currentColor" />
          <circle cx="8" cy="8" r="1.4" fill="currentColor" />
          <circle cx="13" cy="8" r="1.4" fill="currentColor" />
        </svg>
      </button>
      {open && (
        <div
          ref={menu}
          role="menu"
          aria-label={t("Options for {name}", { name: project.name })}
          className="fixed z-[60] rounded-md border border-line bg-panel py-1 shadow-xl"
          style={{ top: pos.top, left: pos.left, width: MENU_W }}
          onKeyDown={onMenuKey}
        >
          {items.map((it) => (
            <div key={it.label}>
              {it.danger && <div className="my-1 border-t border-line" role="separator" />}
              <button
                role="menuitem"
                className={`block w-full px-3 py-2 text-left text-sm outline-none hover:bg-panel-2 focus:bg-panel-2 md:py-1.5 ${
                  it.danger ? "text-red-400" : "text-fg"
                }`}
                onClick={() => {
                  setOpen(false);
                  it.run();
                }}
              >
                {it.label}
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
