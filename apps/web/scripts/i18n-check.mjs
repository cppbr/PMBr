// Confere as traduções: toda chave usada no código (t("…"), N_("…"), tn(n, "…", "…"))
// precisa existir em cada idioma, e traduções sem uso são apontadas. Sai com 1 se faltar algo.
// Uso: npm run i18n:check -w @pmbr/web
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("../src", import.meta.url));
const LIT = String.raw`("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')`;
const single = new RegExp(String.raw`\b(?:t|N_)\(\s*` + LIT, "g");
const plural = new RegExp(String.raw`\btn\([^,()]+(?:\([^()]*\))?[^,()]*,\s*` + LIT + String.raw`\s*,\s*` + LIT, "g");
const unquote = (lit) => (lit[0] === "'" ? JSON.parse(`"${lit.slice(1, -1).replace(/\\'/g, "'").replace(/"/g, '\\"')}"`) : JSON.parse(lit));

const files = [];
const walk = (dir) => {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(ts|tsx)$/.test(f) && !p.includes(join("src", "i18n"))) files.push(p);
  }
};
walk(src);

const used = new Map(); // chave → primeiro arquivo
for (const f of files) {
  const code = readFileSync(f, "utf8");
  for (const m of code.matchAll(single)) used.has(unquote(m[1])) || used.set(unquote(m[1]), relative(src, f));
  for (const m of code.matchAll(plural))
    for (const lit of [m[1], m[2]]) used.has(unquote(lit)) || used.set(unquote(lit), relative(src, f));
}

let failed = false;
for (const lang of ["pt-BR"]) {
  const text = readFileSync(join(src, "i18n", `${lang}.ts`), "utf8");
  const keys = new Set([...text.matchAll(/^\s*("(?:[^"\\]|\\.)*"):/gm)].map((m) => JSON.parse(m[1])));
  const missing = [...used.keys()].filter((k) => !keys.has(k));
  const unused = [...keys].filter((k) => !used.has(k));
  console.log(`${lang}: ${used.size} chaves usadas, ${keys.size} traduções`);
  for (const k of missing) console.log(`  FALTA  ${JSON.stringify(k)}  (${used.get(k)})`);
  for (const k of unused) console.log(`  sem uso ${JSON.stringify(k)}`);
  if (missing.length) failed = true;
}
process.exit(failed ? 1 : 0);
