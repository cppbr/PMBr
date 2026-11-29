import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { readdir, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { prisma } from "./db.js";

// Imagens anexadas a issues/comentários. O arquivo fica em disco (UPLOAD_DIR, padrão apps/api/uploads)
// com o nome <id>.<ext>; o banco guarda só os metadados (tabela Attachment).

export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR ?? fileURLToPath(new URL("../uploads", import.meta.url)));
mkdirSync(UPLOAD_DIR, { recursive: true });

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** Tipos aceitos → extensão. SVG fica de fora (pode carregar script). */
export const IMAGE_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

/** Confere o tipo real pelos primeiros bytes (não confia no Content-Type do cliente). */
export function sniffImage(buf: Buffer): string | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.subarray(0, 6).toString("latin1"))) return "image/gif";
  if (buf.length >= 12 && buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP")
    return "image/webp";
  return null;
}

/** id aleatório (128 bits, url-safe): também é o nome do arquivo, então nunca repete nem é adivinhável. */
export const newAttachmentId = () => randomBytes(16).toString("base64url");

const ID_RE = /^[A-Za-z0-9_-]{22}$/;
export const isAttachmentId = (id: string) => ID_RE.test(id);

export const attachmentPath = (id: string, mime: string) => path.join(UPLOAD_DIR, `${id}.${IMAGE_TYPES[mime] ?? "bin"}`);

/** ids citados num texto Markdown (/api/attachments/<id>) */
export function referencedIds(text: string): Set<string> {
  const ids = new Set<string>();
  for (const m of text.matchAll(/\/api\/attachments\/([A-Za-z0-9_-]{22})(?![A-Za-z0-9_-])/g)) ids.add(m[1]!);
  return ids;
}

async function removeFiles(rows: { id: string; mime: string }[]) {
  await Promise.all(rows.map((r) => unlink(attachmentPath(r.id, r.mime)).catch(() => {})));
}

/** Apaga registros e arquivos. */
export async function deleteAttachments(rows: { id: string; mime: string }[]) {
  if (!rows.length) return;
  await prisma.attachment.deleteMany({ where: { id: { in: rows.map((r) => r.id) } } });
  await removeFiles(rows);
}

/**
 * Depois de salvar a descrição ou um comentário: liga à issue os rascunhos citados no texto e
 * apaga os anexos da issue que não aparecem mais nem na descrição nem em nenhum comentário.
 */
export async function syncIssueAttachments(issueId: string) {
  const issue = await prisma.issue.findUnique({
    where: { id: issueId },
    select: { description: true, comments: { select: { body: true } }, attachments: { select: { id: true, mime: true } } },
  });
  if (!issue) return;
  const used = referencedIds([issue.description, ...issue.comments.map((c) => c.body)].join("\n"));
  if (used.size) {
    await prisma.attachment.updateMany({ where: { id: { in: [...used] }, issueId: null }, data: { issueId } });
  }
  await deleteAttachments(issue.attachments.filter((a) => !used.has(a.id)));
}

/** Arquivos de uma issue prestes a ser excluída (o banco apaga as linhas em cascata; os arquivos, não). */
export async function attachmentsOfIssue(issueId: string) {
  return prisma.attachment.findMany({ where: { issueId }, select: { id: true, mime: true } });
}
export const removeAttachmentFiles = removeFiles;

const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

/**
 * Faxina: rascunhos com mais de 24 h (aba fechada sem salvar) e arquivos sem registro
 * (ex.: projeto excluído — a cascata do banco não apaga arquivos).
 */
export async function sweepAttachments(log?: { info: (o: object, m: string) => void }) {
  const old = await prisma.attachment.findMany({
    where: { issueId: null, createdAt: { lt: new Date(Date.now() - DRAFT_TTL_MS) } },
    select: { id: true, mime: true },
  });
  await deleteAttachments(old);

  let orphans = 0;
  const files = await readdir(UPLOAD_DIR).catch(() => [] as string[]);
  const byId = new Map(files.map((f) => [f.replace(/\.[^.]+$/, ""), f]));
  if (byId.size) {
    const known = new Set(
      (await prisma.attachment.findMany({ where: { id: { in: [...byId.keys()] } }, select: { id: true } })).map((a) => a.id),
    );
    for (const [id, file] of byId) {
      if (known.has(id)) continue;
      const full = path.join(UPLOAD_DIR, file);
      // margem de 1 h: não apaga um upload que acabou de gravar o arquivo e ainda vai criar a linha
      const s = await stat(full).catch(() => null);
      if (s?.isFile() && Date.now() - s.mtimeMs > 60 * 60 * 1000) {
        await unlink(full).catch(() => {});
        orphans++;
      }
    }
  }
  if (old.length || orphans) log?.info({ drafts: old.length, orphans }, "attachments sweep");
}
