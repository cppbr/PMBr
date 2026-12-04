import { useCallback, useEffect, useRef } from "react";
import { ApiError, getToken } from "./api";
import { getLocale, t } from "./i18n";

// Arquivos anexados: o arquivo vai para a API (POST /api/attachments), que devolve a URL usada no
// Markdown. Nasce como rascunho; a API o liga à issue quando o texto salvo o cita.
// Imagens entram embutidas (![nome](url)); PDF, documentos etc. entram como link ([📎 nome](url)).

const IMAGE_MIMES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
const IMAGE_TYPES = new Set(IMAGE_MIMES);
/** extensões aceitas além das imagens (a API confere o conteúdo) */
const FILE_EXTS = [
  ..."pdf doc docx xls xlsx ppt pptx odt ods odp txt log md csv json zip".split(" "),
  // scripts, prompts e configs (a API serve como texto puro)
  ..."prompt sh bash zsh ps1 psm1 bat cmd py rb pl php js mjs cjs ts tsx jsx java kt go rs c h cpp hpp cs swift lua r".split(" "),
  ..."sql yaml yml toml ini conf cfg xml html css scss diff patch".split(" "),
];
export const ATTACH_ACCEPT = [...IMAGE_MIMES, ...FILE_EXTS.map((e) => `.${e}`)].join(",");
/** mesmo limite da API */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export type Attachment = { id: string; url: string; name: string; mime: string; size: number };

const extOf = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";
export const isImageFile = (f: File) => IMAGE_TYPES.has(f.type);
/** arquivo que o anexo aceita (imagem ou extensão conhecida) */
export const isAttachableFile = (f: File) => isImageFile(f) || FILE_EXTS.includes(extOf(f.name));

export async function uploadAttachment(file: File): Promise<Attachment> {
  if (!isAttachableFile(file))
    throw new Error(t("File type not supported. Use an image, PDF, Office/OpenDocument, text/Markdown, script, CSV, JSON or ZIP file."));
  if (file.size > MAX_ATTACHMENT_BYTES)
    throw new Error(t("File too large (max. {mb} MB).", { mb: MAX_ATTACHMENT_BYTES / 1024 / 1024 }));
  const token = getToken();
  const res = await fetch("/api/attachments", {
    method: "POST",
    headers: {
      "Content-Type": isImageFile(file) ? file.type : "application/octet-stream",
      "X-File-Name": encodeURIComponent(file.name || "file"),
      "Accept-Language": getLocale(),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: file,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? res.statusText);
  return data.attachment as Attachment;
}

const safeLabel = (s: string) => s.replace(/[[\]\r\n]/g, " ").trim();

/** Markdown do anexo: imagem embutida (alt sem a extensão) ou link com o nome do arquivo. */
export const attachmentMarkdown = (a: Pick<Attachment, "name" | "url" | "mime">) =>
  a.mime.startsWith("image/")
    ? `![${safeLabel(a.name.replace(/\.[a-z0-9]+$/i, "")) || "image"}](${a.url})`
    : `[📎 ${safeLabel(a.name) || "file"}](${a.url})`;

function discardIds(ids: Iterable<string>, keepalive = false) {
  const token = getToken();
  for (const id of ids) {
    void fetch(`/api/attachments/${id}`, {
      method: "DELETE",
      keepalive,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    }).catch(() => {});
  }
}

/**
 * Rascunhos de anexo de um editor. `discard()` apaga os enviados nesta edição que não ficaram
 * num texto salvo: a API só apaga rascunhos, então pode ser chamado depois de salvar (sobram os
 * citados) ou ao cancelar (vão todos). Também roda ao desmontar e ao fechar a aba;
 * o que escapar a API apaga em 24 h.
 */
export function useImageDrafts() {
  const ids = useRef(new Set<string>());
  const track = useCallback((a: Attachment) => void ids.current.add(a.id), []);
  const discard = useCallback(() => {
    discardIds(ids.current);
    ids.current = new Set();
  }, []);
  useEffect(() => {
    const onHide = () => {
      discardIds(ids.current, true);
      ids.current = new Set();
    };
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      discard();
    };
  }, [discard]);
  return { track, discard };
}
