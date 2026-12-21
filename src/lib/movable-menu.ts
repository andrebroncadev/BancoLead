"use client";
import { useEffect, type RefObject } from "react";

export function useMovableMenu(ref: RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const panel = ref.current;
    const handle = panel?.querySelector<HTMLButtonElement>(".menu-move-handle");
    if (!enabled || !panel || !handle) return;
    let drag: { id: number; x: number; y: number; left: number; top: number } | null = null;
    const original = panel.style.cssText;
    const mobile = () => matchMedia("(max-width: 900px), (pointer: coarse)").matches;
    const moveTo = (left: number, top: number) => {
      const r = panel.getBoundingClientRect();
      Object.assign(panel.style, { position: "fixed", left: "0px", top: "0px", right: "auto", bottom: "auto", transform: "none" });
      const zero = panel.getBoundingClientRect();
      panel.style.left = Math.max(8, Math.min(left, innerWidth - r.width - 8)) - zero.left + "px";
      panel.style.top = Math.max(8, Math.min(top, innerHeight - r.height - 8)) - zero.top + "px";
    };
    const down = (e: PointerEvent) => {
      if (!mobile() || e.button !== 0) return;
      e.preventDefault();
      const r = panel.getBoundingClientRect();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: r.left, top: r.top };
      handle.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (drag?.id === e.pointerId) moveTo(drag.left + e.clientX - drag.x, drag.top + e.clientY - drag.y);
    };
    const end = () => { drag = null; };
    const key = (e: KeyboardEvent) => {
      if (!mobile() || !["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(e.key)) return;
      e.preventDefault();
      const r = panel.getBoundingClientRect();
      moveTo(r.left + (e.key === "ArrowRight" ? 16 : e.key === "ArrowLeft" ? -16 : 0),
        r.top + (e.key === "ArrowDown" ? 16 : e.key === "ArrowUp" ? -16 : 0));
    };
    handle.addEventListener("pointerdown", down);
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
    handle.addEventListener("lostpointercapture", end);
    handle.addEventListener("keydown", key);
    return () => {
      handle.removeEventListener("pointerdown", down);
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      handle.removeEventListener("lostpointercapture", end);
      handle.removeEventListener("keydown", key);
      panel.style.cssText = original;
    };
  }, [ref, enabled]);
}
