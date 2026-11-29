import { useCallback, useEffect, useRef } from "react";
import { ApiError, getToken } from "./api";
import { getLocale, t } from "./i18n";

// Imagens anexadas: o arquivo vai para a API (POST /api/attachments), que devolve a URL usada no
// Markdown. A imagem nasce como rascunho; a API a liga à issue quando o texto salvo a cita.

export const IMAGE_ACCEPT = "image/png,image/jpeg,image/gif,image/webp";
const IMAGE_TYPES = new Set(IMAGE_ACCEPT.split(","));
/** mesmo limite da API */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export type Attachment = { id: string; url: string; name: string; mime: string; size: number };

export const isImageFile = (f: File) => f.type.startsWith("image/");

export async function uploadImage(file: File): Promise<Attachment> {
  if (!IMAGE_TYPES.has(file.type)) throw new Error(t("Use a PNG, JPEG, GIF or WebP image."));
  if (file.size > MAX_IMAGE_BYTES) throw new Error(t("Image too large (max. {mb} MB).", { mb: MAX_IMAGE_BYTES / 1024 / 1024 }));
  const token = getToken();
  const res = await fetch("/api/attachments", {
    method: "POST",
    headers: {
      "Content-Type": file.type,
      "X-File-Name": encodeURIComponent(file.name || "image"),
      "Accept-Language": getLocale(),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: file,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? res.statusText);
  return data.attachment as Attachment;
}

/** Texto alternativo seguro para ![alt](url): sem colchetes nem quebras, sem a extensão. */
export const imageMarkdown = (a: Pick<Attachment, "name" | "url">) =>
  `![${a.name.replace(/\.[a-z0-9]+$/i, "").replace(/[[\]\r\n]/g, " ").trim() || "image"}](${a.url})`;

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
 * Rascunhos de imagem de um editor. `discard()` apaga os enviados nesta edição que não ficaram
 * num texto salvo: a API só apaga rascunhos, então pode ser chamado depois de salvar (sobram as
 * imagens citadas) ou ao cancelar (vão todas). Também roda ao desmontar e ao fechar a aba;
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
