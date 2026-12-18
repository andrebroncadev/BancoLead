"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ElasticGesture,
  ElasticSpring,
  PULL_REFRESH_HOLD,
  pullProgress,
  shouldRefresh,
} from "@/lib/elastic";

/** Vibração leve de confirmação (Android). Silenciosa onde não há suporte. */
export function haptic(ms = 10) {
  try { navigator.vibrate?.(ms); } catch { /* sem haptic: segue */ }
}

const SCROLLER_SELECTOR =
  ".lead-modal,.tenant-form,.tenant-menu,.profile-menu,.bronca-legal-panel,[data-elastic-scroll]";
const IGNORE_SELECTOR =
  "input,textarea,select,[data-no-elastic],.bottom-nav,.fab-new,.menu-scrim";

/**
 * Elástico abençoado + puxe-para-atualizar + aviso offline.
 *
 * Um único ouvinte de toque (passivo, nunca preventDefault: a rolagem
 * nativa continua dona do gesto) cobre TODAS as rolagens do app:
 * - página (Leads, Finalizados, Treino): desloca [data-elastic-content];
 * - popup do lead (histórico + recomendações), formulário do cadastro,
 *   menu ⋯, menu de perfil e painel legal do login: desloca o próprio
 *   contêiner rolável onde o dedo pousou.
 *
 * Só transform via rAF. Gesto horizontal claro desiste (slide options
 * arquivar/WhatsApp intacto); rolagem vertical sobre os cartões rola a
 * página normalmente e só vira elástico ao passar do fim. Soltar roda a
 * mola de retorno; pegar no meio dela continua sem salto. Com
 * prefers-reduced-motion não há elástico nem puxe-para-atualizar.
 */
export function ElasticRoot({ refreshable = false }: { refreshable?: boolean }) {
  const router = useRouter();
  const refreshableRef = useRef(refreshable);
  refreshableRef.current = refreshable;
  const routerRef = useRef(router);
  routerRef.current = router;

  const pillRef = useRef<HTMLDivElement | null>(null);
  const pillLabelRef = useRef<HTMLSpanElement | null>(null);
  const pillIconRef = useRef<SVGSVGElement | null>(null);
  const [offline, setOffline] = useState(false);
  const [backOnline, setBackOnline] = useState(false);

  useEffect(() => {
    const onOffline = () => { setOffline(true); setBackOnline(false); };
    const onOnline = () => {
      setOffline(false);
      setBackOnline(true);
      routerRef.current.refresh();
      window.setTimeout(() => setBackOnline(false), 2600);
    };
    setOffline(!navigator.onLine);
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
    };
  }, []);

  useEffect(() => {
    const reduced = () =>
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    type Active = {
      id: number;
      el: HTMLElement;
      isDocument: boolean;
      gesture: ElasticGesture;
      crossedThreshold: boolean;
    };
    let active: Active | null = null;
    let spring: { el: HTMLElement; state: ElasticSpring; raf: number; last: number; onDone?: () => void } | null = null;
    let refreshing = false;
    let suppressClickUntil = 0;

    const setOffset = (el: HTMLElement, offset: number) => {
      if (Math.abs(offset) < 0.05) {
        /* Rolagem normal no meio da lista: não tocar no estilo a cada
         * movimento (transform/will-change no contêiner da página só
         * entra quando há excedente de verdade, nas pontas). */
        if (el.style.transform) el.style.transform = "";
        if (el.style.willChange) el.style.willChange = "";
      } else {
        el.style.willChange = "transform";
        el.style.transform = `translate3d(0,${offset.toFixed(2)}px,0)`;
      }
    };

    const paintPill = (offset: number, state: "pull" | "ready" | "refreshing" | "hidden") => {
      const pill = pillRef.current;
      if (!pill) return;
      if (state === "hidden" || offset <= 2) {
        pill.style.opacity = "0";
        pill.style.transform = "translate(-50%,-8px) scale(.92)";
        pill.style.pointerEvents = "none";
        return;
      }
      const progress = pullProgress(offset);
      pill.style.opacity = String(Math.min(1, 0.25 + progress));
      pill.style.transform = `translate(-50%,${Math.min(offset, PULL_REFRESH_HOLD + 14) - 34}px) scale(${0.92 + progress * 0.08})`;
      if (pillLabelRef.current) {
        pillLabelRef.current.textContent =
          state === "refreshing" ? "Atualizando…" :
          state === "ready" ? "Solte para atualizar" : "Puxe para atualizar";
      }
      if (pillIconRef.current) {
        pillIconRef.current.style.transform =
          state === "refreshing" ? "" : `rotate(${Math.round(progress * 300)}deg)`;
        pillIconRef.current.classList.toggle("ptr-spin", state === "refreshing");
      }
    };

    const stopSpring = () => {
      if (spring) cancelAnimationFrame(spring.raf);
      spring = null;
    };

    const runSpring = (el: HTMLElement, from: number, velocity: number, target: number, onDone?: () => void) => {
      stopSpring();
      const state = new ElasticSpring(from, velocity, target);
      const entry = { el, state, raf: 0, last: performance.now(), onDone };
      spring = entry;
      const tick = (now: number) => {
        if (spring !== entry) return;
        const dt = (now - entry.last) / 1000;
        entry.last = now;
        const done = state.step(dt);
        setOffset(el, state.x);
        if (el.hasAttribute("data-elastic-content")) {
          paintPill(state.x, refreshing ? "refreshing" : state.x > 2 ? "pull" : "hidden");
        }
        if (done) {
          setOffset(el, target);
          if (target === 0) paintPill(0, "hidden");
          spring = null;
          entry.onDone?.();
          return;
        }
        entry.raf = requestAnimationFrame(tick);
      };
      entry.raf = requestAnimationFrame(tick);
    };

    const startRefresh = (el: HTMLElement, from: number, velocity: number) => {
      refreshing = true;
      haptic(12);
      paintPill(PULL_REFRESH_HOLD, "refreshing");
      runSpring(el, from, velocity, PULL_REFRESH_HOLD);
      const started = Date.now();
      routerRef.current.refresh();
      // Segura o indicador um mínimo para a pessoa ver que atualizou,
      // mesmo se os dados voltarem instantâneos do cache.
      window.setTimeout(() => {
        const wait = Math.max(0, 650 - (Date.now() - started));
        window.setTimeout(() => {
          refreshing = false;
          const current = spring?.el === el ? spring.state.x : PULL_REFRESH_HOLD;
          runSpring(el, current, 0, 0);
        }, wait);
      }, 60);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (reduced()) return;
      if (e.touches.length !== 1) {
        // Segundo dedo (pinça): devolve o conteúdo com a mola e sai.
        if (active) {
          const a = active; active = null;
          runSpring(a.el, a.gesture.offset, 0, 0);
        }
        return;
      }
      if (active) return;
      const touch = e.touches[0];
      const target = e.target as HTMLElement | null;
      if (!target || target.closest(IGNORE_SELECTOR)) return;
      const scroller = target.closest(SCROLLER_SELECTOR) as HTMLElement | null;
      let el: HTMLElement | null;
      let startScroll: number;
      let maxScroll: number;
      let dimension: number;
      let isDocument = false;
      if (scroller) {
        el = scroller;
        startScroll = scroller.scrollTop;
        maxScroll = scroller.scrollHeight - scroller.clientHeight;
        dimension = scroller.clientHeight || window.innerHeight;
      } else {
        // Fundo de popup/menu aberto não puxa a página atrás.
        if (target.closest(".lead-modal-backdrop,.bronca-legal-modal")) return;
        el = document.querySelector("[data-elastic-content]") as HTMLElement | null;
        if (!el) return;
        const doc = document.scrollingElement || document.documentElement;
        startScroll = doc.scrollTop;
        maxScroll = doc.scrollHeight - window.innerHeight;
        dimension = window.innerHeight;
        isDocument = true;
      }
      // Pegou no meio da mola: continua do deslocamento visual atual.
      let baseOffset = 0;
      if (spring && spring.el === el) {
        baseOffset = spring.state.x;
        stopSpring();
      } else if (spring) {
        const s = spring;
        runSpring(s.el, s.state.x, s.state.v, 0);
      }
      active = {
        id: touch.identifier,
        el,
        isDocument,
        crossedThreshold: false,
        gesture: new ElasticGesture({
          x: touch.clientX, y: touch.clientY, t: e.timeStamp,
          startScroll, maxScroll, dimension, baseOffset,
        }),
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!active) return;
      const touch = Array.from(e.touches).find((t) => t.identifier === active!.id);
      if (!touch) return;
      const offset = active.gesture.move(touch.clientX, touch.clientY, e.timeStamp);
      setOffset(active.el, offset);
      if (active.isDocument && refreshableRef.current && !refreshing) {
        const ready = shouldRefresh(offset);
        if (ready && !active.crossedThreshold) haptic(8);
        active.crossedThreshold = ready;
        paintPill(offset, ready ? "ready" : "pull");
      }
    };

    const endGesture = (e: TouchEvent, cancelled: boolean) => {
      if (!active) return;
      const touch = Array.from(e.changedTouches).find((t) => t.identifier === active!.id);
      if (!touch && !cancelled) return;
      const a = active;
      active = null;
      const offset = a.gesture.offset;
      // Arrastou além da borda e soltou sobre um cartão/botão: esse
      // toque era elástico, não clique (não abre lead sem querer).
      if (a.gesture.maxAbsOffset > 10) suppressClickUntil = performance.now() + 400;
      const velocity = cancelled ? 0 : a.gesture.releaseVelocity(e.timeStamp);
      if (!cancelled && a.isDocument && refreshableRef.current && !refreshing && shouldRefresh(offset)) {
        startRefresh(a.el, offset, velocity);
        return;
      }
      if (Math.abs(offset) > 0.05) runSpring(a.el, offset, velocity, 0);
      else { setOffset(a.el, 0); paintPill(0, "hidden"); }
    };

    const onTouchEnd = (e: TouchEvent) => endGesture(e, false);
    const onTouchCancel = (e: TouchEvent) => endGesture(e, true);
    const onClickCapture = (e: MouseEvent) => {
      if (performance.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const opts: AddEventListenerOptions = { passive: true };
    window.addEventListener("touchstart", onTouchStart, opts);
    window.addEventListener("touchmove", onTouchMove, opts);
    window.addEventListener("touchend", onTouchEnd, opts);
    window.addEventListener("touchcancel", onTouchCancel, opts);
    window.addEventListener("click", onClickCapture, true);
    return () => {
      window.removeEventListener("touchstart", onTouchStart, opts);
      window.removeEventListener("touchmove", onTouchMove, opts);
      window.removeEventListener("touchend", onTouchEnd, opts);
      window.removeEventListener("touchcancel", onTouchCancel, opts);
      window.removeEventListener("click", onClickCapture, true);
      stopSpring();
    };
  }, []);

  return (
    <>
      <div ref={pillRef} className="ptr-pill" role="status" aria-live="polite" style={{ opacity: 0, transform: "translate(-50%,-8px) scale(.92)" }}>
        <svg ref={pillIconRef} className="ptr-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 12a9 9 0 1 1-2.6-6.4" /><path d="M21 3v6h-6" />
        </svg>
        <span ref={pillLabelRef}>Puxe para atualizar</span>
      </div>
      {(offline || backOnline) && (
        <div className={`offline-pill${backOnline ? " ok" : ""}`} role="status">
          <span>{backOnline ? "Conexão voltou — atualizando" : "Sem conexão · mostrando o que já carregou"}</span>
          {offline && (
            <button type="button" onClick={() => router.refresh()}>Tentar de novo</button>
          )}
        </div>
      )}
    </>
  );
}
