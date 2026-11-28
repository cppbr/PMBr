/** Minúsculas e sem acentos: "Configurações" → "configuracoes". */
export const normalize = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Pontuação de correspondência aproximada (maior = melhor; null = não casa).
 * Ordem: prefixo > início de palavra > substring > subsequência (letras em ordem, com bônus
 * para letras consecutivas e iniciais de palavra — "ti" casa "Todas as Issues").
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = normalize(query).trim();
  if (!q) return 0;
  const t = normalize(text);
  const idx = t.indexOf(q);
  if (idx === 0) return 1000 - t.length;
  const wordStart = idx > 0 && /[\s\-/]/.test(t[idx - 1]!);
  if (wordStart) return 800 - idx;
  // iniciais das palavras: "ti" → "Todas as Issues", "ni" → "Nova Issue"
  const initials = t
    .split(/[\s\-/]+/)
    .filter((w) => w.length > 2 || w === t)
    .map((w) => w[0])
    .join("");
  const compact = q.replace(/\s+/g, "");
  if (compact.length >= 2 && initials.startsWith(compact)) return 700 - initials.length;
  if (idx > 0) return 600 - idx;

  let from = 0;
  let last = -2;
  let score = 0;
  for (const ch of q) {
    if (ch === " ") continue;
    const f = t.indexOf(ch, from);
    if (f === -1) return null;
    score += f === last + 1 ? 6 : 1;
    if (f === 0 || /[\s\-/]/.test(t[f - 1]!)) score += 4;
    last = f;
    from = f + 1;
  }
  return score;
}
