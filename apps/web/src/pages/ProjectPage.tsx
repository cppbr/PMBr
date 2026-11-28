import { useParams } from "react-router";
import { IssueExplorer } from "../components/IssueExplorer";
import { useProject } from "../hooks";
import { t } from "../i18n";

export function ProjectPage() {
  const { key = "" } = useParams();
  const { data: project, error } = useProject(key);

  if (error) return <p className="p-8 text-red-400">{error.message}</p>;
  if (!project) return <p className="p-8 text-muted">{t("Loading…")}</p>;

  return (
    <IssueExplorer
      key={project.key}
      projectKey={project.key}
      title={
        <>
          <span className="h-3 w-3 rounded-sm" style={{ background: project.color }} />
          <h1 className="font-semibold">{project.name}</h1>
          <span className="font-mono text-xs text-muted">{project.key}</span>
        </>
      }
    />
  );
}
