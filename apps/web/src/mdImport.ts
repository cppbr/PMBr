import { fmtNumber, t } from "./i18n";
// Importação de .md: o arquivo é lido no navegador e descartado — só o texto vai para a API.

export const MD_ACCEPT = ".md,.markdown,.mdown,.txt,text/markdown,text/plain";
const MAX_BYTES = 200 * 1024;
/** mesmo limite de `description` na API */
export const MAX_CHARS = 100_000;

export async function readMarkdownFile(file: File): Promise<string> {
  if (!/\.(md|markdown|mdown|txt)$/i.test(file.name) && !/^text\//.test(file.type))
    throw new Error(t("Use a text file (.md, .markdown or .txt)."));
  if (file.size > MAX_BYTES) throw new Error(t("File too large (max. {kb} KB).", { kb: MAX_BYTES / 1024 }));
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
  } catch {
    throw new Error(t("The file is not UTF-8 text."));
  }
  if (text.includes("\0")) throw new Error(t("The file is not text."));
  text = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (text.length > MAX_CHARS) throw new Error(t("Text too long (max. {n} characters).", { n: fmtNumber(MAX_CHARS) }));
  return text;
}

/** Primeiro `# Título` (antes de qualquer outro conteúdo) vira título; o resto, a descrição. */
export function splitTitle(md: string): { title: string | null; body: string } {
  const m = /^\s*#[ \t]+(.+?)[ \t#]*(?:\n|$)/.exec(md);
  if (!m) return { title: null, body: md.trim() };
  return { title: m[1]!.trim(), body: md.slice(m[0].length).trim() };
}

/** Junta o texto importado ao que já existe (vazio → substitui). */
export const appendText = (current: string, imported: string) =>
  current.trim() ? `${current.replace(/\s+$/, "")}\n\n${imported.trim()}` : imported.trim();
