import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useSearchParams } from "react-router";
import { useAuth } from "../auth";
import { filterEntries } from "../filters";
import { useProjects, useViews } from "../hooks";
import { Kbd } from "../palette/CommandPalette";
import { PaletteProvider, usePalette } from "../palette/PaletteProvider";
import { Avatar } from "./icons";
import { ProjectMenu } from "./ProjectMenu";
import { t } from "../i18n";

const SearchIcon = () => (
  <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden className="shrink-0">
    <circle cx="7" cy="7" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
  </svg>
);

const navCls = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2 rounded-md px-2 py-2 text-sm md:py-1.5 ${
    isActive ? "bg-panel-2 text-fg" : "text-muted hover:bg-panel-2 hover:text-fg"
  }`;

function Logo() {
  return (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-accent text-xs font-bold text-white">
      P
    </span>
  );
}

/**
 * Desktop (≥ md): sidebar fixa à esquerda.
 * Celular/tablet estreito: barra superior com botão de menu; a sidebar vira uma gaveta sobreposta.
 */
export function Layout() {
  return (
    <PaletteProvider>
      <Shell />
    </PaletteProvider>
  );
}

function Shell() {
  const { user, logout } = useAuth();
  const { data: projects } = useProjects();
  const { data: globalViews } = useViews("global");
  const palette = usePalette();
  const [drawer, setDrawer] = useState(false);
  const { pathname, search } = useLocation();
  const [sp] = useSearchParams();
  const isAllIssues = pathname === "/issues";
  const viewId = sp.get("view");

  // fecha a gaveta ao navegar
  useEffect(() => setDrawer(false), [pathname, search]);

  // Esc fecha; trava o scroll do fundo enquanto aberta
  useEffect(() => {
    if (!drawer) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    window.addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = prev;
    };
  }, [drawer]);

  const currentProject = projects?.find((p) => pathname === `/p/${p.key}` || pathname.startsWith(`/p/${p.key}/`));
  const mobileTitle =
    (currentProject && (pathname.endsWith("/cycles") ? `${currentProject.name} · ${t("Cycles")}` : currentProject.name)) ??
    (pathname === "/"
      ? t("My issues")
      : isAllIssues
        ? t("All issues")
        : pathname === "/settings"
          ? t("Settings")
          : pathname.startsWith("/issue/")
            ? decodeURIComponent(pathname.slice(7))
            : "PMBr");

  return (
    <div className="flex h-full flex-col md:flex-row">
      {/* Barra superior (só em telas estreitas) */}
      <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-panel px-3 md:hidden">
        <button
          className="-ml-1 flex h-9 w-9 items-center justify-center rounded-md text-muted hover:bg-panel-2 hover:text-fg"
          aria-label={t("Open menu")}
          aria-expanded={drawer}
          aria-controls="sidebar"
          onClick={() => setDrawer(true)}
        >
          <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
            <path d="M2 4.5h14M2 9h14M2 13.5h14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
        <Logo />
        <span className="min-w-0 flex-1 truncate font-semibold">{mobileTitle}</span>
        <button
          className="-mr-1 flex h-9 w-9 items-center justify-center rounded-md text-muted hover:bg-panel-2 hover:text-fg"
          aria-label={t("Search or run a command")}
          onClick={() => palette.openPalette()}
        >
          <SearchIcon />
        </button>
      </header>

      {/* Fundo escurecido da gaveta */}
      <div
        className={`fixed inset-0 z-40 bg-black/60 transition-opacity md:hidden ${drawer ? "opacity-100" : "pointer-events-none opacity-0"}`}
        onClick={() => setDrawer(false)}
        aria-hidden
      />

      <aside
        id="sidebar"
        className={`fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-line bg-panel transition-transform duration-200 md:static md:z-auto md:w-60 md:max-w-none md:translate-x-0 md:transition-none ${
          drawer ? "translate-x-0" : "-translate-x-full"
        }`}
        aria-label={t("Navigation")}
      >
        <div className="flex items-center gap-2 px-4 py-4">
          <Logo />
          <span className="font-semibold">PMBr</span>
          <button
            className="ml-auto flex h-8 w-8 items-center justify-center rounded-md text-lg text-muted hover:bg-panel-2 hover:text-fg md:hidden"
            aria-label={t("Close menu")}
            onClick={() => setDrawer(false)}
          >
            ×
          </button>
        </div>
        <button
          className="mx-2 mb-3 flex items-center gap-2 rounded-md border border-line bg-panel-2/60 px-2.5 py-2 text-sm text-muted hover:text-fg md:py-1.5"
          onClick={() => {
            setDrawer(false);
            palette.openPalette();
          }}
        >
          <SearchIcon />
          <span className="flex-1 text-left">{t("Search or command…")}</span>
          <span className="hidden md:inline">
            <Kbd k="mod+k" />
          </span>
        </button>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <nav className="flex flex-col gap-0.5 px-2">
            <NavLink to="/" end className={navCls}>
              {t("My issues")}
            </NavLink>
            <NavLink to="/issues" end className={() => navCls({ isActive: isAllIssues && !viewId })}>
              {t("All issues")}
            </NavLink>
            <NavLink to="/settings" className={navCls}>
              {t("Settings")}
            </NavLink>
          </nav>
          {globalViews && globalViews.length > 0 && (
            <>
              <div className="mt-5 px-4 text-xs font-medium uppercase tracking-wide text-muted">{t("Views")}</div>
              <nav className="mt-1 flex flex-col gap-0.5 px-2">
                {globalViews.map((v) => (
                  <NavLink
                    key={v.id}
                    to={`/issues?${new URLSearchParams([...filterEntries(v.filters), ["view", v.id]])}`}
                    className={() => navCls({ isActive: isAllIssues && viewId === v.id })}
                  >
                    <span className="text-muted">◇</span>
                    <span className="truncate">{v.name}</span>
                  </NavLink>
                ))}
              </nav>
            </>
          )}
          <div className="mt-5 flex items-center justify-between px-4 text-xs font-medium uppercase tracking-wide text-muted">
            {t("Projects")}
            <button
              className="flex h-7 w-7 items-center justify-center rounded text-base leading-none hover:bg-panel-2 hover:text-fg"
              title={t("New project")}
              aria-label={t("New project")}
              onClick={palette.openNewProject}
            >
              +
            </button>
          </div>
          <nav className="mt-1 flex flex-col gap-0.5 px-2 pb-2">
            {projects?.map((p) => (
              <div key={p.id} className="group flex items-center gap-0.5">
                <NavLink to={`/p/${p.key}`} className={(s) => `${navCls(s)} min-w-0 flex-1`}>
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: p.color }} />
                  <span className="flex-1 truncate">{p.name}</span>
                  <span className="text-xs text-muted">{p.openIssueCount}</span>
                </NavLink>
                <ProjectMenu project={p} />
              </div>
            ))}
            {projects?.length === 0 && <p className="px-2 py-1 text-xs text-muted">{t("No projects yet.")}</p>}
          </nav>
        </div>
        <div className="flex items-center gap-2 border-t border-line px-4 py-3">
          <Avatar user={user} />
          <span className="flex-1 truncate text-sm">{user?.name}</span>
          <span
            className="flex items-center gap-1 text-[11px] text-muted"
            title={
              palette.realtime === "live"
                ? t("Real-time updates on")
                : palette.realtime === "connecting"
                  ? t("Connecting to real-time…")
                  : t("No real-time connection — retrying")
            }
            role="status"
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                palette.realtime === "live" ? "bg-emerald-400" : palette.realtime === "connecting" ? "bg-amber-400" : "bg-red-400"
              }`}
              aria-hidden
            />
            {palette.realtime === "live" ? t("live") : palette.realtime === "connecting" ? "…" : t("offline")}
          </span>
          <button className="px-1 py-1 text-xs text-muted hover:text-fg" onClick={logout}>
            {t("Sign out")}
          </button>
        </div>
      </aside>

      <main className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <Outlet />
      </main>
    </div>
  );
}
