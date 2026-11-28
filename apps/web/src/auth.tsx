import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, ApiError, getToken, setToken, type User } from "./api";
import { setLocale } from "./i18n";

// idioma salvo na conta vence a escolha local; sem preferência na conta, mantém a local/navegador
const applyUserLocale = (u: User) => u.locale && setLocale(u.locale);

type AuthCtx = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** null = seguir o navegador */
  setUserLocale: (locale: string | null) => Promise<void>;
};

const Ctx = createContext<AuthCtx>(null!);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!getToken());
  const qc = useQueryClient();

  useEffect(() => {
    if (!getToken()) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    // Só um 401 invalida a sessão. Falha de rede/5xx (API reiniciando, deploy) não pode deslogar:
    // mantém "Carregando…" e tenta de novo.
    const load = (attempt: number) =>
      api<{ user: User }>("/api/auth/me")
        .then((r) => {
          if (cancelled) return;
          applyUserLocale(r.user);
          setUser(r.user);
          setLoading(false);
        })
        .catch((e) => {
          if (cancelled) return;
          if (e instanceof ApiError && e.status === 401) {
            setToken(null);
            setLoading(false);
          } else {
            timer = setTimeout(() => load(attempt + 1), Math.min(10_000, 1000 * 2 ** attempt));
          }
        });
    void load(0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const r = await api<{ user: User; token: string }>("/api/auth/login", { method: "POST", body: { email, password } });
    setToken(r.token);
    applyUserLocale(r.user);
    setUser(r.user);
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    const r = await api<{ user: User; token: string }>("/api/auth/register", {
      method: "POST",
      body: { name, email, password },
    });
    setToken(r.token);
    setUser(r.user);
  }, []);

  const logout = useCallback(async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    setToken(null);
    setUser(null);
    qc.clear();
  }, [qc]);

  const setUserLocale = useCallback(async (locale: string | null) => {
    const r = await api<{ user: User }>("/api/auth/me", { method: "PATCH", body: { locale } });
    setUser(r.user);
    setLocale(locale);
  }, []);

  return <Ctx.Provider value={{ user, loading, login, register, logout, setUserLocale }}>{children}</Ctx.Provider>;
}
