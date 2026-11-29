import { createReadStream } from "node:fs";
import { unlink, writeFile } from "node:fs/promises";
import type { FastifyInstance } from "fastify";
import {
  attachmentPath,
  deleteAttachments,
  IMAGE_TYPES,
  isAttachmentId,
  MAX_ATTACHMENT_BYTES,
  newAttachmentId,
  sniffImage,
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

  /** Envia uma imagem. Ela nasce como rascunho e é ligada à issue quando o texto salvo a cita. */
  app.post("/api/attachments", { preHandler: requireAuth }, async (req, reply) => {
    const buf = req.body;
    if (!Buffer.isBuffer(buf) || !buf.length) throw fail(400, "attachment_empty");
    const mime = sniffImage(buf);
    if (!mime) throw fail(415, "attachment_type");
    let name = "image";
    try {
      name = decodeURIComponent(String(req.headers["x-file-name"] ?? "")).trim() || name;
    } catch {
      /* nome inválido: usa o padrão */
    }
    name = name.replace(/[\r\n\]\[]/g, " ").slice(0, 200);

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
   * Entrega a imagem. Sem token de propósito: <img> não envia Authorization.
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
    return reply
      .header("Content-Type", a.mime)
      .header("Content-Length", a.size)
      .header("Cache-Control", "private, max-age=31536000, immutable")
      .header("X-Content-Type-Options", "nosniff")
      .header("Content-Security-Policy", "default-src 'none'")
      .header("Content-Disposition", `inline; filename*=UTF-8''${encodeURIComponent(a.originalName)}`)
      .send(stream);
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
