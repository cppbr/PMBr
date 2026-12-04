import { createReadStream } from "node:fs";
import { unlink, writeFile } from "node:fs/promises";
import type { FastifyInstance } from "fastify";
import {
  attachmentPath,
  deleteAttachments,
  detectType,
  IMAGE_TYPES,
  isAttachmentId,
  MAX_ATTACHMENT_BYTES,
  newAttachmentId,
  opensInline,
  servedType,
} from "../attachments.js";
import { requireAuth } from "../auth.js";
import { prisma } from "../db.js";
import { fail } from "../i18n.js";

export async function attachmentRoutes(app: FastifyInstance) {
  // o corpo do POST é o próprio arquivo (sem multipart): fetch(url, { body: file })
  app.addContentTypeParser(
    [...Object.keys(IMAGE_TYPES), "application/octet-stream"],
    { parseAs: "buffer", bodyLimit: MAX_ATTACHMENT_BYTES },
    (_req, body, done) => done(null, body),
  );

  /**
   * Envia um arquivo (imagem, PDF, documento). Nasce como rascunho e é ligado à issue quando o
   * texto salvo o cita. O cliente manda imagens com o próprio tipo e o resto como octet-stream.
   */
  app.post("/api/attachments", { preHandler: requireAuth }, async (req, reply) => {
    const buf = req.body;
    if (!Buffer.isBuffer(buf) || !buf.length) throw fail(400, "attachment_empty");
    let name = "file";
    try {
      name = decodeURIComponent(String(req.headers["x-file-name"] ?? "")).trim() || name;
    } catch {
      /* nome inválido: usa o padrão */
    }
    name = name.replace(/[\r\n\]\[]/g, " ").slice(0, 200);
    const mime = detectType(buf, name);
    if (!mime) throw fail(415, "attachment_type");

    const id = newAttachmentId();
    const file = attachmentPath(id, mime);
    await writeFile(file, buf, { flag: "wx" });
    try {
      const a = await prisma.attachment.create({
        data: { id, uploaderId: req.user.id, originalName: name, mime, size: buf.length },
      });
      return reply.code(201).send({ attachment: { id: a.id, url: `/api/attachments/${a.id}`, name: a.originalName, mime, size: a.size } });
    } catch (e) {
      await unlink(file).catch(() => {});
      throw e;
    }
  });

  /**
   * Entrega o arquivo. Sem token de propósito: <img> e links não enviam Authorization.
   * Imagem, PDF e texto abrem no navegador (texto sempre como text/plain); o resto é baixado.
   * O id tem 128 bits aleatórios, então só quem viu o link chega aqui.
   */
  app.get<{ Params: { id: string } }>("/api/attachments/:id", async (req, reply) => {
    const { id } = req.params;
    const a = isAttachmentId(id) ? await prisma.attachment.findUnique({ where: { id } }) : null;
    if (!a) throw fail(404, "attachment_not_found");
    const stream = createReadStream(attachmentPath(a.id, a.mime));
    await new Promise<void>((resolve, reject) => {
      stream.once("open", () => resolve());
      stream.once("error", reject);
    }).catch(() => {
      throw fail(404, "attachment_not_found");
    });
    reply
      .header("Content-Type", servedType(a.mime))
      .header("Content-Length", a.size)
      .header("Cache-Control", "private, max-age=31536000, immutable")
      .header("X-Content-Type-Options", "nosniff")
      .header("Content-Disposition", `${opensInline(a.mime) ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(a.originalName)}`);
    // o visualizador de PDF do navegador não abre sob default-src 'none'; o resto fica travado
    if (a.mime !== "application/pdf") reply.header("Content-Security-Policy", "default-src 'none'");
    return reply.send(stream);
  });

  /** Descarta um rascunho (edição cancelada). Anexos já usados numa issue não são apagados por aqui. */
  app.delete<{ Params: { id: string } }>("/api/attachments/:id", { preHandler: requireAuth }, async (req) => {
    const { id } = req.params;
    const a = isAttachmentId(id)
      ? await prisma.attachment.findFirst({ where: { id, issueId: null, uploaderId: req.user.id }, select: { id: true, mime: true } })
      : null;
    if (a) await deleteAttachments([a]);
    return { ok: true, deleted: !!a };
  });
}
