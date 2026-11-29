import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { api, PRIORITIES, type Issue, type Project } from "../api";
import { useProject, useProjects, useUsers } from "../hooks";
import { appendText, splitTitle } from "../mdImport";
import { MarkdownEditor } from "./MarkdownEditor";
import { useImageDrafts } from "../attachments";
import { t } from "../i18n";

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 px-3 pb-6 pt-[6vh] sm:px-4 sm:pt-[12vh]"
      onMouseDown={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-xl rounded-xl border border-line bg-panel p-4 shadow-2xl sm:p-5"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 className="mb-4 text-base font-semibold">{title}</h2>
        {children}
      </div>
    </div>
  );
}

export function NewProjectModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [keyTouched, setKeyTouched] = useState(false);
  const [color, setColor] = useState("#6366f1");
  const [description, setDescription] = useState("");

  const autoKey = name
    .normalize("NFD")
    .replace(/[^A-Za-z0-9 ]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .map((w, _i, arr) => (arr.length === 1 ? w.slice(0, 3) : w[0]))
    .join("")
    .toUpperCase()
    .slice(0, 5);

  const create = useMutation({
    mutationFn: () =>
      api<{ project: Project }>("/api/projects", {
        method: "POST",
        body: { name, key: keyTouched ? key : autoKey, color, description },
      }),
    onSuccess: ({ project }) => {
      qc.invalidateQueries({ queryKey: ["projects"] });
      onClose();
      navigate(`/p/${project.key}`);
    },
  });

  return (
    <Modal title={t("New project")} onClose={onClose}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <input className="input" autoFocus placeholder={t("Project name")} value={name} onChange={(e) => setName(e.target.value)} />
        <div className="flex gap-3">
          <input
            className="input font-mono uppercase"
            placeholder={t("Key (e.g. PMB)")}
            value={keyTouched ? key : autoKey}
            onChange={(e) => {
              setKeyTouched(true);
              setKey(e.target.value.toUpperCase());
            }}
          />
          <input type="color" className="h-9 w-12 cursor-pointer rounded-md border border-line bg-panel-2" value={color} onChange={(e) => setColor(e.target.value)} />
        </div>
        <textarea className="input min-h-20" placeholder={t("Description (optional)")} value={description} onChange={(e) => setDescription(e.target.value)} />
        {create.error && <p className="text-sm text-red-400">{create.error.message}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button className="btn btn-primary" disabled={!name || create.isPending}>
            {t("Create project")}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** projectKey ausente (página global) → mostra seletor de projeto. Status é enviado por nome. */
export function NewIssueModal({
  projectKey: fixedProject,
  defaultStatus,
  onClose,
  onCreated,
}: {
  projectKey?: string;
  defaultStatus?: string;
  onClose: () => void;
  onCreated?: (issue: Issue) => void;
}) {
  const qc = useQueryClient();
  const { data: projects } = useProjects();
  const [chosenProject, setChosenProject] = useState("");
  const projectKey = fixedProject ?? (chosenProject || projects?.[0]?.key || "");
  const { data: project } = useProject(projectKey);
  const { data: users } = useUsers();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState(defaultStatus ?? "");
  const [priority, setPriority] = useState(0);
  const [assigneeId, setAssigneeId] = useState("");
  // imagens enviadas antes de criar: ao fechar o modal sem criar, são apagadas (ver useImageDrafts)
  const images = useImageDrafts();

  const create = useMutation({
    mutationFn: () =>
      api<{ issue: Issue }>("/api/issues", {
        method: "POST",
        body: {
          project: projectKey,
          title,
          description,
          priority,
          ...(status ? { status } : {}),
          assigneeId: assigneeId || null,
        },
      }),
    onSuccess: ({ issue }) => {
      qc.invalidateQueries({ queryKey: ["issues"] });
      qc.invalidateQueries({ queryKey: ["projects"] });
      onClose();
      onCreated?.(issue);
    },
  });

  return (
    <Modal title={fixedProject ? `${t("New issue")} · ${fixedProject}` : t("New issue")} onClose={onClose}>
      {!fixedProject && (
        <select className="input mb-3" value={projectKey} onChange={(e) => setChosenProject(e.target.value)} aria-label={t("Project")}>
          {projects?.map((p) => (
            <option key={p.key} value={p.key}>
              {p.name} ({p.key})
            </option>
          ))}
        </select>
      )}
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <input className="input text-base" autoFocus placeholder={t("Title")} value={title} onChange={(e) => setTitle(e.target.value)} />
        <MarkdownEditor
          ariaLabel={t("Description")}
          className="min-h-28"
          placeholder={t("Description (Markdown)")}
          value={description}
          onChange={setDescription}
          onImageUploaded={images.track}
          onImport={(text) => {
            // criar issue a partir de um .md: o primeiro "# Título" vira o título
            const { title: h1, body } = splitTitle(text);
            if (h1 && !title.trim()) {
              setTitle(h1);
              setDescription((d) => appendText(d, body));
            } else setDescription((d) => appendText(d, text));
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && title) create.mutate();
          }}
        />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{t("Default status (Todo)")}</option>
            {project?.statuses?.map((s) => (
              <option key={s.id} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
          <select className="input" value={priority} onChange={(e) => setPriority(Number(e.target.value))}>
            {PRIORITIES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          <select className="input" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
            <option value="">{t("No assignee")}</option>
            {users?.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>
        {create.error && <p className="text-sm text-red-400">{create.error.message}</p>}
        <div className="flex items-center justify-end gap-2">
          <span className="mr-auto hidden text-xs text-muted sm:inline">{t("Ctrl+Enter to create")}</span>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t("Cancel")}
          </button>
          <button className="btn btn-primary" disabled={!title || create.isPending}>
            {t("Create issue")}
          </button>
        </div>
      </form>
    </Modal>
  );
}
