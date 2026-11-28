import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api";
import { useAuth } from "../auth";
import { browserLocale, fmtDay, LOCALES, t } from "../i18n";

type Token = { id: string; name: string; prefix: string; lastUsedAt: string | null; createdAt: string };

export function SettingsPage() {
  const { user, setUserLocale } = useAuth();
  const qc = useQueryClient();
  const { data: tokens } = useQuery({
    queryKey: ["tokens"],
    queryFn: () => api<{ tokens: Token[] }>("/api/tokens").then((r) => r.tokens),
  });
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [saved, setSaved] = useState("");

  const create = useMutation({
    mutationFn: () => api<{ token: string }>("/api/tokens", { method: "POST", body: { name } }),
    onSuccess: (r) => {
      setCreated(r.token);
      setName("");
      qc.invalidateQueries({ queryKey: ["tokens"] });
    },
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/api/tokens/${id}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["tokens"] }),
  });
  const changePassword = useMutation({
    mutationFn: () => api("/api/auth/me", { method: "PATCH", body: { password } }),
    onSuccess: () => {
      setPassword("");
      setSaved(t("Password changed."));
    },
  });

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:px-8 sm:py-8">
      <h1 className="text-xl font-semibold">{t("Settings")}</h1>

      <section className="mt-8">
        <h2 className="font-medium">{t("Language")}</h2>
        <p className="mt-1 text-sm text-muted">{t("Interface language. Saved to your account.")}</p>
        <select
          className="input mt-3 sm:w-72"
          aria-label={t("Language")}
          value={user?.locale ?? ""}
          onChange={(e) => void setUserLocale(e.target.value || null)}
        >
          <option value="">
            {t("Same as browser ({lang})", { lang: LOCALES.find((l) => l.value === browserLocale())!.label })}
          </option>
          {LOCALES.map((l) => (
            <option key={l.value} value={l.value}>
              {l.label}
            </option>
          ))}
        </select>
      </section>

      <section className="mt-10">
        <h2 className="font-medium">{t("Account")}</h2>
        <p className="mt-1 text-sm text-muted">
          {user?.name} · {user?.email}
        </p>
        <form
          className="mt-3 flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            changePassword.mutate();
          }}
        >
          <input
            className="input"
            type="password"
            autoComplete="new-password"
            placeholder={t("New password (min. 6)")}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button className="btn btn-primary shrink-0" disabled={password.length < 6}>
            {t("Change password")}
          </button>
        </form>
        {(saved || changePassword.error) && (
          <p className="mt-2 text-sm text-muted">{changePassword.error?.message ?? saved}</p>
        )}
      </section>

      <section className="mt-10">
        <h2 className="font-medium">{t("API tokens")}</h2>
        <p className="mt-1 text-sm text-muted">
          {t("For the pmbr CLI, scripts and AI agents. Send it as")}{" "}
          <code className="text-fg">Authorization: Bearer &lt;token&gt;</code>.
        </p>
        <form
          className="mt-3 flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
        >
          <input className="input" placeholder={t("Token name (e.g. laptop CLI)")} value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn btn-primary shrink-0" disabled={!name}>
            {t("Generate token")}
          </button>
        </form>
        {created && (
          <div className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            <p className="mb-1 text-amber-300">{t("Copy it now — it won't be shown again:")}</p>
            <code className="block break-all font-mono text-xs">{created}</code>
          </div>
        )}
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
          {tokens?.map((tk) => (
            <li key={tk.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
              <span className="min-w-0 flex-1 truncate">{tk.name}</span>
              <code className="font-mono text-xs text-muted">{tk.prefix}…</code>
              <span className="text-xs text-muted">
                {tk.lastUsedAt ? t("used {date}", { date: fmtDay(tk.lastUsedAt, { dateStyle: "short" }) }) : t("never used")}
              </span>
              <button className="text-xs text-red-400 hover:text-red-300" onClick={() => revoke.mutate(tk.id)}>
                {t("Revoke")}
              </button>
            </li>
          ))}
          {tokens?.length === 0 && <li className="px-4 py-3 text-sm text-muted">{t("No tokens.")}</li>}
        </ul>
      </section>
    </div>
  );
}
