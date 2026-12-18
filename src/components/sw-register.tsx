"use client";

import { useEffect } from "react";

/** Registra o service worker (só produção: em dev ele prenderia assets).
 * HTML é network-first no SW, então registrar não congela versão velha. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" })
      .then((registration) => registration.update().catch(() => undefined))
      .catch(() => undefined);
  }, []);
  return null;
}
