"use client";
import { useEffect, useState } from "react";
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

/* First-use pontual (uma vez por aparelho): MESMA mecânica do
 * BancoImob (showFirstUseExperience em src/main.js), portada sem
 * reinterpretar em 29/12/2026 a pedido do Andre: máscara SVG com
 * recorte arredondado, outline no alvo, compensação do zoom da
 * interface, scrollIntoView instantâneo no centro, painel abaixo
 * se couber senão acima, espera o alvo montar e recalcula em
 * resize/scroll/visualViewport. Só alvos e textos são do BL. */
const TOUR_KEY = "bl-firstuse-20261228-v3";
const STEPS: { selectors: string[]; kicker: string; title: string; text: string }[] = [
  { selectors: ['[data-tour="sino"]'], kicker: "NOTIFICAÇÕES", title: "Sino novo", text: "Toque no sino: sem falar, cadastro faltando, lead novo, bot respondeu ou desativou — tudo tocável." },
  { selectors: ['[data-tour="ordenar"]'], kicker: "ORDENAR", title: "Ordenar e filtrar", text: "Em Ordenar: Com recomendação, A-Z e Atividade, junto dos que já tinha." },
  { selectors: ['[data-tour="pastas"]'], kicker: "PASTAS", title: "Pastas só ícone", text: "O botão de pastas virou só o desenho: aceso é ligado, apagado é desligado." },
  { selectors: [], kicker: "LLM", title: "LLM melhorou?", text: "Em Perfil › ADM › LLM agora mostra se melhorou ou piorou na semana, com os números." },
];

export function FirstUseTips() {
  useEffect(() => {
    let force = false;
    try {
      force = new URLSearchParams(window.location.search).get("tutorial") === "1";
      if (!force && localStorage.getItem(TOUR_KEY) === "done") return;
    } catch { return; }
    if (document.querySelector(".fux-backdrop")) return;
    const steps = STEPS;
    const isVisible = (el: Element | null): el is HTMLElement => {
      if (!el || !el.isConnected || el.closest("[hidden]")) return false;
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      return cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0 && r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
    };
    const findTargets = (step: (typeof steps)[number]) => {
      for (const selector of step.selectors) {
        const candidates = [...document.querySelectorAll(selector)].filter(isVisible);
        if (candidates.length) return [candidates[0]];
      }
      return [] as HTMLElement[];
    };
    let index = 0;
    let targets: HTMLElement[] = [];
    let highlighted: { el: HTMLElement; styles: [string, string, string][] }[] = [];
    const clearHighlights = () => {
      for (const item of highlighted) for (const [prop, value, priority] of item.styles) {
        if (value) item.el.style.setProperty(prop, value, priority); else item.el.style.removeProperty(prop);
      }
      highlighted = [];
    };
    const overlay = document.createElement("div");
    overlay.className = "fux-backdrop";
    overlay.style.cssText = "position:fixed!important;inset:0!important;z-index:10000!important;background:transparent!important;pointer-events:none!important;";
    const spotlight = document.createElement("div");
    spotlight.className = "fux-spotlight";
    spotlight.style.cssText = "position:fixed!important;inset:0!important;z-index:0!important;pointer-events:none!important;background:rgba(0,0,0,.72)!important;-webkit-backdrop-filter:blur(4px)!important;backdrop-filter:blur(4px)!important;-webkit-mask-repeat:no-repeat!important;mask-repeat:no-repeat!important;-webkit-mask-size:100% 100%!important;mask-size:100% 100%!important;";
    const focusLayer = document.createElement("div");
    focusLayer.style.cssText = "position:fixed!important;inset:0!important;z-index:10002!important;pointer-events:none!important;";
    const panel = document.createElement("section");
    panel.className = "fux-guide";
    panel.style.cssText = "position:fixed!important;z-index:10003!important;pointer-events:auto!important;width:min(340px,calc(100vw - 32px))!important;padding:17px 18px 15px!important;background:#151515!important;color:#f3ead8!important;border:1px solid #75664c!important;border-radius:14px!important;box-shadow:0 14px 48px rgba(0,0,0,.48)!important;";
    panel.setAttribute("role", "dialog"); panel.setAttribute("aria-modal", "true"); panel.setAttribute("aria-labelledby", "fux-title");
    let placeCurrent = () => {};
    const onViewportChange = () => requestAnimationFrame(() => placeCurrent());
    const finish = () => {
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener("resize", onViewportChange);
        window.visualViewport.removeEventListener("scroll", onViewportChange);
      }
      try { localStorage.setItem(TOUR_KEY, "done"); } catch { /* ok */ }
      clearHighlights();
      overlay.remove();
    };
    const place = () => {
      clearHighlights();
      if (!targets.length) { spotlight.style.display = "none"; focusLayer.replaceChildren(); panel.style.left = "16px"; panel.style.top = "50%"; panel.style.transform = "translateY(-50%)"; return; }
      spotlight.style.display = "";
      panel.style.transform = "";
      focusLayer.replaceChildren();
      const zoomW = parseFloat(document.body.style.zoom) || 1, w = Math.max(1, window.innerWidth / zoomW), h = Math.max(1, window.innerHeight / zoomW);
      const zoom = parseFloat(document.body.style.zoom) || 1;
      const rects = targets.map((el) => { const b = el.getBoundingClientRect(); return { el, r: { left: b.left / zoom, top: b.top / zoom, right: b.right / zoom, bottom: b.bottom / zoom, width: b.width / zoom, height: b.height / zoom }, cs: getComputedStyle(el) }; }).filter((x) => x.r.width > 0 && x.r.height > 0);
      if (!rects.length) { spotlight.style.display = "none"; return; }
      const holes = rects.map(({ el, r, cs }) => {
        const pad = 5, x = Math.max(0, r.left - pad), y = Math.max(0, r.top - pad);
        const width = Math.min(w - x, r.width + pad * 2), height = Math.min(h - y, r.height + pad * 2);
        const cornerValue = (value: string, axis: string) => {
          const n = parseFloat(value) || 0;
          return Math.max(0, Math.min((value || "").includes("%") ? n * (axis === "x" ? r.width : r.height) / 100 : n, width / 2, height / 2) + pad);
        };
        const sourceCorners = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius];
        const radii = sourceCorners.map((value) => {
          const parts = String(value || "0px").trim().split(/\s+/);
          return [cornerValue(parts[0], "x"), cornerValue(parts[1] || parts[0], "y")];
        });
        const [tl, tr, br, bl] = radii;
        const original = ["outline", "outline-offset"].map((prop) => [prop, el.style.getPropertyValue(prop), el.style.getPropertyPriority(prop)] as [string, string, string]);
        highlighted.push({ el, styles: original });
        el.style.setProperty("outline", "2px solid #d8c49d", "important");
        el.style.setProperty("outline-offset", "3px", "important");
        const right = x + width, bottom = y + height;
        const path = "M " + (x + tl[0]) + " " + y +
          " H " + (right - tr[0]) + " Q " + right + " " + y + " " + right + " " + (y + tr[1]) +
          " V " + (bottom - br[1]) + " Q " + right + " " + bottom + " " + (right - br[0]) + " " + bottom +
          " H " + (x + bl[0]) + " Q " + x + " " + bottom + " " + x + " " + (bottom - bl[1]) +
          " V " + (y + tl[1]) + " Q " + x + " " + y + " " + (x + tl[0]) + " " + y + " Z";
        return '<path d="' + path + '" fill="black"/>';
      }).join("");
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '"><defs><mask id="cut"><rect width="100%" height="100%" fill="white"/>' + holes + '</mask></defs><rect width="100%" height="100%" fill="white" mask="url(#cut)"/></svg>';
      const mask = 'url("data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) + '")';
      spotlight.style.webkitMaskImage = mask; spotlight.style.maskImage = mask;
      const r = rects[0].r;
      const width = Math.min(340, w - 32), left = Math.max(16, Math.min(w - width - 16, r.left + r.width / 2 - width / 2));
      const panelHeight = panel.getBoundingClientRect().height || 190, gap = 14;
      const below = r.bottom + gap, above = r.top - panelHeight - gap;
      const top = below + panelHeight <= h - 12 ? below : above >= 12 ? above : Math.max(12, Math.min(h - panelHeight - 12, below));
      panel.style.left = left + "px"; panel.style.top = top + "px";
    };
    placeCurrent = place;
    let waitAttempts = 0;
    const render = () => {
      if (index >= steps.length) { finish(); return; }
      const step = steps[index];
      targets = step.selectors.length ? findTargets(step) : [];
      if (step.selectors.length && !targets.length && waitAttempts < 40) { waitAttempts++; setTimeout(render, 100); return; }
      waitAttempts = 0;
      if (step.selectors.length && !targets.length) { index++; render(); return; }
      if (targets.length === 1 && getComputedStyle(targets[0]).position !== "fixed") targets[0].scrollIntoView({ behavior: "auto", block: "center", inline: "nearest" });
      panel.innerHTML = '<small class="fux-kicker">' + step.kicker + '</small><span class="fux-count">' + (index + 1) + " de " + steps.length + '</span><h2 id="fux-title">' + step.title + "</h2><p>" + step.text + '</p><div class="fux-actions"><button type="button" class="fux-skip" data-fux-skip>Pular</button><button type="button" class="fux-next" data-fux-next>' + (index === steps.length - 1 ? "Concluir" : "Próximo →") + "</button></div>";
      overlay.replaceChildren(spotlight, focusLayer, panel);
      let attempts = 0;
      const placeWhenReady = () => {
        if (step.selectors.length && !targets.length && attempts++ < 8) { targets = findTargets(step); requestAnimationFrame(placeWhenReady); return; }
        place();
      };
      requestAnimationFrame(placeWhenReady);
      panel.querySelector("[data-fux-skip]")!.addEventListener("click", finish);
      panel.querySelector("[data-fux-next]")!.addEventListener("click", () => { index++; waitAttempts = 0; render(); });
    };
    window.addEventListener("resize", onViewportChange, { passive: true });
    window.addEventListener("scroll", onViewportChange, { passive: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", onViewportChange, { passive: true });
      window.visualViewport.addEventListener("scroll", onViewportChange, { passive: true });
    }
    const t = window.setTimeout(() => { document.body.append(overlay); render(); }, 700);
    return () => { window.clearTimeout(t); finish(); };
  }, []);
  return null;
}
