import { IssueRow } from "../components/IssueViews";
import { useIssues } from "../hooks";

export function MyIssuesPage() {
  const { data: issues, isLoading } = useIssues({ assignee: "me", statusType: "backlog,unstarted,started" });
  return (
    <div>
      <header className="border-b border-line px-6 py-3">
        <h1 className="font-semibold">Minhas issues</h1>
        <p className="text-xs text-muted">Issues abertas atribuídas a você em todos os projetos</p>
      </header>
      {isLoading && <p className="p-6 text-muted">Carregando…</p>}
      {issues?.map((i) => (
        <IssueRow key={i.id} issue={i} showProject />
      ))}
      {issues?.length === 0 && (
        <p className="px-6 py-10 text-center text-muted">Nada atribuído a você. Escolha um projeto na barra lateral.</p>
      )}
    </div>
  );
}
