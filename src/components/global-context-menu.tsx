"use client";

import { useEffect, useState } from "react";

type Position = { x: number; y: number };

export function GlobalContextMenu() {
  const [position, setPosition] = useState<Position | null>(null);
  const [dark, setDark] = useState(false);

  useEffect(() => {
    let initial = "light";
    try { initial = localStorage.getItem("bancolead-theme") || "light"; } catch {}
    setDark(initial === "dark");
    document.documentElement.dataset.theme = initial;

    const onContextMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input,textarea,select,[contenteditable="true"],a,button,[role="button"]')) return;
      event.preventDefault();
      const width = 220, height = 164;
      setPosition({
        x: Math.max(8, Math.min(event.clientX, window.innerWidth - width - 8)),
        y: Math.max(8, Math.min(event.clientY, window.innerHeight - height - 8)),
      });
    };
    const close = () => setPosition(null);
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    document.addEventListener("contextmenu", onContextMenu);
    document.addEventListener("click", close);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("contextmenu", onContextMenu);
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
    };
  }, []);

  const toggleTheme = () => {
    const next = dark ? "light" : "dark";
    setDark(next === "dark");
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("bancolead-theme", next); } catch {}
    setPosition(null);
  };

  if (!position) return null;
  return (
    <div
      className="global-context-menu"
      role="menu"
      aria-label="Ações rápidas"
      style={{ left: position.x, top: position.y }}
      onClick={(event) => event.stopPropagation()}
    >
      <button type="button" role="menuitem" onClick={toggleTheme}>
        {dark ? "☀ Modo claro" : "☾ Modo escuro"}
      </button>
      <button type="button" role="menuitem" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
        ↑ Ir para o início
      </button>
      <button type="button" role="menuitem" onClick={() => window.location.reload()}>
        ↻ Atualizar página
      </button>
    </div>
  );
}
