import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "../api";
import { useAuth } from "../auth";

type Token = { id: string; name: string; prefix: string; lastUsedAt: string | null; createdAt: string };

export function SettingsPage() {
  const { user } = useAuth();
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
      setSaved("Senha alterada.");
    },
  });

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:px-8 sm:py-8">
      <h1 className="text-xl font-semibold">Configurações</h1>

      <section className="mt-8">
        <h2 className="font-medium">Conta</h2>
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
            placeholder="Nova senha (mín. 6)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <button className="btn btn-primary shrink-0" disabled={password.length < 6}>
            Alterar senha
          </button>
        </form>
        {(saved || changePassword.error) && (
          <p className="mt-2 text-sm text-muted">{changePassword.error?.message ?? saved}</p>
        )}
      </section>

      <section className="mt-10">
        <h2 className="font-medium">Tokens de API</h2>
        <p className="mt-1 text-sm text-muted">
          Use para a CLI <code className="text-fg">pmbr</code>, scripts ou o Claude. Envie como{" "}
          <code className="text-fg">Authorization: Bearer &lt;token&gt;</code>.
        </p>
        <form
          className="mt-3 flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate();
          }}
        >
          <input className="input" placeholder="Nome do token (ex.: CLI do notebook)" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn btn-primary shrink-0" disabled={!name}>
            Gerar token
          </button>
        </form>
        {created && (
          <div className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            <p className="mb-1 text-amber-300">Copie agora — ele não será mostrado de novo:</p>
            <code className="block break-all font-mono text-xs">{created}</code>
          </div>
        )}
        <ul className="mt-4 divide-y divide-line rounded-lg border border-line">
          {tokens?.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
              <span className="min-w-0 flex-1 truncate">{t.name}</span>
              <code className="font-mono text-xs text-muted">{t.prefix}…</code>
              <span className="text-xs text-muted">
                {t.lastUsedAt ? `usado ${new Date(t.lastUsedAt).toLocaleDateString("pt-BR")}` : "nunca usado"}
              </span>
              <button className="text-xs text-red-400 hover:text-red-300" onClick={() => revoke.mutate(t.id)}>
                Revogar
              </button>
            </li>
          ))}
          {tokens?.length === 0 && <li className="px-4 py-3 text-sm text-muted">Nenhum token.</li>}
        </ul>
      </section>
    </div>
  );
}
