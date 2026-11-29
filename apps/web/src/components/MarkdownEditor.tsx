import { useRef, useState } from "react";
import { type Attachment, IMAGE_ACCEPT, imageMarkdown, isImageFile, uploadImage } from "../attachments";
import { MD_ACCEPT, readMarkdownFile } from "../mdImport";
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
  /** habilita "Anexar imagem", colar e arrastar imagens; recebe cada imagem enviada (rascunho) */
  onImageUploaded?: (a: Attachment) => void;
};

let uploadSeq = 0;

/** Textarea de Markdown com abas Escrever / Visualizar e importação opcional de .md. */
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
  onImageUploaded,
}: Props) {
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [dragging, setDragging] = useState(false);
  const [importError, setImportError] = useState("");
  const [uploading, setUploading] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  // o upload termina depois: lê sempre o texto mais recente
  const valueRef = useRef(value);
  valueRef.current = value;
  const acceptsDrop = !!onImport || !!onImageUploaded;

  /** Envia as imagens e põe o Markdown delas no cursor (um marcador "Enviando…" enquanto sobe). */
  const uploadImages = (files: File[]) => {
    if (!onImageUploaded || !files.length) return;
    setImportError("");
    setTab("write");
    const el = areaRef.current;
    const cur = valueRef.current;
    const start = el ? el.selectionStart : cur.length;
    const end = el ? el.selectionEnd : cur.length;
    const marks = files.map(
      (f) => `![${t("Uploading {name}…", { name: (f.name || "image").replace(/[[\]\r\n]/g, " ") })} #${++uploadSeq}]()`,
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
        const a = await uploadImage(file);
        onImageUploaded(a);
        replacement = imageMarkdown(a);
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
    const images = files.filter(isImageFile);
    if (images.length && onImageUploaded) return uploadImages(images);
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
        <span className="ml-auto flex items-center gap-2 text-xs text-muted">
          {onImageUploaded && (
            <>
              <button
                type="button"
                className="rounded px-2 py-0.5 hover:bg-panel-2 hover:text-fg"
                title={t("Attach an image (PNG, JPEG, GIF or WebP). You can also paste or drag and drop it.")}
                onClick={() => imageRef.current?.click()}
              >
                {uploading ? t("Uploading…") : t("Attach image")}
              </button>
              <input
                ref={imageRef}
                type="file"
                accept={IMAGE_ACCEPT}
                multiple
                className="hidden"
                aria-label={t("Image file")}
                onChange={(e) => {
                  uploadImages([...(e.target.files ?? [])]);
                  e.target.value = "";
                }}
              />
            </>
          )}
          {onImport && (
            <>
              <button
                type="button"
                className="rounded px-2 py-0.5 hover:bg-panel-2 hover:text-fg"
                title={t("Import the text of a .md file (the file itself is not stored). You can also drag and drop it.")}
                onClick={() => fileRef.current?.click()}
              >
                {t("Import .md")}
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
          <span className="hidden sm:inline">Markdown</span>
        </span>
      </div>
      {tab === "write" ? (
        <textarea
          ref={areaRef}
          className={`block w-full resize-y bg-transparent px-3 py-2 text-base leading-relaxed outline-none placeholder:text-muted sm:text-sm ${className}`}
          aria-label={ariaLabel}
          placeholder={dragging ? (onImageUploaded ? t("Drop the file here") : t("Drop the .md file here")) : placeholder}
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={onBlur}
          onPaste={(e) => {
            if (!onImageUploaded) return;
            const images = [...e.clipboardData.files].filter(isImageFile);
            if (!images.length) return;
            e.preventDefault();
            uploadImages(images);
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
