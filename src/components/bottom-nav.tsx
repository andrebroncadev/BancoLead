"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { signOut } from "@/app/actions";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * Navegação inferior "ilha" flutuante, igual à do BancoImob: Leads,
 * Pedidos finalizados, Treino e Perfil, com pílula indicadora que desliza
 * (spring, interrompível) até o item ativo ao trocar de página. Tema, link
 * do BancoImob e Sair vivem no menu de perfil. O tema usa a mesma chave do
 * BancoImob ('bronca-unified-theme'), então acompanha entre os dois.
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

const NAV_PILL_KEY = "bancolead-nav-pill";
/* useLayoutEffect no cliente (mede antes de pintar), useEffect no SSR. */
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function BottomNav({ view, userEmail, userPhoto }: { view: "leads" | "finalizados" | "minha-ia"; userEmail: string; userPhoto?: string | null }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  /* Pílula da ilha: mede o item ativo (FLIP por transform/width) e desliza
   * com spring. A transição CSS é interrompível — tocar em outro item no
   * meio do caminho só muda o destino. Entre páginas (remount/recarregar),
   * o índice anterior guardado na sessão é o ponto de partida. */
  const navRef = useRef<HTMLElement | null>(null);
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  /* Posição visual da pílula no instante da troca (pode estar no meio de
   * um deslize): é daí que o próximo glide parte — interrompível de
   * verdade, sem salto de volta ao item anterior. */
  const pillFromRef = useRef<{ x: number; w: number } | null>(null);
  const pillAnimRef = useRef<Animation | null>(null);
  const [pill, setPill] = useState<{ x: number; w: number; animate: boolean } | null>(null);
  const [pendingIndex, setPendingIndex] = useState<number | null>(null);
  const viewIndex = view === "finalizados" ? 1 : view === "minha-ia" ? 2 : 0;
  const pillIndex = menuOpen ? 3 : pendingIndex ?? viewIndex;
  const measurePill = (index: number) => {
    const nav = navRef.current, item = itemRefs.current[index];
    if (!nav || !item) return null;
    return { x: item.offsetLeft, w: item.offsetWidth };
  };
  useIsoLayoutEffect(() => {
    const target = measurePill(pillIndex);
    if (!target) return;
    if (pillRef.current) {
      const cs = getComputedStyle(pillRef.current);
      const m = /matrix\(([^)]+)\)/.exec(cs.transform);
      const x = m ? Number(m[1].split(",")[4]) : NaN;
      if (Number.isFinite(x)) pillFromRef.current = { x, w: parseFloat(cs.width) || target.w };
    }
    setPill((prev) => {
      if (!prev) {
        // Primeira pintura: parte do item anterior (se houve troca de página).
        let from: number | null = null;
        try { const raw = sessionStorage.getItem(NAV_PILL_KEY); from = raw === null ? null : Number(raw); } catch { /* sem storage */ }
        const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const start = !reduced && from !== null && from !== pillIndex ? measurePill(from) : null;
        if (start) {
          requestAnimationFrame(() => requestAnimationFrame(() => {
            const t = measurePill(pillIndex);
            if (t) { pillFromRef.current = start; setPill({ ...t, animate: true }); }
          }));
          return { ...start, animate: false };
        }
        return { ...target, animate: false };
      }
      return { ...target, animate: true };
    });
    try { sessionStorage.setItem(NAV_PILL_KEY, String(pillIndex)); } catch { /* segue sem guardar */ }
  }, [pillIndex]);
  useEffect(() => { setPendingIndex(null); }, [view]);
  useEffect(() => {
    const onResize = () => { const t = measurePill(pillIndex); if (t) setPill({ ...t, animate: false }); };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [pillIndex]);

  /* Glide da pílula (WAAPI): desliza até o item, esticando no caminho
   * (largura maior no meio, leve squash vertical) e assentando com
   * spring. Tocar em outro item no meio cancela e parte da posição
   * visual atual (pillFromRef). Reduced-motion: pula direto.
   * Layout effect: a animação começa antes da pintura, sem flash da
   * pílula já no destino. */
  useIsoLayoutEffect(() => {
    if (!pill?.animate || !pillRef.current) return;
    const from = pillFromRef.current;
    pillFromRef.current = null;
    if (!from || (Math.abs(from.x - pill.x) < 1 && Math.abs(from.w - pill.w) < 1)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const dist = Math.abs(pill.x - from.x);
    const midW = (from.w + pill.w) / 2 + Math.min(28, dist * 0.18);
    const centerFrom = from.x + from.w / 2, centerTo = pill.x + pill.w / 2;
    const midX = centerFrom + (centerTo - centerFrom) * 0.58 - midW / 2;
    pillAnimRef.current?.cancel();
    pillAnimRef.current = pillRef.current.animate([
      { transform: `translateX(${from.x}px) scaleY(1)`, width: `${from.w}px`, easing: "cubic-bezier(.3,1.18,.4,1)" },
      { transform: `translateX(${midX}px) scaleY(.93)`, width: `${midW}px`, offset: 0.52, easing: "cubic-bezier(.22,1,.36,1)" },
      { transform: `translateX(${pill.x}px) scaleY(1)`, width: `${pill.w}px` },
    ], { duration: Math.min(640, Math.max(400, 380 + dist * 0.5)), fill: "none" });
  }, [pill]);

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
      <nav className="bottom-nav" aria-label="Navegação principal" ref={navRef}>
        {pill && <span ref={pillRef} className="nav-pill" aria-hidden="true" style={{ width: pill.w, transform: `translateX(${pill.x}px)` }} />}
        {items.map((item, index) => (
          <Link key={item.id} href={item.href} className={view === item.id ? "nav active" : "nav"}
            ref={(el) => { itemRefs.current[index] = el; }}
            aria-label={item.id === "finalizados" ? "Pedidos finalizados" : item.label}
            aria-current={view === item.id ? "page" : undefined}
            onClick={() => { setMenuOpen(false); setPendingIndex(index); }}>
            <span aria-hidden="true">{item.icon}</span>{item.label}
          </Link>
        ))}
        <button type="button" className={menuOpen ? "nav nav-profile active" : "nav nav-profile"}
          ref={(el) => { itemRefs.current[3] = el; }}
          aria-haspopup="true" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
          <span className={userPhoto?"user-mini has-photo":"user-mini"} aria-hidden="true">{userPhoto?<img src={userPhoto} alt=""/>:initial}</span>Perfil
        </button>
      </nav>
    </>
  );
}
