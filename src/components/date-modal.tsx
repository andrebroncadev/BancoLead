"use client";

import { useEffect, useRef, useState } from "react";
import { bindSwipeDismiss, useSwipeDismiss } from "@/lib/swipe-dismiss";

/* Calendário grande global + guardião de modais focais.
 *
 * DateModal intercepta todo input[type=date] (clique, mousedown, foco e
 * Enter, sempre em capture com preventDefault) e abre um calendário
 * grande no lugar do seletor nativo. Check-in/check-out no mesmo
 * formulário viram seleção de período com chips e faixa; os demais
 * campos são seleção individual. Grava com o setter nativo de value +
 * eventos input/change, para funcionar em campo controlado do React.
 *
 * FocalModalGuard dá aos modais (.lead-modal-backdrop e cadastro
 * manual) trava de rolagem, foco que entra e volta, Esc que fecha só o
 * do topo e Tab preso dentro. A trava de rolagem é um contador
 * compartilhado com o calendário: destrava sempre que o último fecha.
 */

let lockCount = 0;
function lockScroll() {
  lockCount += 1;
  document.body.style.overflow = "hidden";
}
function unlockScroll() {
  lockCount = Math.max(0, lockCount - 1);
  if (lockCount === 0) document.body.style.overflow = "";
}

let calendarOpen = false;
let suppressFocusUntil = 0;

const MONTHS = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];
const DOW = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function pad(n: number) {
  return String(n).padStart(2, "0");
}
function toISO(y: number, m: number, d: number) {
  return `${y}-${pad(m + 1)}-${pad(d)}`;
}
function parseISO(v: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || "");
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]) - 1, d: Number(match[3]) };
}
function todayISO() {
  const t = new Date();
  return toISO(t.getFullYear(), t.getMonth(), t.getDate());
}
function fmtBR(v: string) {
  const p = parseISO(v);
  return p ? `${pad(p.d)}/${pad(p.m + 1)}/${p.y}` : "—";
}
function shiftISO(v: string, days: number) {
  const p = parseISO(v) || parseISO(todayISO())!;
  const dt = new Date(p.y, p.m, p.d + days);
  return toISO(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

function setNativeValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  if (setter) setter.call(input, value);
  else input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function roleOf(input: HTMLInputElement): "start" | "end" | null {
  const key = `${input.name || ""} ${input.id || ""}`.toLowerCase();
  if (/check.?in|entrada|inicio|início/.test(key)) return "start";
  if (/check.?out|saida|saída|fim/.test(key)) return "end";
  return null;
}

function pairOf(input: HTMLInputElement) {
  const role = roleOf(input);
  if (!role) return null;
  const scope: ParentNode =
    input.closest("form") ||
    input.closest(".lead-modal, .tenant-form") ||
    document;
  const others = Array.from(
    scope.querySelectorAll<HTMLInputElement>('input[type="date"]'),
  ).filter((el) => el !== input && roleOf(el) && roleOf(el) !== role);
  if (!others.length) return null;
  const other = others[0];
  return role === "start"
    ? { start: input, end: other, clicked: "start" as const }
    : { start: other, end: input, clicked: "end" as const };
}

function labelOf(input: HTMLInputElement) {
  const label = input.closest("label");
  const text = label?.querySelector("span")?.textContent?.trim();
  return text || input.getAttribute("aria-label") || "Data";
}

interface CalState {
  origin: HTMLInputElement;
  startInput: HTMLInputElement;
  endInput: HTMLInputElement | null;
  active: "start" | "end";
  selStart: string;
  selEnd: string;
  viewY: number;
  viewM: number;
  cursor: string;
  title: string;
}

export function DateModal() {
  const [cal, setCal] = useState<CalState | null>(null);
  const calRef = useRef<CalState | null>(null);
  calRef.current = cal;
  const panelRef = useRef<HTMLDivElement | null>(null);
  const touchRef = useRef<{ x: number; y: number } | null>(null);

  const close = (mode: "save" | "clear" | "cancel") => {
    const state = calRef.current;
    if (!state) return;
    if (mode === "save") {
      setNativeValue(state.startInput, state.selStart);
      if (state.endInput) setNativeValue(state.endInput, state.selEnd);
    } else if (mode === "clear") {
      setNativeValue(state.startInput, "");
      if (state.endInput) setNativeValue(state.endInput, "");
    }
    calendarOpen = false;
    unlockScroll();
    setCal(null);
    suppressFocusUntil = Date.now() + 500;
    if (state.origin.isConnected) state.origin.focus({ preventScroll: true });
  };
  useSwipeDismiss(panelRef, () => closeRef.current("cancel"), !!cal);
  const closeRef = useRef(close);
  closeRef.current = close;

  const open = (input: HTMLInputElement) => {
    if (calendarOpen || input.disabled || input.readOnly) return;
    const pair = pairOf(input);
    const startInput = pair ? pair.start : input;
    const endInput = pair ? pair.end : null;
    const anchor = parseISO(input.value) || parseISO(startInput.value) ||
      (endInput ? parseISO(endInput.value) : null) || parseISO(todayISO())!;
    calendarOpen = true;
    lockScroll();
    setCal({
      origin: input,
      startInput,
      endInput,
      active: pair ? pair.clicked : "start",
      selStart: startInput.value || "",
      selEnd: endInput ? endInput.value || "" : "",
      viewY: anchor.y,
      viewM: anchor.m,
      cursor: input.value || todayISO(),
      title: pair ? "Período" : labelOf(input),
    });
  };
  const openRef = useRef(open);
  openRef.current = open;

  /* Interceptação global dos campos de data + teclado do calendário. */
  useEffect(() => {
    const dateInputOf = (e: Event) => {
      const t = e.target as HTMLElement | null;
      const input = t?.closest?.('input[type="date"]') as HTMLInputElement | null;
      return input && !input.disabled && !input.readOnly ? input : null;
    };
    const onMouseDown = (e: MouseEvent) => {
      if (dateInputOf(e)) e.preventDefault();
    };
    const onClick = (e: MouseEvent) => {
      const input = dateInputOf(e);
      if (!input) return;
      e.preventDefault();
      e.stopPropagation();
      openRef.current(input);
    };
    const onFocusIn = (e: FocusEvent) => {
      const input = dateInputOf(e);
      if (!input || Date.now() < suppressFocusUntil) return;
      openRef.current(input);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const state = calRef.current;
      if (state) {
        if (e.key === "Escape") {
          /* Só o calendário fecha; o formulário embaixo fica aberto. */
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          closeRef.current("cancel");
          return;
        }
        if (e.key === "Tab") {
          const panel = panelRef.current;
          if (!panel) return;
          const focusables = Array.from(
            panel.querySelectorAll<HTMLElement>(
              'button:not([disabled]):not([tabindex="-1"])',
            ),
          );
          if (!focusables.length) return;
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          const current = document.activeElement as HTMLElement | null;
          if (e.shiftKey && (current === first || !panel.contains(current))) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && (current === last || !panel.contains(current))) {
            e.preventDefault();
            first.focus();
          }
          return;
        }
        const move = (days: number) => {
          e.preventDefault();
          setCal((s) => {
            if (!s) return s;
            const cursor = shiftISO(s.cursor, days);
            const p = parseISO(cursor)!;
            return { ...s, cursor, viewY: p.y, viewM: p.m };
          });
        };
        if (e.key === "ArrowLeft") move(-1);
        else if (e.key === "ArrowRight") move(1);
        else if (e.key === "ArrowUp") move(-7);
        else if (e.key === "ArrowDown") move(7);
        else if (e.key === "PageUp" || e.key === "PageDown") {
          e.preventDefault();
          const dir = e.key === "PageUp" ? -1 : 1;
          setCal((s) => {
            if (!s) return s;
            const dt = new Date(s.viewY, s.viewM + dir, 1);
            return { ...s, viewY: dt.getFullYear(), viewM: dt.getMonth() };
          });
        } else if (
          (e.key === "Enter" || e.key === " ") &&
          !(e.target as HTMLElement)?.closest?.("button")
        ) {
          e.preventDefault();
          pickRef.current(state.cursor);
        }
        return;
      }
      const input = dateInputOf(e);
      if (input && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        openRef.current(input);
      }
    };
    document.addEventListener("mousedown", onMouseDown, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("focusin", onFocusIn, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onMouseDown, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("focusin", onFocusIn, true);
      document.removeEventListener("keydown", onKeyDown, true);
      if (calendarOpen) {
        calendarOpen = false;
        unlockScroll();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (cal) panelRef.current?.focus({ preventScroll: true });
    // Só na abertura: trocar de mês/seleção não rouba o foco de novo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cal?.origin]);

  const pick = (day: string) => {
    setCal((s) => {
      if (!s) return s;
      const p = parseISO(day)!;
      const base = { ...s, cursor: day, viewY: p.y, viewM: p.m };
      if (!s.endInput) return { ...base, selStart: day };
      if (s.active === "start") {
        if (s.selEnd && day === s.selEnd) {
          /* Mesmo dia recomeça a seleção. */
          return { ...base, selStart: day, selEnd: "", active: "end" };
        }
        if (s.selEnd && day > s.selEnd) {
          /* Pontas invertidas são trocadas. */
          return { ...base, selStart: s.selEnd, selEnd: day, active: "end" };
        }
        return { ...base, selStart: day, active: s.selEnd ? "start" : "end" };
      }
      if (s.selStart && day === s.selStart) {
        return { ...base, selStart: day, selEnd: "", active: "end" };
      }
      if (s.selStart && day < s.selStart) {
        return { ...base, selStart: day, selEnd: s.selStart, active: "end" };
      }
      return { ...base, selEnd: day, active: s.selStart ? "end" : "start" };
    });
  };
  const pickRef = useRef(pick);
  pickRef.current = pick;

  if (!cal) return null;

  const first = new Date(cal.viewY, cal.viewM, 1);
  const gridStart = new Date(cal.viewY, cal.viewM, 1 - first.getDay());
  const days = Array.from({ length: 42 }, (_, i) => {
    const dt = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    return {
      iso: toISO(dt.getFullYear(), dt.getMonth(), dt.getDate()),
      day: dt.getDate(),
      inMonth: dt.getMonth() === cal.viewM,
    };
  });
  const today = todayISO();
  const moveMonth = (dir: number) =>
    setCal((s) => {
      if (!s) return s;
      const dt = new Date(s.viewY, s.viewM + dir, 1);
      return { ...s, viewY: dt.getFullYear(), viewM: dt.getMonth() };
    });

  return (
    <div
      className="blcal-backdrop"
      onClick={() => close("cancel")}
      role="presentation"
    >
      <div
        ref={panelRef}
        className="blcal-panel"
        role="dialog"
        aria-modal="true"
        aria-label={cal.title}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => {
          const t = e.touches[0];
          touchRef.current = { x: t.clientX, y: t.clientY };
        }}
        onTouchEnd={(e) => {
          const start = touchRef.current;
          touchRef.current = null;
          if (!start) return;
          const t = e.changedTouches[0];
          const dx = t.clientX - start.x;
          const dy = t.clientY - start.y;
          if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
            moveMonth(dx < 0 ? 1 : -1);
          }
        }}
      >
        <div className="swipe-dismiss-handle" aria-hidden="true"/>
        <div className="blcal-head">
          <strong>{cal.title}</strong>
          <button
            type="button"
            className="blcal-x"
            aria-label="Fechar calendário"
            onClick={() => close("cancel")}
          >
            ×
          </button>
        </div>

        {cal.endInput && (
          <div className="blcal-chips" role="group" aria-label="Período">
            <button
              type="button"
              className={`blcal-chip${cal.active === "start" ? " is-active" : ""}`}
              onClick={() => setCal((s) => (s ? { ...s, active: "start" } : s))}
            >
              <small>Check-in</small>
              <span>{fmtBR(cal.selStart)}</span>
            </button>
            <span className="blcal-arrow" aria-hidden="true">→</span>
            <button
              type="button"
              className={`blcal-chip${cal.active === "end" ? " is-active" : ""}`}
              onClick={() => setCal((s) => (s ? { ...s, active: "end" } : s))}
            >
              <small>Check-out</small>
              <span>{fmtBR(cal.selEnd)}</span>
            </button>
          </div>
        )}

        <div className="blcal-nav">
          <button
            type="button"
            className="blcal-nav-btn"
            aria-label="Mês anterior"
            onClick={() => moveMonth(-1)}
          >
            ‹
          </button>
          <strong className="blcal-month">
            {MONTHS[cal.viewM]} de {cal.viewY}
          </strong>
          <button
            type="button"
            className="blcal-nav-btn"
            aria-label="Próximo mês"
            onClick={() => moveMonth(1)}
          >
            ›
          </button>
        </div>

        <div className="blcal-dow" aria-hidden="true">
          {DOW.map((d) => (
            <span key={d}>{d}</span>
          ))}
        </div>
        <div className="blcal-grid">
          {days.map(({ iso, day, inMonth }) => {
            const isStart = iso === cal.selStart;
            const isEnd = !!cal.endInput && iso === cal.selEnd;
            const inRange =
              !!cal.endInput &&
              !!cal.selStart &&
              !!cal.selEnd &&
              iso > cal.selStart &&
              iso < cal.selEnd;
            const cls = [
              "blcal-day",
              inMonth ? "" : "is-out",
              iso === today ? "is-today" : "",
              isStart || isEnd ? "is-endpoint" : "",
              inRange ? "is-range" : "",
              iso === cal.cursor ? "is-cursor" : "",
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <button
                key={iso}
                type="button"
                tabIndex={-1}
                className={cls}
                aria-label={fmtBR(iso)}
                aria-pressed={isStart || isEnd}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(iso)}
              >
                <span>{day}</span>
                {iso === today && <small>hoje</small>}
              </button>
            );
          })}
        </div>

        <div className="blcal-actions">
          <button type="button" className="blcal-btn ghost" onClick={() => close("clear")}>
            Limpar
          </button>
          <button type="button" className="blcal-btn ghost" onClick={() => close("cancel")}>
            Cancelar
          </button>
          <button type="button" className="blcal-btn primary" onClick={() => close("save")}>
            Pronto
          </button>
        </div>
      </div>
    </div>
  );
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function FocalModalGuard() {
  useEffect(() => {
    const tracked = new Map<Element, { panel: HTMLElement; prev: Element | null; dispose: () => void }>();

    const topRoot = () => {
      const roots = Array.from(tracked.keys()).filter(
        (root) =>
          root.isConnected &&
          !root.classList.contains("closing") &&
          !tracked.get(root)?.panel.classList.contains("closing"),
      );
      return roots.length ? roots[roots.length - 1] : null;
    };

    const scan = () => {
      const roots = Array.from(
        document.querySelectorAll(".lead-modal-backdrop, form.lead-fab-form"),
      );
      for (const root of roots) {
        if (tracked.has(root)) continue;
        const panel = (root.classList.contains("lead-modal-backdrop")
          ? root.querySelector(".lead-modal") || root
          : root) as HTMLElement;
        const dispose = bindSwipeDismiss(panel, () => {
          const closeBtn = panel.querySelector<HTMLElement>(".lead-modal-close");
          if (closeBtn) closeBtn.click();
          else {
            const scrim = document.querySelector<HTMLElement>(".fab-scrim");
            if (scrim) scrim.click();
            else document.querySelector<HTMLElement>(".fab-new.open")?.click();
          }
        });
        tracked.set(root, { panel, prev: document.activeElement, dispose });
        lockScroll();
        if (!panel.hasAttribute("tabindex")) panel.setAttribute("tabindex", "-1");
        panel.focus({ preventScroll: true });
      }
      for (const [root, info] of Array.from(tracked.entries())) {
        if (root.isConnected) continue;
        info.dispose();
        tracked.delete(root);
        unlockScroll();
        const remaining = topRoot();
        const prev = info.prev as HTMLElement | null;
        if (prev && prev.isConnected && prev !== document.body) {
          prev.focus({ preventScroll: true });
        } else if (remaining) {
          tracked.get(remaining)?.panel.focus({ preventScroll: true });
        }
      }
      /* Reafirma a trava se outro efeito mexeu no overflow do body. */
      if (lockCount > 0 && document.body.style.overflow !== "hidden") {
        document.body.style.overflow = "hidden";
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (calendarOpen || e.defaultPrevented) return;
      const root = topRoot();
      if (!root) return;
      const { panel } = tracked.get(root)!;
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        const closeBtn = panel.querySelector<HTMLElement>(".lead-modal-close");
        if (closeBtn) closeBtn.click();
        else {
          const scrim = document.querySelector<HTMLElement>(".fab-scrim");
          if (scrim) scrim.click();
          else document.querySelector<HTMLElement>(".fab-new.open")?.click();
        }
        return;
      }
      if (e.key === "Tab") {
        const focusables = Array.from(
          panel.querySelectorAll<HTMLElement>(FOCUSABLE),
        ).filter((el) => el.getClientRects().length > 0);
        if (!focusables.length) {
          e.preventDefault();
          panel.focus({ preventScroll: true });
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const current = document.activeElement as HTMLElement | null;
        if (e.shiftKey && (current === first || !panel.contains(current))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && (current === last || !panel.contains(current))) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    scan();
    const observer = new MutationObserver(scan);
    observer.observe(document.body, { childList: true, subtree: true });
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      observer.disconnect();
      document.removeEventListener("keydown", onKeyDown, true);
      for (const info of tracked.values()) { info.dispose(); unlockScroll(); }
      tracked.clear();
    };
  }, []);

  return null;
}
