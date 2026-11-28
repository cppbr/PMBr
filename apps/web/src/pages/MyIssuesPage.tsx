import { IssueRow } from "../components/IssueViews";
import { useIssues } from "../hooks";
import { t } from "../i18n";

export function MyIssuesPage() {
  const { data: issues, isLoading } = useIssues({ assignee: "me", statusType: "backlog,unstarted,started" });
  return (
    <div>
      <header className="border-b border-line px-6 py-3">
        <h1 className="font-semibold">{t("My issues")}</h1>
        <p className="text-xs text-muted">{t("Open issues assigned to you across all projects")}</p>
      </header>
      {isLoading && <p className="p-6 text-muted">{t("Loading…")}</p>}
      {issues?.map((i) => (
        <IssueRow key={i.id} issue={i} showProject />
      ))}
      {issues?.length === 0 && (
        <p className="px-6 py-10 text-center text-muted">{t("Nothing assigned to you. Pick a project in the sidebar.")}</p>
      )}
    </div>
  );
}
