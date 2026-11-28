import { useState } from "react";
import { NavLink, Outlet, useLocation, useSearchParams } from "react-router";
import { useAuth } from "../auth";
import { filterEntries } from "../filters";
import { useProjects, useViews } from "../hooks";
import { Avatar } from "./icons";
import { NewProjectModal } from "./modals";

const navCls = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2 rounded-md px-2 py-1.5 text-sm ${
    isActive ? "bg-panel-2 text-fg" : "text-muted hover:bg-panel-2 hover:text-fg"
  }`;

export function Layout() {
  const { user, logout } = useAuth();
  const { data: projects } = useProjects();
  const { data: globalViews } = useViews("global");
  const [newProject, setNewProject] = useState(false);
  const { pathname } = useLocation();
  const [sp] = useSearchParams();
  const isAllIssues = pathname === "/issues";
  const viewId = sp.get("view");

  return (
    <div className="flex h-full">
      <aside className="flex w-60 shrink-0 flex-col border-r border-line bg-panel">
        <div className="flex items-center gap-2 px-4 py-4">
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-accent text-xs font-bold text-white">
            P
          </span>
          <span className="font-semibold">PMBr</span>
        </div>
        <nav className="flex flex-col gap-0.5 px-2">
          <NavLink to="/" end className={navCls}>
            Minhas issues
          </NavLink>
          <NavLink to="/issues" end className={() => navCls({ isActive: isAllIssues && !viewId })}>
            Todas as issues
          </NavLink>
          <NavLink to="/settings" className={navCls}>
            Configurações
          </NavLink>
        </nav>
        {globalViews && globalViews.length > 0 && (
          <>
            <div className="mt-5 px-4 text-xs font-medium uppercase tracking-wide text-muted">Visões</div>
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
          Projetos
          <button className="rounded px-1 text-base leading-none hover:text-fg" title="Novo projeto" onClick={() => setNewProject(true)}>
            +
          </button>
        </div>
        <nav className="mt-1 flex flex-1 flex-col gap-0.5 overflow-y-auto px-2">
          {projects?.map((p) => (
            <NavLink key={p.id} to={`/p/${p.key}`} className={navCls}>
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: p.color }} />
              <span className="flex-1 truncate">{p.name}</span>
              <span className="text-xs text-muted">{p.openIssueCount}</span>
            </NavLink>
          ))}
          {projects?.length === 0 && <p className="px-2 py-1 text-xs text-muted">Nenhum projeto ainda.</p>}
        </nav>
        <div className="flex items-center gap-2 border-t border-line px-4 py-3">
          <Avatar user={user} />
          <span className="flex-1 truncate text-sm">{user?.name}</span>
          <button className="text-xs text-muted hover:text-fg" onClick={logout}>
            Sair
          </button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto">
        <Outlet />
      </main>
      {newProject && <NewProjectModal onClose={() => setNewProject(false)} />}
    </div>
  );
}
