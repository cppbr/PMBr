import { getLocale, N_, t } from "./i18n";
export type User = { id: string; email: string; name: string; locale?: string | null };
export type StatusType = "backlog" | "unstarted" | "started" | "completed" | "canceled";
export type Status = { id: string; name: string; type: StatusType; color: string; position: number };
export type Label = { id: string; name: string; color: string };
export type Project = {
  id: string;
  key: string;
  name: string;
  description: string;
  color: string;
  issueCount?: number;
  openIssueCount?: number;
  statuses?: Status[];
  labels?: Label[];
};
export type Issue = {
  id: string;
  identifier: string;
  number: number;
  title: string;
  description: string;
  priority: number;
  sortOrder: number;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
  status: Status;
  statusId: string;
  project: Pick<Project, "id" | "key" | "name" | "color">;
  assignee: User | null;
  creator: User;
  labels: Label[];
  commentCount: number;
  cycle: { id: string; number: number; name: string; startsAt: string; endsAt: string } | null;
};
export type CycleStatus = "upcoming" | "current" | "completed";
export type Cycle = {
  id: string;
  number: number;
  name: string;
  displayName: string;
  project?: string;
  startsAt: string;
  endsAt: string;
  days: number;
  status: CycleStatus;
  issues: { total: number; completed: number; started: number; canceled: number; open: number };
  progress: number;
};
export type StatusOption = Pick<Status, "name" | "type" | "color">;
export type LabelOption = Pick<Label, "name" | "color">;
export type View = {
  id: string;
  name: string;
  projectId: string | null;
  project: { key: string; name: string } | null;
  filters: import("./filters").Filters & { project?: string };
  creator: User;
};
export type Comment = { id: string; body: string; createdAt: string; author: User };
export type Activity = {
  id: string;
  action: string;
  field: string | null;
  fromValue: string | null;
  toValue: string | null;
  createdAt: string;
  actor: User;
};

const TOKEN_KEY = "pmbr.token";
export const getToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
};
export const setToken = (t: string | null) => {
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* ignore */
  }
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = getToken();
  const res = await fetch(path, {
    method: init.method ?? "GET",
    headers: {
      ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      "Accept-Language": getLocale(),
    },
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token) {
      setToken(null);
      window.location.href = "/login";
    }
    throw new ApiError(res.status, data.error ?? res.statusText);
  }
  return data as T;
}

const PRIORITY_LABELS = [N_("No priority"), N_("Urgent"), N_("High"), N_("Medium"), N_("Low")];
/** rótulos traduzidos no idioma atual (getter) */
export const PRIORITIES = PRIORITY_LABELS.map((l, value) => ({
  value,
  get label() {
    return t(l);
  },
}));
