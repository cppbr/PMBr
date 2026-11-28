import { useState } from "react";
import { Navigate } from "react-router";
import { useAuth } from "../auth";
import { t } from "../i18n";

export function LoginPage() {
  const { user, login, register } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" replace />;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      if (mode === "login") await login(email, password);
      else await register(name, email, password);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full items-center justify-center">
      <form onSubmit={submit} className="flex w-80 flex-col gap-3 rounded-xl border border-line bg-panel p-6">
        <div className="mb-2 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-accent text-sm font-bold text-white">P</span>
          <span className="text-lg font-semibold">PMBr</span>
        </div>
        {mode === "register" && (
          <input className="input" placeholder={t("Name")} value={name} onChange={(e) => setName(e.target.value)} />
        )}
        <input className="input" type="email" placeholder="E-mail" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        <input
          className="input"
          type="password"
          placeholder={t("Password")}
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && <p className="text-sm text-red-400">{error}</p>}
        <button className="btn btn-primary justify-center" disabled={busy}>
          {mode === "login" ? t("Sign in") : t("Create account")}
        </button>
        <button
          type="button"
          className="text-xs text-muted hover:text-fg"
          onClick={() => setMode(mode === "login" ? "register" : "login")}
        >
          {mode === "login" ? t("No account? Create one") : t("Have an account? Sign in")}
        </button>
      </form>
    </div>
  );
}
