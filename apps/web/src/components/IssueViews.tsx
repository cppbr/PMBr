import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import type { Issue, StatusOption } from "../api";
import { useUpdateIssue } from "../hooks";
import { usePalette } from "../palette/PaletteProvider";
import { CycleIcon } from "./cycles";
import { Avatar, PriorityIcon, StatusIcon } from "./icons";
import { fmtDay, t } from "../i18n";

const fmtDate = (d: string) => fmtDay(d);
const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const inColumn = (i: Issue, s: StatusOption) => sameName(i.status.name, s.name);

/** Rola o item selecionado (teclado) para dentro da área visível. */
function useScrollSelected(selected: boolean) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selected]);
  return ref;
}

type Selection = { selectedId?: string | null; onSelect?: (identifier: string) => void };

/**
 * Ícone de status clicável: abre o seletor de status da paleta para esta issue.
 * É o jeito de mover cards em telas de toque (onde o drag-and-drop HTML5 não funciona),
 * e também funciona com mouse. Fica dentro de um <Link>, então impede a navegação.
 */
function StatusButton({ issue }: { issue: Issue }) {
  const palette = usePalette();
  return (
    <button
      type="button"
      className="-m-1.5 flex shrink-0 items-center justify-center rounded p-1.5 hover:bg-line/60"
      aria-label={t("Change status of {id} (current: {status})", { id: issue.identifier, status: issue.status.name })}
      title={t("Change status")}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        palette.openPalette({ id: "status", issue });
      }}
      // não iniciar arraste do card ao tocar no botão
      onPointerDown={(e) => e.stopPropagation()}
      draggable={false}
    >
      <StatusIcon status={issue.status} />
    </button>
  );
}

function isOverdue(i: Issue) {
  if (!i.dueDate || ["completed", "canceled"].includes(i.status.type)) return false;
  return i.dueDate.slice(0, 10) < new Date().toISOString().slice(0, 10);
}

function DueChip({ issue }: { issue: Issue }) {
  if (!issue.dueDate) return null;
  return (
    <span className={`chip ${isOverdue(issue) ? "border-red-500/50 text-red-400" : ""}`} title={isOverdue(issue) ? t("Overdue") : t("Due date")}>
      {fmtDate(issue.dueDate)}
    </span>
  );
}

function LabelChips({ issue }: { issue: Issue }) {
  return (
    <>
      {issue.labels.map((l) => (
        <span key={l.id} className="chip">
          <span className="h-2 w-2 rounded-full" style={{ background: l.color }} />
          {l.name}
        </span>
      ))}
    </>
  );
}

function ProjectChip({ issue }: { issue: Issue }) {
  return (
    <span className="chip">
      <span className="h-2 w-2 rounded-sm" style={{ background: issue.project.color }} />
      {issue.project.name}
    </span>
  );
}

export function IssueRow({
  issue,
  showProject,
  selected,
  onSelect,
}: {
  issue: Issue;
  showProject?: boolean;
  selected?: boolean;
  onSelect?: (identifier: string) => void;
}) {
  const ref = useScrollSelected(!!selected);
  return (
    <Link
      ref={ref}
      to={`/issue/${issue.identifier}`}
      data-selected={selected || undefined}
      aria-current={selected || undefined}
      // mousemove (não mouseenter): rolar a lista pelo teclado não deve "roubar" a seleção
      onMouseMove={() => !selected && onSelect?.(issue.identifier)}
      className={`flex items-center gap-2.5 border-b border-l-2 border-b-line/60 px-4 py-2.5 hover:bg-panel-2 md:gap-3 md:px-6 md:py-2 ${
        selected ? "border-l-accent bg-panel-2" : "border-l-transparent"
      }`}
    >
      <PriorityIcon priority={issue.priority} />
      <span className="w-14 shrink-0 font-mono text-xs text-muted md:w-16">{issue.identifier}</span>
      <StatusButton issue={issue} />
      <span className="min-w-0 flex-1 truncate">{issue.title}</span>
      {/* metadados secundários: só em telas largas (no celular, o prazo atrasado ainda aparece) */}
      <span className="hidden shrink-0 items-center gap-3 lg:flex">
        {showProject && <ProjectChip issue={issue} />}
        {issue.cycle && (
          <span className="chip" title={`${fmtDay(issue.cycle.startsAt)} – ${fmtDay(issue.cycle.endsAt)}`}>
            <CycleIcon size={11} />
            {issue.cycle.name}
          </span>
        )}
        <LabelChips issue={issue} />
      </span>
      <span className={isOverdue(issue) ? "shrink-0" : "hidden shrink-0 sm:inline"}>
        <DueChip issue={issue} />
      </span>
      {issue.commentCount > 0 && <span className="hidden shrink-0 text-xs text-muted sm:inline">💬 {issue.commentCount}</span>}
      <Avatar user={issue.assignee} />
    </Link>
  );
}

/** Lista agrupada por status (como no Linear). */
export function IssueList({
  issues,
  statuses,
  showProject,
  onAdd,
  selectedId,
  onSelect,
}: {
  issues: Issue[];
  statuses: StatusOption[];
  showProject?: boolean;
  onAdd: (status: string) => void;
} & Selection) {
  return (
    <div>
      {statuses.map((s) => {
        const group = issues.filter((i) => inColumn(i, s));
        if (!group.length) return null;
        return (
          <section key={s.name}>
            <header className="flex items-center gap-2 bg-panel px-4 py-2 text-sm md:px-6">
              <StatusIcon status={s} />
              <span className="font-medium">{s.name}</span>
              <span className="text-muted">{group.length}</span>
              <button
                className="-my-1 ml-auto flex h-7 w-7 items-center justify-center rounded text-muted hover:bg-panel-2 hover:text-fg"
                onClick={() => onAdd(s.name)}
                title={t("New issue")}
                aria-label={t("New issue in {status}", { status: s.name })}
              >
                +
              </button>
            </header>
            {group.map((i) => (
              <IssueRow
                key={i.id}
                issue={i}
                showProject={showProject}
                selected={i.identifier === selectedId}
                onSelect={onSelect}
              />
            ))}
          </section>
        );
      })}
      {issues.length === 0 && <p className="px-6 py-10 text-center text-muted">{t("No issues yet. Press C to create one.")}</p>}
    </div>
  );
}

/**
 * Quadro kanban com arrastar e soltar (HTML5 DnD, sem dependências).
 * reorder=false (lista ordenada por outro critério): arrastar só muda o status.
 */
export function IssueBoard({
  issues,
  statuses,
  reorder = true,
  onAdd,
  selectedId,
  onSelect,
}: {
  issues: Issue[];
  statuses: StatusOption[];
  reorder?: boolean;
  onAdd: (status: string) => void;
} & Selection) {
  const update = useUpdateIssue();
  const boardRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!selectedId) return;
    boardRef.current
      ?.querySelector(`[data-id="${CSS.escape(selectedId)}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selectedId]);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<{ status: string; index: number } | null>(null);

  function drop(status: string, index: number) {
    const issue = issues.find((i) => i.identifier === dragId);
    setDragId(null);
    setOver(null);
    if (!issue) return;
    const statusChanged = !sameName(issue.status.name, status);
    if (!reorder) {
      if (statusChanged) update.mutate({ identifier: issue.identifier, patch: { status } });
      return;
    }
    const col = issues.filter((i) => sameName(i.status.name, status) && i.id !== issue.id);
    const before = col[index - 1]?.sortOrder;
    const after = col[index]?.sortOrder;
    const sortOrder =
      before === undefined && after === undefined
        ? 0
        : before === undefined
          ? after! - 1
          : after === undefined
            ? before + 1
            : (before + after) / 2;
    if (!statusChanged && issue.sortOrder === sortOrder) return;
    update.mutate({
      identifier: issue.identifier,
      patch: { sortOrder, ...(statusChanged ? { status } : {}) },
    });
  }

  return (
    <div ref={boardRef} className="flex h-full snap-x snap-mandatory gap-3 overflow-x-auto p-3 md:snap-none md:p-4">
      {statuses.map((s) => {
        const col = issues.filter((i) => inColumn(i, s));
        const isOver = over && sameName(over.status, s.name);
        return (
          <div
            key={s.name}
            className={`flex w-[85vw] max-w-72 shrink-0 snap-center flex-col rounded-lg bg-panel md:w-72 ${isOver ? "ring-1 ring-accent/60" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              if (!isOver) setOver({ status: s.name, index: col.length });
            }}
            onDrop={(e) => {
              e.preventDefault();
              drop(s.name, isOver ? over.index : col.length);
            }}
          >
            <header className="flex items-center gap-2 px-3 py-2.5 text-sm">
              <StatusIcon status={s} />
              <span className="font-medium">{s.name}</span>
              <span className="text-muted">{col.length}</span>
              <button
                className="-my-1 ml-auto flex h-7 w-7 items-center justify-center rounded text-muted hover:bg-panel-2 hover:text-fg"
                onClick={() => onAdd(s.name)}
                title={t("New issue")}
                aria-label={t("New issue in {status}", { status: s.name })}
              >
                +
              </button>
            </header>
            <div className="flex min-h-16 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
              {col.map((i, idx) => (
                <Link
                  key={i.id}
                  to={`/issue/${i.identifier}`}
                  data-id={i.identifier}
                  aria-current={i.identifier === selectedId || undefined}
                  onMouseMove={() => i.identifier !== selectedId && onSelect?.(i.identifier)}
                  draggable
                  onDragStart={(e) => {
                    setDragId(i.identifier);
                    e.dataTransfer.effectAllowed = "move";
                  }}
                  onDragEnd={() => {
                    setDragId(null);
                    setOver(null);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    const index = e.clientY < rect.top + rect.height / 2 ? idx : idx + 1;
                    if (!isOver || over.index !== index) setOver({ status: s.name, index });
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    // índice relativo à coluna sem o item arrastado
                    const dragged = col.findIndex((c) => c.identifier === dragId);
                    const target = isOver ? over.index : idx;
                    drop(s.name, dragged !== -1 && dragged < target ? target - 1 : target);
                  }}
                  className={`block rounded-md border bg-panel-2 p-3 ${
                    i.identifier === selectedId ? "border-accent/70 ring-1 ring-accent/40" : "border-line hover:border-muted/50"
                  } ${
                    dragId === i.identifier ? "opacity-40" : ""
                  } ${isOver && reorder && over.index === idx && dragId ? "border-t-accent" : ""}`}
                >
                  <div className="flex items-center gap-2">
                    <StatusButton issue={i} />
                    <span className="flex-1 font-mono text-xs text-muted">{i.identifier}</span>
                    <Avatar user={i.assignee} size={18} />
                  </div>
                  <p className="mt-1.5 text-sm leading-snug">{i.title}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <PriorityIcon priority={i.priority} />
                    <LabelChips issue={i} />
                    <DueChip issue={i} />
                  </div>
                </Link>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
