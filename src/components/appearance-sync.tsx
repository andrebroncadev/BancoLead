"use client";
import { useEffect } from "react";
import { applyAppearance, NAV_STORAGE, syncThemeFromAccount, THEME_STORAGE } from "@/lib/appearance";
export function AppearanceSync() {
  useEffect(() => {
    const media = matchMedia("(prefers-color-scheme: dark)");
    const sync = () => applyAppearance();
    const storage = (event: StorageEvent) => {
      if (!event.key || event.key === THEME_STORAGE || event.key === NAV_STORAGE || event.key === "bronca-unified-theme") sync();
    };
    sync();
    void syncThemeFromAccount();
    media.addEventListener("change", sync);
    window.addEventListener("storage", storage);
    return () => { media.removeEventListener("change", sync); window.removeEventListener("storage", storage); };
  }, []);
  return null;
}
