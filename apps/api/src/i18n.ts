import { AsyncLocalStorage } from "node:async_hooks";
import type { FastifyRequest } from "fastify";

// Mensagens da API em inglês (padrão) e pt-BR. O idioma vem do header Accept-Language
// (a web envia o idioma escolhido; CLI/MCP enviam o deles). As respostas de erro trazem
// { error: texto traduzido, code: chave estável } — clientes devem decidir pelo `code`.

export type Lang = "en" | "pt-BR";
export const LANGS: Lang[] = ["en", "pt-BR"];

const MESSAGES = {
  internal: { en: "Internal error", "pt-BR": "Erro interno" },
  not_authenticated: { en: "Not authenticated", "pt-BR": "Não autenticado" },
  invalid_token: { en: "Invalid or expired token", "pt-BR": "Token inválido ou expirado" },
  email_taken: { en: "E-mail already registered", "pt-BR": "E-mail já cadastrado" },
  bad_credentials: { en: "Wrong e-mail or password", "pt-BR": "E-mail ou senha incorretos" },
  password_too_short: { en: "Password must have at least 6 characters", "pt-BR": "A senha precisa de pelo menos 6 caracteres" },
  project_not_found: { en: "Project {key} not found", "pt-BR": "Projeto {key} não encontrado" },
  project_key_taken: { en: "Key {key} already exists", "pt-BR": "Chave {key} já existe" },
  issue_not_found: { en: "Issue {id} not found", "pt-BR": "Issue {id} não encontrada" },
  view_not_found: { en: 'View "{ref}" not found', "pt-BR": 'Visão "{ref}" não encontrada' },
  invalid_status: { en: "Invalid status for this project", "pt-BR": "Status inválido para este projeto" },
  project_without_status: { en: "Project has no statuses configured", "pt-BR": "Projeto sem status configurado" },
  user_not_found: { en: "User {user} not found", "pt-BR": "Usuário {user} não encontrado" },
  invalid_date: { en: "Invalid date: {value} (use YYYY-MM-DD)", "pt-BR": "Data inválida: {value} (use AAAA-MM-DD)" },
  cycle_not_found: { en: "Cycle not found", "pt-BR": "Ciclo não encontrado" },
  cycle_ref_not_found: { en: 'Cycle "{ref}" not found in this project', "pt-BR": 'Ciclo "{ref}" não encontrado neste projeto' },
  no_current_cycle: { en: "The project has no current cycle", "pt-BR": "O projeto não tem ciclo atual" },
  no_upcoming_cycle: { en: "The project has no upcoming cycle", "pt-BR": "O projeto não tem próximo ciclo" },
  cycle_end_before_start: { en: "The cycle must end after it starts", "pt-BR": "O fim do ciclo deve ser depois do início" },
  cycle_overlap: {
    en: "Overlaps {name} ({start} to {end}). Cycles cannot overlap.",
    "pt-BR": "Conflita com {name} ({start} a {end}). Ciclos não podem se sobrepor.",
  },
  target_cycle_not_found: { en: "Target cycle not found in this project", "pt-BR": "Ciclo de destino não encontrado neste projeto" },
  same_cycle: { en: "Target is the same as the source", "pt-BR": "Destino igual à origem" },
  cycle_default_name: { en: "Cycle {n}", "pt-BR": "Ciclo {n}" },
  attachment_empty: { en: "Empty file", "pt-BR": "Arquivo vazio" },
  attachment_type: {
    en: "File type not supported. Use an image, PDF, Office/OpenDocument, text/Markdown, script, CSV, JSON or ZIP file",
    "pt-BR": "Tipo de arquivo não aceito. Use imagem, PDF, Office/OpenDocument, texto/Markdown, script, CSV, JSON ou ZIP",
  },
  attachment_not_found: { en: "Attachment not found", "pt-BR": "Anexo não encontrado" },
} satisfies Record<string, Record<Lang, string>>;

export type MessageCode = keyof typeof MESSAGES;
type Params = Record<string, string | number>;

const store = new AsyncLocalStorage<Lang>();

export function parseLang(header: string | undefined): Lang {
  // "pt-BR,pt;q=0.9,en;q=0.8" → primeiro idioma suportado
  for (const part of (header ?? "").split(",")) {
    const tag = part.split(";")[0]!.trim().toLowerCase();
    if (tag.startsWith("pt")) return "pt-BR";
    if (tag.startsWith("en")) return "en";
  }
  return "en";
}

/** Hook onRequest: o idioma da requisição fica disponível para t() em qualquer lugar. */
export function langHook(req: FastifyRequest, _reply: unknown, done: () => void) {
  store.run(parseLang(req.headers["accept-language"]), done);
}

export const currentLang = (): Lang => store.getStore() ?? "en";

export function t(code: MessageCode, params: Params = {}, lang: Lang = currentLang()) {
  return MESSAGES[code][lang].replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? `{${k}}`));
}

export class AppError extends Error {
  constructor(
    public statusCode: number,
    public code: MessageCode,
    public params: Params = {},
  ) {
    super(t(code, params, "en"));
  }
}

export const fail = (statusCode: number, code: MessageCode, params?: Params) => new AppError(statusCode, code, params);

export const isMessageCode = (s: string): s is MessageCode => Object.hasOwn(MESSAGES, s);
