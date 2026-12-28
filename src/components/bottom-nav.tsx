"use client";

import { NavIcon } from "@/components/nav-icon";
import { isAdminEmail } from "@/lib/equipe";
import { useSwipeDismiss } from "@/lib/swipe-dismiss";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { ProfileAvatar } from "@/components/profile-avatar";
import { APPEARANCE_EVENT, setAppearance } from "@/lib/appearance";
import { signOut } from "@/app/actions";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { OFFLINE_ACCOUNT_KEY, clearOfflinePageCache, clearOfflineSnapshot, listOfflineOps } from "@/lib/offline";
import { PushToggle } from "@/components/push-toggle";

/**
 * Navegação inferior "ilha" flutuante, igual à do BancoImob: Leads,
 * Pedidos finalizados, Treino e Perfil, com pílula indicadora que desliza
 * (spring, interrompível) até o item ativo ao trocar de página. Tema e link
 * do BancoImob vivem no menu de perfil; Logout fica no Info. O tema usa a mesma chave do
 * BancoImob ('bronca-unified-theme'), então acompanha entre os dois.
 */
const UI_SCALE_KEY = "bronca-ui-scale-v2";
const UI_SCALE_OPTIONS = [
  { value: "0.9", label: "90%" }, { value: "0.95", label: "95%" },
  { value: "1", label: "100%" }, { value: "1.05", label: "105%" }, { value: "1.1", label: "110%" },
] as const;
function isUiScale(value: string): value is typeof UI_SCALE_OPTIONS[number]["value"] { return UI_SCALE_OPTIONS.some(option => option.value === value); }
function applyUiScale(value: string) {
  const scale = isUiScale(value) ? value : "1";
  document.body.style.zoom = scale === "1" ? "" : scale;
  try { localStorage.setItem(UI_SCALE_KEY, scale); } catch { /* preferência local indisponível */ }
}

/** Atalho pro BancoImob já logado: pede um passe de uso único ao backend
 * do BI (mesmo Supabase Auth) e abre o BI com ele. Se falhar, abre o
 * endereço normal e o login é pedido lá. */
export function BancoImobSsoLink({ className, children }: { className?: string; children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  async function go(e: React.MouseEvent) {
    e.preventDefault();
    if (busy) return; // trava duplo clique: uma janela só
    setBusy(true);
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
    } finally { setBusy(false); }
  }
  return <a href="https://bancoimob-bronca.vercel.app/" target="_blank" rel="noreferrer" className={`${className || ""}${busy ? " sso-busy" : ""}`} aria-busy={busy || undefined} onClick={go}>{busy && <span className="btn-spinner" aria-hidden="true" />}{children}</a>;
}

const NAV_PILL_KEY = "bancolead-nav-pill";
function hapticBall() { try { navigator.vibrate?.(8); } catch { /* sem haptic */ } }
/* useLayoutEffect no cliente (mede antes de pintar), useEffect no SSR. */
const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function BottomNav({ view, userEmail, userPhoto, fallbackPhoto, accountId = "" }: { view: "leads" | "finalizados" | "bot" | "dashboard" | "minha-ia" | "pendencias" | "configuracoes" | "atribuir"; userEmail: string; userPhoto?: string | null; fallbackPhoto?: string | null; accountId?: string }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const profilePanelRef = useRef<HTMLDivElement>(null);
  const infoPanelRef = useRef<HTMLElement>(null);
  const [menuClosing, setMenuClosing] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const logoutCleanedRef = useRef(false);
  /* Logout limpa o snapshot e o cache de páginas desta conta neste
   * aparelho. Pendência offline pede confirmação e fica dormente na
   * fila da conta (sincroniza quando ela entrar de novo aqui). */
  async function handleLogoutSubmit(event: React.FormEvent<HTMLFormElement>) {
    if (logoutCleanedRef.current) return; // já limpou: deixa o signOut seguir
    event.preventDefault();
    if (signingOut) return;
    const form = event.currentTarget;
    const pending = accountId ? await listOfflineOps(accountId).catch(() => []) : [];
    if (pending.length && !window.confirm(
      `Você tem ${pending.length} pendência${pending.length === 1 ? "" : "s"} offline nesta conta. Sair mesmo assim? Elas ficam guardadas neste aparelho e sincronizam quando você entrar de novo.`,
    )) return;
    setSigningOut(true);
    if (accountId) await clearOfflineSnapshot(accountId);
    await clearOfflinePageCache();
    try { localStorage.removeItem(OFFLINE_ACCOUNT_KEY); } catch { /* segue */ }
    if (!navigator.onLine) { window.location.href = "/login"; return; }
    logoutCleanedRef.current = true;
    form.requestSubmit();
  }
  const [infoOpen, setInfoOpen] = useState(false);
  const menuTimerRef = useRef<number | undefined>(undefined);
  const closeProfile = () => {
    if (!menuOpen || menuClosing) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setMenuOpen(false); return; }
    setMenuClosing(true);
    window.clearTimeout(menuTimerRef.current);
    menuTimerRef.current = window.setTimeout(() => { setMenuOpen(false); setMenuClosing(false); }, 170);
  };
  const openProfilePage = () => { window.location.assign("/?view=configuracoes"); };
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [uiScale, setUiScale] = useState("1");
  useEffect(() => {
    let saved = "1"; try { saved = localStorage.getItem(UI_SCALE_KEY) || "1"; } catch { /* padrão */ }
    if (!isUiScale(saved)) saved = "1";
    setUiScale(saved); document.body.style.zoom = saved === "1" ? "" : saved;
    const sync = (event: StorageEvent) => { if (event.key === UI_SCALE_KEY && event.newValue) { const next = isUiScale(event.newValue) ? event.newValue : "1"; setUiScale(next); document.body.style.zoom = next === "1" ? "" : next; } };
    window.addEventListener("storage", sync); return () => window.removeEventListener("storage", sync);
  }, []);
  const chooseUiScale = (value: string) => { const next = isUiScale(value) ? value : "1"; setUiScale(next); applyUiScale(next); };
  /* Ilha pílula -> bolinha: sem toque NELA por ~5s, encolhe para uma
   * bolinha com o ícone da aba atual; tocar na bolinha abre a pílula.
   * Rolagem da página não reseta o timer (senão nunca encolhe) e menu de
   * perfil aberto pausa o encolhimento. Transições CSS = interrompível:
   * tocar no meio do encolhimento reabre de onde está. */
  const [isBall, setIsBall] = useState(false);
  const ballTimerRef = useRef<number | undefined>(undefined);
  const armBallTimer = () => {
    window.clearTimeout(ballTimerRef.current);
    setIsBall(false);
  };
  const wakeIsland = () => { setIsBall(false); armBallTimer(); };
  useEffect(() => {
    if (menuOpen) { window.clearTimeout(ballTimerRef.current); setIsBall(false); return; }
    armBallTimer();
    return () => window.clearTimeout(ballTimerRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [menuOpen, view]);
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
  const navigationOrigin = useRef<{x:number;y:number}|null>(null);
  useLayoutEffect(() => {
    const origin = navigationOrigin.current;
    navigationOrigin.current = null;
    if (!origin || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const main = document.querySelector<HTMLElement>(".layout > .main");
    if (!main) return;
    const r = main.getBoundingClientRect();
    main.animate([
      {transform:`translate(${(origin.x-r.left-r.width/2)*.08}px,${(origin.y-r.top-r.height/2)*.08}px) scale(.96)`,opacity:.65},
      {transform:"none",opacity:1}
    ],{duration:300,easing:"cubic-bezier(.22,1,.36,1)"});
  }, [view]);

  const navIds = isAdminEmail(userEmail)
    ? ["leads", "atribuir", "bot", "pendencias", "dashboard", "minha-ia"]
    : ["leads", "bot", "pendencias", "dashboard", "minha-ia"];
  const viewIndex = view === "configuracoes" ? navIds.length : Math.max(0, navIds.indexOf(view));
  useSwipeDismiss(profilePanelRef, closeProfile, menuOpen);
  useSwipeDismiss(infoPanelRef, () => setInfoOpen(false), infoOpen);
  const pillIndex = menuOpen ? navIds.length : pendingIndex ?? viewIndex;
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
  /* Ao reabrir da bolinha, a largura da ilha anima: remede a pílula no
   * fim da transição para ela assentar exatamente no item ativo. */
  useEffect(() => {
    if (isBall) return;
    const t = window.setTimeout(() => {
      const target = measurePill(pillIndex);
      if (target) setPill({ ...target, animate: false });
    }, 540);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBall]);
  useEffect(() => {
    const onResize = () => {
      if (window.matchMedia("(max-width: 700px), (min-width: 1100px)").matches) {
        window.clearTimeout(ballTimerRef.current);
        setIsBall(false);
      }
      const t = measurePill(pillIndex);
      if (t) setPill({ ...t, animate: false });
    };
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
    /* Só transform: largura vira scaleX (origem à esquerda), sem animar
     * `width` (layout) a cada frame do glide. */
    pillAnimRef.current?.cancel();
    pillAnimRef.current = pillRef.current.animate([
      { transform: `translateX(${from.x}px) scaleX(${from.w / pill.w}) scaleY(1)`, easing: "cubic-bezier(.3,1.18,.4,1)" },
      { transform: `translateX(${midX}px) scaleX(${midW / pill.w}) scaleY(.93)`, offset: 0.52, easing: "cubic-bezier(.22,1,.36,1)" },
      { transform: `translateX(${pill.x}px) scaleX(1) scaleY(1)` },
    ], { duration: Math.min(520, Math.max(340, 320 + dist * 0.45)), fill: "none" });
  }, [pill]);

  useEffect(() => {
    const sync = () => setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
    sync();
    window.addEventListener(APPEARANCE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener(APPEARANCE_EVENT, sync); window.removeEventListener("storage", sync); };
  }, []);
  useEffect(() => {
    const openInfo = () => setInfoOpen(true);
    window.addEventListener("bancolead:account-info", openInfo);
    return () => window.removeEventListener("bancolead:account-info", openInfo);
  }, []);

  /* Troca de tema como buraquinho negro/luz: a escuridão (ou a
   * claridade) nasce do botão lua/sol e toma a tela em círculo.
   * View Transitions quando disponível; sem ela, círculo da cor do
   * tema novo expande e dissolve. Interrompível e com troca simples
   * em prefers-reduced-motion. */
  const themeRevealRef = useRef<{ anim?: Animation; transition?: { skipTransition?: () => void; finished: Promise<unknown> } }>({});
  function toggleTheme(originEl?: HTMLElement | null) {
    const next = theme === "dark" ? "light" : "dark";
    const commit = () => {
      setTheme(next);
      setAppearance({ theme: next });
    };
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const rect = originEl?.getBoundingClientRect();
    if (reduced || !rect) { commit(); return; }
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    try { themeRevealRef.current.transition?.skipTransition?.(); } catch { /* segue */ }
    try { themeRevealRef.current.anim?.cancel(); } catch { /* segue */ }
    const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void>; finished: Promise<unknown>; skipTransition?: () => void } };
    if (doc.startViewTransition) {
      const transition = doc.startViewTransition(commit);
      themeRevealRef.current.transition = transition;
      transition.ready.then(() => {
        themeRevealRef.current.anim = document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 620, easing: "cubic-bezier(.22,1,.36,1)", pseudoElement: "::view-transition-new(root)" } as KeyframeAnimationOptions,
        );
      }).catch(() => { /* troca já aplicada */ });
      return;
    }
    const veil = document.createElement("div");
    veil.className = "theme-veil";
    veil.style.background = next === "dark" ? "#222326" : "#f7f5ef";
    document.body.append(veil);
    const anim = veil.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 520, easing: "cubic-bezier(.22,1,.36,1)", fill: "forwards" },
    );
    themeRevealRef.current.anim = anim;
    anim.onfinish = () => { commit(); const fade = veil.animate({ opacity: [1, 0] }, { duration: 180, easing: "ease-out", fill: "forwards" }); fade.onfinish = () => veil.remove(); };
    anim.oncancel = () => { veil.remove(); commit(); };
  }

  /* Atalhos da central de ferramentas: T = tema, M = menu (Perfil).
   * Nunca enquanto digita em campo de texto/busca. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.key === "t" || e.key === "T") toggleTheme(document.querySelector<HTMLElement>(".nav-profile"));
      else if (e.key === "m" || e.key === "M") openProfilePage();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, menuOpen, menuClosing]);

  const initial = (userEmail || "U").trim().slice(0, 1).toUpperCase();
  const allItems = [
    { id: "leads", label: "Leads", href: "/" },
    { id: "atribuir", label: "Atribuir", href: "/?view=atribuir" },
    { id: "bot", label: "Bot", href: "/?view=bot" },
    { id: "pendencias", label: "Pendências", href: "/?view=pendencias" },
    { id: "dashboard", label: "Dashboard", href: "/?view=dashboard" },
    { id: "minha-ia", label: "Treino", href: "/?view=minha-ia" },
  ] as const;
  const items = allItems.filter(item => navIds.includes(item.id));

  return (
    <>
      {menuOpen && <button type="button" className={`menu-scrim profile-scrim${menuClosing ? " closing" : ""}`} aria-label="Fechar menu de perfil" onClick={closeProfile} />}
      {menuOpen && (
        <div ref={profilePanelRef} className={`profile-menu${menuClosing ? " closing" : ""}`} role="menu">
          <div className="swipe-dismiss-handle" aria-hidden="true"/>
          <button type="button" className="menu-move-handle" aria-label="Arraste para mover o menu" title="Arraste para mover o menu">⠿</button>
          <div className="profile-menu-head">{userPhoto?<img className="profile-menu-photo" src={userPhoto} alt="" loading="lazy" decoding="async"/>:null}<div className="profile-menu-email">{userEmail}</div></div>
          <div className="tools-group" role="presentation">Conta</div>
          <button type="button" onClick={e => toggleTheme(e.currentTarget)}><span className="icon-swap" key={theme} aria-hidden="true">{theme === "dark" ? "☀" : "☾"}</span>{theme === "dark" ? " Modo claro" : " Modo escuro"}</button>
          <div className="ui-scale-setting"><div className="ui-scale-heading"><span>Tamanho da interface</span><strong>{UI_SCALE_OPTIONS.find(option => option.value === uiScale)?.label || "100%"}</strong></div><div className="ui-scale-slider-wrap"><input type="range" min="0" max="4" step="1" value={Math.max(0, UI_SCALE_OPTIONS.findIndex(option => option.value === uiScale))} aria-label="Tamanho da interface" onChange={event => chooseUiScale(UI_SCALE_OPTIONS[Number(event.currentTarget.value)]?.value || "1")} /><div className="ui-scale-ticks" aria-hidden="true">{UI_SCALE_OPTIONS.map((option,index) => <span key={option.value} className={option.value === uiScale ? "active" : ""}>{option.label}</span>)}</div></div></div>
          <PushToggle />
          <button type="button" onClick={() => { closeProfile(); setInfoOpen(true); }}>ⓘ Info</button>

        </div>
      )}
      {infoOpen && (
        <div className="info-backdrop" onClick={() => setInfoOpen(false)}>
          <section ref={infoPanelRef} className="info-modal" role="dialog" aria-modal="true" aria-label="Info" onClick={e => e.stopPropagation()}>
            <div className="swipe-dismiss-handle" aria-hidden="true"/>
            <div className="info-head">
              <div><small className="kicker">SOBRE O BANCOLEAD</small><h2>Info</h2></div>
              <div className="modal-head-actions">
                <button type="button" className="logout-btn theme-btn" onClick={e => toggleTheme(e.currentTarget)}><span className="icon-swap" key={theme} aria-hidden="true">{theme === "dark" ? "☀" : "☾"}</span>{theme === "dark" ? " Modo claro" : " Modo escuro"}</button>
                <form action={signOut} onSubmit={handleLogoutSubmit}><button type="submit" className="logout-btn" disabled={signingOut} aria-busy={signingOut || undefined}>{signingOut ? <><span className="btn-spinner" aria-hidden="true" />Saindo…</> : "Logout ↗"}</button></form>
                <button type="button" className="info-close" aria-label="Fechar" onClick={() => setInfoOpen(false)}>×</button>
              </div>
            </div>
            <p className="info-email">{userEmail}</p>
            <p className="info-text">Aqui ficam os clientes que procuram casa pra temporada. Você cadastra o lead, manda a primeira mensagem no WhatsApp se apresentando e ativa o bot no lead — aí a IA continua a conversa no seu nome, pergunta datas, pessoas e orçamento e mostra as casas que combinam.</p>
            <p className="info-text">Quando o cliente está pronto, ele ganha o selo de qualificado no lead. Aí é com você: fechar, gerar o contrato e finalizar o pedido. O jeito de atender você ajusta na tela Treino.</p>

          </section>
        </div>
      )}
      {pendingIndex !== null && pendingIndex !== viewIndex && <div className="nav-progress" role="progressbar" aria-label="Carregando página"><span /></div>}
      <nav className={`bottom-nav${isBall ? " is-ball" : ""}`} aria-label="Navegação principal" ref={navRef}
        onPointerDown={() => { if (!isBall) armBallTimer(); }}
        onPointerEnter={e => { if (e.pointerType !== "mouse") return; if (isBall) wakeIsland(); else window.clearTimeout(ballTimerRef.current); }}
        onPointerLeave={e => { if (e.pointerType === "mouse" && !isBall) armBallTimer(); }}>
        <div className="workspace-brand"><i aria-hidden="true">≈</i><span><b>BancoLead</b><small>Gestão de leads</small></span></div>
        {pill && <span ref={pillRef} className="nav-pill" aria-hidden="true" style={{ width: pill.w, transform: `translateX(${pill.x}px)` }} />}
        {items.map((item, index) => (
          <Link key={item.id} href={item.href} prefetch={true} className={view === item.id ? "nav active" : "nav"}
            ref={(el) => { itemRefs.current[index] = el; }}
            aria-label={item.label}
            aria-current={view === item.id ? "page" : undefined}
            tabIndex={isBall ? -1 : undefined} aria-hidden={isBall || undefined}
            onClick={e => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && index !== viewIndex) {
                const r=e.currentTarget.getBoundingClientRect();
                navigationOrigin.current={x:r.left+r.width/2,y:r.top+r.height/2};
              }
              if (menuOpen) closeProfile(); setPendingIndex(index);
            }}>
            <span className="nav-icon" aria-hidden="true"><NavIcon id={item.id}/></span><span className="nav-label">{item.label}</span>
          </Link>
        ))}
        <button type="button" className="nav-ball" aria-label="Abrir navegação" aria-hidden={!isBall} tabIndex={isBall ? 0 : -1}
          onClick={() => { wakeIsland(); hapticBall(); }}>
          {menuOpen
            ? <span className={userPhoto ? "user-mini has-photo" : "user-mini"} aria-hidden="true">{userPhoto ? <img src={userPhoto} alt="" decoding="async" /> : initial}</span>
            : <span aria-hidden="true"><NavIcon id={view === "configuracoes" ? "configuracoes" : view}/></span>}
        </button>
        <Link href="/?view=configuracoes" prefetch={false} onClick={event => {
          if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
            event.preventDefault(); window.location.assign("/?view=configuracoes");
          }
        }} className={view === "configuracoes" ? "nav nav-profile active" : "nav nav-profile"}
          ref={(el) => { itemRefs.current[navIds.length] = el; }}
          aria-label="Perfil e configurações" aria-current={view === "configuracoes" ? "page" : undefined}>
          <ProfileAvatar photo={userPhoto} fallbackPhoto={fallbackPhoto} accountId={accountId} email={userEmail} className="user-mini" />
          <span className="nav-label">Perfil</span>
        </Link>
      </nav>
    </>
  );
}
