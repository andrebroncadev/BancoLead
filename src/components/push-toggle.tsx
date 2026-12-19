"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Chavinha "Notificações" (menu Perfil): Web Push real neste aparelho.
 * Estado vem da assinatura do navegador (não é enfeite): ligada =
 * permissão concedida + assinatura gravada no servidor para a conta
 * logada. Desligar cancela a assinatura e apaga do servidor.
 * iPhone sem o app instalado na tela de início não tem push: aviso
 * honesto em vez de chavinha morta.
 */

type PushState = "checking" | "unsupported" | "ios-install" | "denied" | "off" | "on";

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

function isIos(): boolean {
  return /iphone|ipad|ipod/i.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isStandalone(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches
    || (navigator as { standalone?: boolean }).standalone === true;
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  const existing = await navigator.serviceWorker.getRegistration("/").catch(() => undefined);
  if (existing) return existing;
  return navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => null);
}

async function saveOnServer(sub: PushSubscription): Promise<{ ok: boolean; error?: string; created?: boolean }> {
  const json = sub.toJSON();
  const response = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: json.endpoint, keys: json.keys }),
  }).catch(() => null);
  if (!response) return { ok: false, error: "sem_conexao" };
  const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string; created?: boolean };
  return { ok: response.ok && data.ok === true, error: data.error, created: data.created === true };
}

export function PushToggle() {
  const [state, setState] = useState<PushState>("checking");
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState("");
  const syncedRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!("serviceWorker" in navigator) || !("Notification" in window)) {
        if (!cancelled) setState(isIos() && !isStandalone() ? "ios-install" : "unsupported");
        return;
      }
      if (!("PushManager" in window)) {
        if (!cancelled) setState(isIos() && !isStandalone() ? "ios-install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") {
        if (!cancelled) setState("denied");
        return;
      }
      const reg = await registration();
      if (reg) await navigator.serviceWorker.ready.catch(() => undefined);
      const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
      if (cancelled) return;
      if (sub) {
        // Estado "ligado" só depois de confirmar a assinatura no servidor.
        if (!syncedRef.current) {
          syncedRef.current = true;
          const saved = await saveOnServer(sub).catch(() => ({ ok: false, error: "falha" }));
          if (cancelled) return;
          if (!saved.ok) {
            setState("off");
            setHint("A assinatura existe no navegador, mas não foi sincronizada com a conta. Toque para tentar novamente.");
            return;
          }
        }
        setState("on");
      } else {
        setState("off");
      }
    })();
    return () => { cancelled = true; };
  }, []);

  async function enable() {
    setBusy(true);
    setHint("");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        if (permission === "denied") setHint("Permissão negada no navegador. Libere nas configurações do site para ativar.");
        return;
      }
      const config = await fetch("/api/push/config", { cache: "no-store" })
        .then((r) => r.json()).catch(() => ({})) as { publicKey?: string | null };
      if (!config.publicKey) {
        setHint("Notificações ainda não configuradas no servidor.");
        return;
      }
      const reg = await registration();
      if (!reg) {
        setHint("Não consegui registrar o app neste aparelho.");
        return;
      }
      await navigator.serviceWorker.ready;
      const key = urlBase64ToUint8Array(config.publicKey);
      let existing = await reg.pushManager.getSubscription().catch(() => null);
      const sameKey = existing?.options?.applicationServerKey
        && new Uint8Array(existing.options.applicationServerKey).join(",") === key.join(",");
      if (existing && !sameKey) { await existing.unsubscribe().catch(() => false); existing = null; }
      const sub = existing || await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: key as BufferSource,
      });
      const saved = await saveOnServer(sub);
      if (!saved.ok) {
        await sub.unsubscribe().catch(() => false);
        setState("off");
        setHint(saved.error === "tabela_ausente"
          ? "Falta criar a tabela de notificações no banco. Avise a IA para aplicar o SQL."
          : "Não consegui gravar a assinatura. Tente de novo.");
        return;
      }
      setState("on");
      setHint(saved.created
        ? "Ativado. A notificação de teste foi enviada para este aparelho."
        : "Ativado neste aparelho.");
    } catch (error) {
      const e = error as { name?: string; message?: string };
      setHint("O navegador recusou registrar o push (" + (e?.name || "erro") + ": " + (e?.message || "") + "). Feche e reabra o app e tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    setHint("");
    try {
      const reg = await registration();
      const sub = reg ? await reg.pushManager.getSubscription().catch(() => null) : null;
      if (sub) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        }).catch(() => null);
        await sub.unsubscribe().catch(() => false);
      }
      setState("off");
    } finally {
      setBusy(false);
    }
  }

  const on = state === "on";
  const disabled = busy || state === "checking" || state === "unsupported" || state === "ios-install" || state === "denied";
  const statusText =
    state === "checking" ? "lendo…"
    : state === "unsupported" ? "não suportado neste navegador"
    : state === "ios-install" ? "instale o app na tela de início para receber"
    : state === "denied" ? "bloqueado nas configurações do navegador"
    : on ? "avisos neste aparelho"
    : "desligado neste aparelho";

  return (
    <div className="push-row">
      <span className="push-row-text">
        <span>🔔 Notificações</span>
        <small>{hint || statusText}</small>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={on ? "Desligar notificações neste aparelho" : "Ligar notificações neste aparelho"}
        aria-busy={busy || undefined}
        disabled={disabled}
        onClick={() => { if (!disabled) void (on ? disable() : enable()); }}
        className={`bot-switch${on ? " on" : " off"}${busy ? " busy" : ""}`}
      >
        <span className="bot-switch-track" aria-hidden="true">
          <span className="bot-switch-io io-on">I</span>
          <span className="bot-switch-knob" />
          <span className="bot-switch-io io-off">O</span>
        </span>
      </button>
    </div>
  );
}
