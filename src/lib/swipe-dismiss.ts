"use client";

import { useEffect, useRef, type RefObject } from "react";

export function isDismissDrag(dx: number, dy: number) {
  return dy > 5 && dy > Math.abs(dx) * 1.4;
}

export function bindSwipeDismiss(panel: HTMLElement, close: () => void) {
  let gesture: { x: number; y: number; time: number; dy: number; active: boolean } | null = null;
  let restoreTimer: ReturnType<typeof setTimeout> | undefined;
  const originalTranslate = panel.style.translate;
  const originalTransition = panel.style.transition;
  const reset = () => {
    gesture = null;
    clearTimeout(restoreTimer);
    panel.style.transition = "translate .18s ease-out";
    panel.style.translate = originalTranslate || "0 0";
    restoreTimer = setTimeout(() => {
      panel.style.translate = originalTranslate;
      panel.style.transition = originalTransition;
    }, 200);
  };
  const start = (event: TouchEvent) => {
    if (!matchMedia("(max-width: 900px), (pointer: coarse)").matches ||
        event.touches.length !== 1 || panel.scrollTop > 1) return;
    const target = event.target;
    if (target instanceof Element && target.closest("input,textarea,select,[contenteditable],button,a,.menu-move-handle")) return;
    const touch = event.touches[0];
    gesture = { x: touch.clientX, y: touch.clientY, time: Date.now(), dy: 0, active: false };
  };
  const move = (event: TouchEvent) => {
    if (!gesture || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const dx = touch.clientX - gesture.x, dy = touch.clientY - gesture.y;
    if (!gesture.active && (dy < -5 || Math.abs(dx) > 12 && Math.abs(dx) > dy)) {
      gesture = null;
      return;
    }
    if (!isDismissDrag(dx, dy)) return;
    gesture.active = true;
    gesture.dy = dy;
    if (event.cancelable) event.preventDefault();
    panel.style.transition = "none";
    panel.style.translate = "0 " + Math.min(dy * .8, 260) + "px";
  };
  const end = (event: TouchEvent) => {
    if (!gesture) return;
    const current = gesture;
    gesture = null;
    if (!current.active) return;
    if (event.cancelable) event.preventDefault();
    const speed = current.dy / Math.max(1, Date.now() - current.time);
    const shouldClose = current.dy >= 72 || current.dy >= 32 && speed >= .55;
    reset();
    if (shouldClose) close();
  };
  const cancel = () => { if (gesture?.active) reset(); else gesture = null; };
  panel.addEventListener("touchstart", start, { passive: true, capture: true });
  panel.addEventListener("touchmove", move, { passive: false, capture: true });
  panel.addEventListener("touchend", end, { passive: false, capture: true });
  panel.addEventListener("touchcancel", cancel, { passive: true, capture: true });
  return () => {
    panel.removeEventListener("touchstart", start, { capture: true });
    panel.removeEventListener("touchmove", move, { capture: true });
    panel.removeEventListener("touchend", end, { capture: true });
    panel.removeEventListener("touchcancel", cancel, { capture: true });
    clearTimeout(restoreTimer);
    panel.style.translate = originalTranslate;
    panel.style.transition = originalTransition;
  };
}

export function useSwipeDismiss(ref: RefObject<HTMLElement | null>, close: () => void, enabled: boolean) {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!enabled || !ref.current) return;
    return bindSwipeDismiss(ref.current, () => closeRef.current());
  }, [ref, enabled]);
}
