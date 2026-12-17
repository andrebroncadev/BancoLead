"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { signOut } from "@/app/actions";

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

export function BottomNav({ view, userEmail }: { view: "leads" | "finalizados" | "minha-ia"; userEmail: string }) {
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
    { id: "minha-ia", label: "Minha IA", icon: "✦", href: "/?view=minha-ia" },
  ] as const;

  return (
    <>
      {menuOpen && (
        <div className="profile-menu" role="menu">
          <div className="profile-menu-email">{userEmail}</div>
          <a href="https://bancoimob-bronca.vercel.app/" target="_blank" rel="noreferrer">≈ BancoImob ↗</a>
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
          <span className="user-mini" aria-hidden="true">{initial}</span>Perfil
        </button>
      </nav>
    </>
  );
}
