import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { makeL, normalizeLang } from "./i18n.mjs";

/** Ignora variáveis vazias ou não expandidas pelo cliente (ex.: "$PMBR_TOKEN", "${env:X}"). */
const env = (name) => {
  const v = process.env[name]?.trim();
  return v && !v.startsWith("$") ? v : undefined;
};

/**
 * Config: variáveis de ambiente > perfil > raiz de ~/.pmbr.json (o mesmo arquivo da CLI).
 * Perfis permitem um token por IA: { "token": "...", "profiles": { "gemini": { "token": "..." } } }
 */
export function loadConfig(profile = env("PMBR_PROFILE"), langArg) {
  let file = {};
  try {
    file = JSON.parse(readFileSync(join(homedir(), ".pmbr.json"), "utf8"));
  } catch {}
  const p = profile ? file.profiles?.[profile] : undefined;
  const base = { ...file, ...p };
  const lang = normalizeLang(langArg ?? env("PMBR_LANG") ?? base.lang);
  if (profile && !p) console.error(makeL(lang)(`[pmbr] profile "${profile}" not found in ~/.pmbr.json`, `[pmbr] perfil "${profile}" não encontrado em ~/.pmbr.json`));
  return {
    url: (env("PMBR_URL") ?? base.url ?? "http://127.0.0.1:4000").replace(/\/$/, ""),
    webUrl: (env("PMBR_WEB_URL") ?? base.webUrl ?? "http://localhost:5173").replace(/\/$/, ""),
    token: env("PMBR_TOKEN") ?? (profile ? p?.token : file.token),
    lang,
  };
}

export class ApiError extends Error {}

/** Cliente mínimo da API REST do PMBr, preso a um token. */
export function createApi({ url, token, lang = "en" }) {
  const L = makeL(lang);
  return async function api(method, path, body) {
    if (!token) throw new ApiError(L("No PMBr token. Set PMBR_TOKEN or run `pmbr login --token <token>`.", "Sem token do PMBr. Defina PMBR_TOKEN ou rode `pmbr login --token <token>`."));
    let res;
    try {
      res = await fetch(url + path, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          "Accept-Language": lang,
          ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      throw new ApiError(L(`PMBr API unreachable at ${url} (${e.cause?.code ?? e.message}). Is it running?`, `API do PMBr inacessível em ${url} (${e.cause?.code ?? e.message}). Ela está rodando?`));
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(`${res.status}: ${data.error ?? res.statusText}`);
    return data;
  };
}
