// Idioma do MCP/CLI: inglês por padrão (projeto global); pt-BR opcional.
// Fontes, em ordem: --lang, PMBR_LANG, "lang" do perfil/raiz de ~/.pmbr.json.

export const LANGS = ["en", "pt-BR"];

/** "pt", "pt_BR", "pt-br" → "pt-BR"; qualquer outro → "en". */
export const normalizeLang = (v) => (/^pt/i.test(String(v ?? "")) ? "pt-BR" : "en");

/** L("English", "Português") escolhe o texto do idioma. */
export const makeL = (lang) => (en, pt) => (lang === "pt-BR" ? pt : en);
