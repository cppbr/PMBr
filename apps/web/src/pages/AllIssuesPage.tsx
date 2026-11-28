import { IssueExplorer } from "../components/IssueExplorer";
import { t } from "../i18n";

/** Todas as issues de todos os projetos — base para busca global e visões globais. */
export function AllIssuesPage() {
  return <IssueExplorer title={<h1 className="font-semibold">{t("All issues")}</h1>} />;
}
