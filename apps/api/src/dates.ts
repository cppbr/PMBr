/**
 * Datas "de dia" (prazo, início/fim de ciclo) são guardadas como meia-noite UTC do dia (AAAA-MM-DDT00:00Z).
 * "Hoje" usa o dia LOCAL do servidor (variável TZ): às 21h em São Paulo já é amanhã em UTC,
 * e usar o dia UTC faria um ciclo "terminar" ou um prazo "atrasar" 3h antes da hora.
 */
export const DAY_MS = 86_400_000;

export function today(now = new Date()): Date {
  return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
}

export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY_MS);

export function parseDay(s: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw Object.assign(new Error(`Data inválida: ${s} (use AAAA-MM-DD)`), { statusCode: 400 });
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s)
    throw Object.assign(new Error(`Data inválida: ${s}`), { statusCode: 400 });
  return d;
}

export const formatDay = (d: Date) => d.toISOString().slice(0, 10);
