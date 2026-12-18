"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { signOut } from "@/app/actions";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * Navegação inferior igual à do BancoImob (estilo Instagram): Leads,
 * Pedidos finalizados, Minha IA e Perfil. Tema, link do BancoImob e Sair
 * vivem no menu de perfil. O tema usa a mesma chave do BancoImob
 * ('bronca-unified-theme'), então acompanha entre os dois no navegador.
 */
const THEME_KEY = "bronca-unified-theme";

function applyTheme(theme: "light" | "dark") {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", theme === "dark" ? "#222326" : "#f7f5ef");
}

/** Atalho pro BancoImob já logado: pede um passe de uso único ao backend
 * do BI (mesmo Supabase Auth) e abre o BI com ele. Se falhar, abre o
 * endereço normal e o login é pedido lá. */
export function BancoImobSsoLink({ className, children }: { className?: string; children: React.ReactNode }) {
  async function go(e: React.MouseEvent) {
    e.preventDefault();
    const win = window.open("", "_blank");
    try {
      const supabase = createSupabaseBrowserClient();
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("sem sessão");
      const r = await fetch("https://bancoimob-bronca.vercel.app/api/contract-handoff?action=sso", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
        body: JSON.stringify({ target: "bancoimob" }),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.url) throw new Error("passe recusado");
      if (win) win.location.href = data.url; else window.location.href = data.url;
    } catch {
      if (win) win.location.href = "https://bancoimob-bronca.vercel.app/";
      else window.location.href = "https://bancoimob-bronca.vercel.app/";
    }
  }
  return <a href="https://bancoimob-bronca.vercel.app/" target="_blank" rel="noreferrer" className={className} onClick={go}>{children}</a>;
}

export function BottomNav({ view, userEmail, userPhoto }: { view: "leads" | "finalizados" | "minha-ia"; userEmail: string; userPhoto?: string | null }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(THEME_KEY); } catch { /* sem storage: claro */ }
    const initial = saved === "dark" ? "dark" : "light";
    setTheme(initial);
    applyTheme(initial);
  }, []);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    applyTheme(next);
    try { localStorage.setItem(THEME_KEY, next); } catch { /* segue sem persistir */ }
  }

  const initial = (userEmail || "U").trim().slice(0, 1).toUpperCase();
  const items = [
    { id: "leads", label: "Leads", icon: "◉", href: "/" },
    { id: "finalizados", label: "Finalizados", icon: "✓", href: "/?view=finalizados" },
    { id: "minha-ia", label: "Treino", icon: "✦", href: "/?view=minha-ia" },
  ] as const;

  return (
    <>
      {menuOpen && <button type="button" className="menu-scrim profile-scrim" aria-label="Fechar menu de perfil" onClick={() => setMenuOpen(false)} />}
      {menuOpen && (
        <div className="profile-menu" role="menu">
          <div className="profile-menu-head">{userPhoto?<img className="profile-menu-photo" src={userPhoto} alt=""/>:null}<div className="profile-menu-email">{userEmail}</div></div>
          <BancoImobSsoLink>≈ BancoImob ↗</BancoImobSsoLink>
          <button type="button" onClick={toggleTheme}>{theme === "dark" ? "☀ Modo claro" : "☾ Modo escuro"}</button>
          <form action={signOut}><button type="submit" className="danger-text">Sair ↗</button></form>
        </div>
      )}
      <nav className="bottom-nav" aria-label="Navegação principal">
        {items.map((item) => (
          <Link key={item.id} href={item.href} className={view === item.id ? "nav active" : "nav"}
            aria-label={item.id === "finalizados" ? "Pedidos finalizados" : item.label}
            onClick={() => setMenuOpen(false)}>
            <span aria-hidden="true">{item.icon}</span>{item.label}
          </Link>
        ))}
        <button type="button" className={menuOpen ? "nav nav-profile active" : "nav nav-profile"}
          aria-haspopup="true" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
          <span className={userPhoto?"user-mini has-photo":"user-mini"} aria-hidden="true">{userPhoto?<img src={userPhoto} alt=""/>:initial}</span>Perfil
        </button>
      </nav>
    </>
  );
}
