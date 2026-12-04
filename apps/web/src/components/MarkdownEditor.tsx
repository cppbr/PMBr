import { useRef, useState } from "react";
import { ATTACH_ACCEPT, type Attachment, attachmentMarkdown, isAttachableFile, uploadAttachment } from "../attachments";
import { MD_ACCEPT, readMarkdownFile } from "../mdImport";
import { FileImportIcon, PaperclipIcon } from "./icons";
import { Markdown } from "./Markdown";
import { t } from "../i18n";

type Props = {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  ariaLabel?: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLTextAreaElement>;
  onBlur?: React.FocusEventHandler<HTMLTextAreaElement>;
  /** habilita "Importar .md" e arrastar-soltar; recebe o texto do arquivo (o arquivo é descartado) */
  onImport?: (text: string, fileName: string) => void;
  /** habilita "Anexar arquivo", colar e arrastar arquivos; recebe cada anexo enviado (rascunho) */
  onFileUploaded?: (a: Attachment) => void;
};

let uploadSeq = 0;

/** arquivo que "Importar .md" lê como texto (ao arrastar, vai para a importação em vez de virar anexo) */
const isMarkdownFile = (f: File) => /\.(md|markdown|mdown|txt)$/i.test(f.name);

/** Textarea de Markdown com abas Escrever / Visualizar, anexos e importação opcional de .md. */
export function MarkdownEditor({
  value,
  onChange,
  placeholder,
  className = "min-h-32",
  autoFocus,
  ariaLabel,
  onKeyDown,
  onBlur,
  onImport,
  onFileUploaded,
}: Props) {
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [dragging, setDragging] = useState(false);
  const [importError, setImportError] = useState("");
  const [uploading, setUploading] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const attachRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  // o upload termina depois: lê sempre o texto mais recente
  const valueRef = useRef(value);
  valueRef.current = value;
  const acceptsDrop = !!onImport || !!onFileUploaded;

  /** Envia os arquivos e põe o Markdown deles no cursor (um marcador "Enviando…" enquanto sobe). */
  const uploadFiles = (files: File[]) => {
    if (!onFileUploaded || !files.length) return;
    setImportError("");
    setTab("write");
    const el = areaRef.current;
    const cur = valueRef.current;
    const start = el ? el.selectionStart : cur.length;
    const end = el ? el.selectionEnd : cur.length;
    const marks = files.map(
      (f) => `![${t("Uploading {name}…", { name: (f.name || "file").replace(/[[\]\r\n]/g, " ") })} #${++uploadSeq}]()`,
    );
    const before = cur.slice(0, start);
    const insert = (before && !before.endsWith("\n") ? "\n" : "") + marks.join("\n") + "\n";
    const next = before + insert + cur.slice(end);
    onChange(next);
    valueRef.current = next;
    requestAnimationFrame(() => {
      const pos = before.length + insert.length;
      areaRef.current?.setSelectionRange(pos, pos);
      areaRef.current?.focus();
    });
    files.forEach(async (file, i) => {
      const mark = marks[i]!;
      setUploading((n) => n + 1);
      let replacement = "";
      try {
        const a = await uploadAttachment(file);
        onFileUploaded(a);
        replacement = attachmentMarkdown(a);
      } catch (e) {
        setImportError((e as Error).message);
      } finally {
        setUploading((n) => n - 1);
      }
      const latest = valueRef.current;
      const updated = replacement
        ? latest.replace(mark, () => replacement)
        : latest.replace(mark + "\n", "").replace(mark, "");
      if (updated !== latest) {
        valueRef.current = updated;
        onChange(updated);
      }
    });
  };

  const dropFiles = (files: File[]) => {
    if (onImport && files.length === 1 && isMarkdownFile(files[0]!)) return importFile(files[0]);
    if (onFileUploaded) return uploadFiles(files);
    importFile(files[0]);
  };

  const importFile = async (file: File | undefined) => {
    if (!file || !onImport) return;
    setImportError("");
    try {
      onImport(await readMarkdownFile(file), file.name);
      setTab("write");
    } catch (e) {
      setImportError((e as Error).message);
    }
  };

  const toolCls =
    "inline-flex items-center gap-1.5 rounded-md border border-line bg-panel-2 px-2 py-1 text-xs text-fg/80 transition-colors hover:border-accent/60 hover:text-fg";
  const tabCls = (t: typeof tab) =>
    `rounded px-2 py-0.5 text-xs ${tab === t ? "bg-panel-2 text-fg" : "text-muted hover:text-fg"}`;
  return (
    <div
      className={`rounded-md border bg-panel focus-within:border-accent ${dragging ? "border-accent ring-2 ring-accent/30" : "border-line"}`}
      onDragOver={(e) => {
        if (!acceptsDrop || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
      }}
      onDrop={(e) => {
        if (!acceptsDrop || !e.dataTransfer.files.length) return;
        e.preventDefault();
        setDragging(false);
        dropFiles([...e.dataTransfer.files]);
      }}
    >
      <div className="flex items-center gap-1 border-b border-line px-2 py-1" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "write"} className={tabCls("write")} onClick={() => setTab("write")}>
          {t("Write")}
        </button>
        <button type="button" role="tab" aria-selected={tab === "preview"} className={tabCls("preview")} onClick={() => setTab("preview")}>
          {t("Preview")}
        </button>
        <span className="ml-auto flex items-center gap-1">
          {onFileUploaded && (
            <>
              <button
                type="button"
                className={toolCls}
                title={t("Attach a file: image, PDF, Office/OpenDocument, text/Markdown, script, CSV, JSON or ZIP (max. 10 MB). You can also paste or drag and drop it.")}
                aria-label={t("Attach file")}
                onClick={() => attachRef.current?.click()}
              >
                <PaperclipIcon />
                <span className="hidden sm:inline">{uploading ? t("Uploading…") : t("Attach file")}</span>
              </button>
              <input
                ref={attachRef}
                type="file"
                accept={ATTACH_ACCEPT}
                multiple
                className="hidden"
                aria-label={t("Attachment file")}
                onChange={(e) => {
                  uploadFiles([...(e.target.files ?? [])]);
                  e.target.value = "";
                }}
              />
            </>
          )}
          {onImport && (
            <>
              <button
                type="button"
                className={toolCls}
                title={t("Import the text of a .md file (the file itself is not stored). You can also drag and drop it.")}
                aria-label={t("Import .md")}
                onClick={() => fileRef.current?.click()}
              >
                <FileImportIcon />
                <span className="hidden sm:inline">{t("Import .md")}</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept={MD_ACCEPT}
                className="hidden"
                aria-label={t("Markdown file")}
                onChange={(e) => {
                  importFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </>
          )}
        </span>
      </div>
      {tab === "write" ? (
        <textarea
          ref={areaRef}
          className={`block w-full resize-y bg-transparent px-3 py-2 text-base leading-relaxed outline-none placeholder:text-muted sm:text-sm ${className}`}
          aria-label={ariaLabel}
          placeholder={dragging ? (onFileUploaded ? t("Drop the file here") : t("Drop the .md file here")) : placeholder}
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={onBlur}
          onPaste={(e) => {
            if (!onFileUploaded) return;
            const files = [...e.clipboardData.files].filter(isAttachableFile);
            if (!files.length) return;
            e.preventDefault();
            uploadFiles(files);
          }}
        />
      ) : (
        <div className={`px-3 py-2 ${className}`}>
          {value.trim() ? <Markdown>{value}</Markdown> : <p className="text-sm text-muted">{t("Nothing to preview.")}</p>}
        </div>
      )}
      {importError && (
        <p role="alert" className="border-t border-line px-3 py-1.5 text-xs text-red-400">
          {importError}
        </p>
      )}
    </div>
  );
}
