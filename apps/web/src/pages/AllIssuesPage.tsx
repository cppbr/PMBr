import { IssueExplorer } from "../components/IssueExplorer";

/** Todas as issues de todos os projetos — base para busca global e visões globais. */
export function AllIssuesPage() {
  return <IssueExplorer title={<h1 className="font-semibold">Todas as issues</h1>} />;
}
