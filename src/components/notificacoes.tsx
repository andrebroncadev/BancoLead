"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";

/* Sino do BL com função própria (Andre 28/12/2026): lista tocável do
 * que pede ação — sem falar, cadastro faltando, lead novo do
 * TemporadaLivre, bot respondeu, bot desativou, promessas. Tocar
 * leva à ação. Sem push novo: só o que já existe. */
export type Notificacao = { id: string; kind: string; label: string; detail?: string; href: string };

type BotOffEvent = { leadId: string; name: string; em: string };

function botOffItems(): Notificacao[] {
  try {
    const raw = JSON.parse(localStorage.getItem("bl-bot-off-events") || "[]") as BotOffEvent[];
    const limite = Date.now() - 7 * 86400000;
    return raw
      .filter((e) => e && e.leadId && new Date(e.em).getTime() >= limite)
      .slice(0, 8)
      .map((e) => ({
        id: "botoff-" + e.leadId + e.em, kind: "Bot desativou",
        label: e.name, detail: "bot desligado neste aparelho", href: "/?lead=" + e.leadId,
      }));
  } catch { return []; }
}

export function Bell({ items, hrefOnly = false }: { items?: Notificacao[]; hrefOnly?: boolean }) {
  const [open, setOpen] = useState(false);
  const [locais, setLocais] = useState<Notificacao[]>([]);
  useEffect(() => { setLocais(botOffItems()); }, []);
  const all = [...(items || []), ...locais];
  const count = all.length;
  const icon = <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8" /><path d="M13.7 20a2 2 0 0 1-3.4 0" /></svg>;
  if (hrefOnly) {
    return <Link className="bell-btn" data-tour="sino" href="/?view=dashboard" aria-label="Notificações">{icon}</Link>;
  }
  return <>
    <button type="button" className="bell-btn" data-tour="sino" aria-expanded={open}
      aria-label={count ? `Notificações: ${count}` : "Notificações"}
      onClick={() => { setLocais(botOffItems()); setOpen((v) => !v); }}>
      {icon}
      {!!count && <span className="bell-count">{count > 99 ? "99+" : count}</span>}
    </button>
    {open && <div className="info-backdrop notif-backdrop" role="presentation" onClick={() => setOpen(false)}>
      <section className="info-modal notif-modal" role="dialog" aria-modal="true" aria-label="Notificações" onClick={(e) => e.stopPropagation()}>
        <div className="info-head"><div><h2>Notificações</h2></div>
          <button type="button" className="info-close" aria-label="Fechar" onClick={() => setOpen(false)}>×</button></div>
        {all.length ? <div className="notif-list">
          {all.map((n) => <Link key={n.id} className="notif-row" href={n.href} onClick={() => setOpen(false)}>
            <span className="notif-main"><strong>{n.label}</strong>{n.detail ? <small>{n.detail}</small> : null}</span>
            <span className="notif-kind">{n.kind}</span>
          </Link>)}
        </div> : <p className="info-text">Nada pedindo ação agora.</p>}
        <Link className="btn secondary notif-dash" href="/?view=dashboard" onClick={() => setOpen(false)}>Abrir Dashboard</Link>
      </section>
    </div>}
  </>;
}

/* First-use pontual (uma vez por aparelho): mostra onde ficou o que
 * mudou — sino novo, ordenar/filtros, pastas só ícone e a LLM. */
const TOUR_KEY = "bl-firstuse-20261228-v2";
const STEPS: { target: string; title: string; text: string }[] = [
  { target: '[data-tour="sino"]', title: "Sino novo", text: "Toque no sino: sem falar, cadastro faltando, lead novo, bot respondeu ou desativou — tudo tocável." },
  { target: '[data-tour="ordenar"]', title: "Ordenar e filtrar", text: "Em Ordenar: Com recomendação, A-Z e Atividade, junto dos que já tinha." },
  { target: '[data-tour="pastas"]', title: "Pastas só ícone", text: "O botão de pastas virou só o desenho: aceso é ligado, apagado é desligado." },
  { target: "", title: "LLM melhorou?", text: "Em Perfil › ADM › LLM agora mostra se melhorou ou piorou na semana, com os números." },
];

type Box = { top: number; left: number; width: number; height: number };

export function FirstUseTips() {
  const [step, setStep] = useState(-1);
  const [rect, setRect] = useState<Box | null>(null);
  const [cardTop, setCardTop] = useState<number | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const targetRef = useRef<Element | null>(null);

  useEffect(() => {
    try {
      const forcado = new URLSearchParams(window.location.search).get("tutorial") === "1";
      if (!forcado && localStorage.getItem(TOUR_KEY)) return;
    } catch { return; }
    const t = window.setTimeout(() => setStep(0), 700);
    return () => window.clearTimeout(t);
  }, []);

  /* Mede o alvo e posiciona o card do lado oposto, sem cobrir o
   * destaque: alvo embaixo -> texto em cima; alvo em cima -> texto
   * embaixo. Recalcula em scroll/resize/rotação/fontes. */
  const medir = useCallback(() => {
    const el = targetRef.current;
    const vh = window.visualViewport?.height || window.innerHeight;
    const vw = window.visualViewport?.width || window.innerWidth;
    const cardH = cardRef.current?.offsetHeight || 190;
    if (!el) {
      setRect(null);
      setCardTop(Math.max(14, vh - cardH - 96));
      return;
    }
    const r = el.getBoundingClientRect();
    const pad = 6;
    const box: Box = {
      top: Math.max(4, r.top - pad),
      left: Math.max(4, r.left - pad),
      width: Math.min(vw - 8, r.width + pad * 2),
      height: r.height + pad * 2,
    };
    setRect(box);
    const abaixo = box.top + box.height + 14;
    const acima = box.top - cardH - 14;
    const cabeAbaixo = abaixo + cardH <= vh - 14;
    const cabeAcima = acima >= 14;
    /* Prefere o lado com mais espaço livre. */
    const espacoAbaixo = vh - (box.top + box.height);
    const espacoAcima = box.top;
    let top: number;
    if (cabeAbaixo && (!cabeAcima || espacoAbaixo >= espacoAcima)) top = abaixo;
    else if (cabeAcima) top = acima;
    else top = espacoAbaixo >= espacoAcima ? Math.min(abaixo, vh - cardH - 14) : 14;
    setCardTop(Math.max(14, Math.min(top, vh - cardH - 14)));
  }, []);

  useEffect(() => {
    if (step < 0 || step >= STEPS.length) return;
    const sel = STEPS[step].target;
    setRect(null);
    setCardTop(null);
    targetRef.current = null;
    if (!sel) {
      const t = window.setTimeout(medir, 60);
      return () => window.clearTimeout(t);
    }
    let cancelado = false;
    let tentativas = 0;
    const procurar = () => {
      if (cancelado) return;
      const el = document.querySelector(sel);
      const r = el?.getBoundingClientRect();
      const visivel = !!el && !!r && r.width > 0 && r.height > 0 &&
        getComputedStyle(el).visibility !== "hidden" && getComputedStyle(el).display !== "none";
      if (!visivel) {
        /* Espera o alvo montar; se não aparecer, pula o passo. */
        if (++tentativas > 40) { setStep((s) => s + 1); return; }
        window.setTimeout(procurar, 50);
        return;
      }
      targetRef.current = el;
      const vh = window.visualViewport?.height || window.innerHeight;
      const fora = r!.top < 72 || r!.bottom > vh - 88;
      if (fora) el!.scrollIntoView({ behavior: "smooth", block: "center" });
      /* Mede depois da rolagem assentar e de novo com as fontes. */
      window.setTimeout(() => { if (!cancelado) requestAnimationFrame(medir); }, fora ? 420 : 60);
      document.fonts?.ready.then(() => { if (!cancelado) medir(); }).catch(() => {});
    };
    procurar();
    const onResize = () => medir();
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    window.visualViewport?.addEventListener("resize", onResize);
    document.addEventListener("scroll", onResize, true);
    return () => {
      cancelado = true;
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      window.visualViewport?.removeEventListener("resize", onResize);
      document.removeEventListener("scroll", onResize, true);
    };
  }, [step, medir]);

  if (step < 0 || step >= STEPS.length) return null;
  const done = () => {
    try { localStorage.setItem(TOUR_KEY, "1"); } catch { /* ok */ }
    setStep(-1);
  };
  const cur = STEPS[step];
  return <div className="firstuse" role="dialog" aria-modal="true" aria-label={cur.title}>
    {rect
      ? <span className="firstuse-spot" aria-hidden="true" style={{ top: rect.top, left: rect.left, width: rect.width, height: rect.height }} />
      : <span className="firstuse-dim" aria-hidden="true" />}
    <div className="firstuse-card" ref={cardRef}
      style={cardTop === null ? { visibility: "hidden" } : { top: cardTop }}>
      <strong>{cur.title}</strong>
      <p>{cur.text}</p>
      <div className="firstuse-actions">
        <button type="button" className="btn ghost" onClick={done}>Pular</button>
        <button type="button" className="btn primary" onClick={() => (step + 1 >= STEPS.length ? done() : setStep(step + 1))}>
          {step + 1 >= STEPS.length ? "Entendi" : "Próximo"}
        </button>
      </div>
    </div>
  </div>;
}
