"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
      if (authError) throw authError;
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível entrar.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="login-shell">
      <form onSubmit={handleSubmit} className="login-card">
        <div className="logo login-logo"><span className="logo-mark" aria-hidden="true">≈</span><span><b>BancoLead</b><small>LOCAÇÃO DE TEMPORADA</small></span></div>
        <h1 className="login-title">Acesse o BancoLead</h1>
        <p className="login-sub">Entre com seu acesso da equipe.</p>
        <label className="login-label">E-mail</label>
        <input className="login-input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="login-label">Senha</label>
        <input className="login-input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        {error && <p className="login-error">{error}</p>}
        <button disabled={loading} className="btn primary login-btn">
          {loading ? "Entrando..." : "Entrar"}
        </button>
      </form>
    </main>
  );
}
