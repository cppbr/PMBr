import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  api,
  type Activity,
  type Comment,
  type Cycle,
  type Issue,
  type LabelOption,
  type Project,
  type StatusOption,
  type User,
  type View,
} from "./api";

/** Visões salvas: de um projeto, ou "global" (todos os projetos). */
export const useViews = (scope: string) =>
  useQuery({
    queryKey: ["views", scope],
    queryFn: () =>
      api<{ views: View[] }>(scope === "global" ? "/api/views?scope=global" : `/api/views?project=${scope}`).then(
        (r) => r.views,
      ),
  });

export const useCycles = (projectKey: string | undefined) =>
  useQuery({
    queryKey: ["cycles", projectKey],
    queryFn: () => api<{ cycles: Cycle[] }>(`/api/projects/${projectKey}/cycles`).then((r) => r.cycles),
    enabled: !!projectKey,
  });

export const useStatusOptions = () =>
  useQuery({
    queryKey: ["statusOptions"],
    queryFn: () => api<{ statuses: StatusOption[] }>("/api/statuses").then((r) => r.statuses),
  });

export const useLabelOptions = () =>
  useQuery({
    queryKey: ["labelOptions"],
    queryFn: () => api<{ labels: LabelOption[] }>("/api/labels").then((r) => r.labels),
  });

export const useProjects = () =>
  useQuery({ queryKey: ["projects"], queryFn: () => api<{ projects: Project[] }>("/api/projects").then((r) => r.projects) });

export const useProject = (key: string) =>
  useQuery({
    queryKey: ["project", key],
    queryFn: () => api<{ project: Project }>(`/api/projects/${key}`).then((r) => r.project),
    enabled: !!key,
  });

export const useUsers = () =>
  useQuery({ queryKey: ["users"], queryFn: () => api<{ users: User[] }>("/api/users").then((r) => r.users) });

export function useIssues(params: Record<string, string | undefined>) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]).toString();
  return useQuery({
    queryKey: ["issues", params],
    queryFn: () => api<{ issues: Issue[] }>(`/api/issues?${qs}`).then((r) => r.issues),
  });
}

export const useIssue = (identifier: string) =>
  useQuery({
    queryKey: ["issue", identifier],
    queryFn: () => api<{ issue: Issue }>(`/api/issues/${identifier}`).then((r) => r.issue),
  });

export const useComments = (identifier: string) =>
  useQuery({
    queryKey: ["comments", identifier],
    queryFn: () => api<{ comments: Comment[] }>(`/api/issues/${identifier}/comments`).then((r) => r.comments),
  });

export const useActivity = (identifier: string) =>
  useQuery({
    queryKey: ["activity", identifier],
    queryFn: () => api<{ activity: Activity[] }>(`/api/issues/${identifier}/activity`).then((r) => r.activity),
  });

export type IssuePatch = Partial<{
  title: string;
  description: string;
  statusId: string;
  status: string; // nome do status (funciona entre projetos)
  priority: number;
  assigneeId: string | null;
  labels: string[];
  dueDate: string | null;
  cycle: string | null; // id, "current", "upcoming" ou null
  sortOrder: number;
}>;

export function useUpdateIssue() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ identifier, patch }: { identifier: string; patch: IssuePatch }) =>
      api<{ issue: Issue }>(`/api/issues/${identifier}`, { method: "PATCH", body: patch }).then((r) => r.issue),
    onMutate: async ({ identifier, patch }) => {
      // atualização otimista nas listas (ex.: arrastar no quadro)
      await qc.cancelQueries({ queryKey: ["issues"] });
      // status/cycle chegam como referência (nome/id), não como objeto: o refetch traz o valor real
      const { status, cycle: _cycle, ...rest } = patch;
      qc.setQueriesData<Issue[]>({ queryKey: ["issues"] }, (old) =>
        old?.map((i) =>
          i.identifier === identifier
            ? { ...i, ...(rest as Partial<Issue>), ...(status ? { status: { ...i.status, name: status } } : {}) }
            : i,
        ),
      );
    },
    onSettled: (_d, _e, { identifier }) => {
      qc.invalidateQueries({ queryKey: ["issues"] });
      qc.invalidateQueries({ queryKey: ["issue", identifier] });
      qc.invalidateQueries({ queryKey: ["activity", identifier] });
      qc.invalidateQueries({ queryKey: ["projects"] });
    },
  });
}
