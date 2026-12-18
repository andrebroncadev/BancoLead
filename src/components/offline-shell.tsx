"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  getBotActive, getLeadSyncState, setBotActive, setLeadFinished,
  updateLead, updateLeadCharacteristics,
} from "@/app/actions";
import {
  OFFLINE_ACCOUNT_KEY, OFFLINE_QUEUE_EVENT, clearOfflinePageCache,
  clearOfflineSnapshot, listOfflineOps, removeOfflineOp, saveOfflineSnapshot,
  type OfflineOp,
} from "@/lib/offline";

/**
 * Casca offline da área logada:
 * - salva o snapshot dos leads já vistos (por conta) neste aparelho;
 * - mostra a pílula "offline · mostrando dados salvos" + pendências;
 * - sincroniza a fila da conta atual ao voltar a conexão (fila de outra
 *   conta fica dormente), com toast do resultado;
 * - conflito: servidor vence, pendência descartada com aviso;
 * - falha de rede: pendência continua na fila;
 * - troca de conta limpa o snapshot/cache da conta anterior;
 * - WhatsApp offline é barrado com aviso (exige internet).
 * A chavinha do bot na fila só grava estado ao sincronizar — nunca
 * dispara mensagem por si só.
 */

const normText = (v: unknown) => String(v ?? "").trim();
const normPhone = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const normNum = (v: unknown) => {
  const n = Number(String(v ?? "").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? String(n) : "";
};

function editEquals(a: Record<string, unknown>, b: Record<string, unknown>) {
  return normText(a.name) === normText(b.name)
    && normPhone(a.phone) === normPhone(b.phone)
    && normText(a.email).toLowerCase() === normText(b.email).toLowerCase()
    && normText(a.notes) === normText(b.notes);
}

function featuresEquals(a: Record<string, unknown>, b: Record<string, unknown>) {
  const loc = (v: unknown) => normText(v).split(",").map((x) => x.trim()).filter(Boolean).join(", ");
  return loc(a.locations) === loc(b.locations)
    && normNum(a.guests) === normNum(b.guests)
    && normText(a.checkin) === normText(b.checkin)
    && normText(a.checkout) === normText(b.checkout)
    && normNum(a.budget) === normNum(b.budget)
    && normNum(a.bedrooms) === normNum(b.bedrooms)
    && normNum(a.suites) === normNum(b.suites)
    && normNum(a.beachDistance) === normNum(b.beachDistance)
    && !!a.piscina === !!b.piscina && !!a.churrasqueira === !!b.churrasqueira
    && !!a.areaGourmet === !!b.areaGourmet && !!a.servicoPraia === !!b.servicoPraia
    && normText(a.preferences) === normText(b.preferences);
}

/* Wi-Fi cortado (traço no mesmo idioma dos outros ícones inline). */
function WifiOffIcon() {
  return (
    <svg className="offline-ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 2l20 20" />
      <path d="M8.5 16.5a5 5 0 0 1 7 0" />
      <path d="M2 8.82a15 15 0 0 1 4.17-2.65" />
      <path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76" />
      <path d="M16.85 11.25a10 10 0 0 1 2.22 1.68" />
      <path d="M5 13a10 10 0 0 1 5.24-2.76" />
      <path d="M12 20h.01" />
    </svg>
  );
}

type SyncOutcome = "done" | "conflict" | "keep";

async function syncOp(op: OfflineOp): Promise<SyncOutcome> {
  if (op.type === "bot") {
    const phone = String(op.payload.phone || "");
    const desired = op.payload.active === true;
    const current = await getBotActive(phone);
    if (!current.ok) return "keep";
    if (current.active === desired) return "done"; // já estava assim (idempotente)
    if (current.active !== (op.base.active === true)) return "conflict";
    const r = await setBotActive(phone, desired);
    if (r.error) return /sessão expirou/i.test(r.error) ? "keep" : "conflict";
    return "done";
  }

  const state = await getLeadSyncState(op.leadId);
  if (state.error || !state.lead) {
    return state.code === "auth" ? "keep" : "conflict";
  }

  if (op.type === "finished") {
    const desired = op.payload.finished === true;
    if (state.finished === desired) {
      // Já finalizado no servidor: garante o bot pausado mesmo assim.
      if (desired) await setLeadFinished(op.leadId, String(op.payload.phone || ""), true).catch(() => undefined);
      return "done";
    }
    if (state.finished !== (op.base.finished === true)) return "conflict";
    const r = await setLeadFinished(op.leadId, String(op.payload.phone || ""), desired);
    if (r.error) return /sessão expirou/i.test(r.error) ? "keep" : "conflict";
    return "done";
  }

  if (op.type === "edit") {
    const desired = op.payload.fields as Record<string, unknown>;
    const base = op.base.fields as Record<string, unknown>;
    if (editEquals(state.lead, desired)) return "done";
    if (!editEquals(state.lead, base)) return "conflict";
    const r = await updateLead(op.leadId, {
      name: normText(desired.name), phone: normText(desired.phone),
      email: normText(desired.email), notes: normText(desired.notes),
    });
    if (r.error) return /sessão expirou/i.test(r.error) ? "keep" : "conflict";
    return "done";
  }

  // features
  if (!state.features) return "conflict";
  const desired = op.payload.fields as Record<string, unknown>;
  const base = op.base.fields as Record<string, unknown>;
  if (featuresEquals(state.features, desired)) return "done";
  if (!featuresEquals(state.features, base)) return "conflict";
  const r = await updateLeadCharacteristics(String(op.payload.profileId || ""), {
    locations: normText(desired.locations), guests: normText(desired.guests),
    checkin: normText(desired.checkin), checkout: normText(desired.checkout),
    budget: normText(desired.budget), bedrooms: normText(desired.bedrooms),
    suites: normText(desired.suites), beachDistance: normText(desired.beachDistance),
    piscina: !!desired.piscina, churrasqueira: !!desired.churrasqueira,
    areaGourmet: !!desired.areaGourmet, servicoPraia: !!desired.servicoPraia,
    preferences: normText(desired.preferences),
  });
  if (r.error) return /sessão expirou/i.test(r.error) ? "keep" : "conflict";
  return "done";
}

export function OfflineShell({
  accountId, snapshotLeads, snapshotRecommendations, termsAccepted,
}: {
  accountId: string;
  snapshotLeads: unknown[];
  snapshotRecommendations: unknown[];
  termsAccepted: boolean;
}) {
  const router = useRouter();
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [toast, setToast] = useState("");
  const syncingRef = useRef(false);
  const toastTimerRef = useRef<number | undefined>(undefined);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(""), 6000);
  }, []);

  const refreshPending = useCallback(async () => {
    const ops = await listOfflineOps(accountId).catch(() => []);
    setPending(ops.length);
    return ops;
  }, [accountId]);

  /* Retorna a mensagem do toast mostrado (ou null se não mostrou),
   * para quem chamou decidir a confirmação de "voltou a conexão". */
  const sync = useCallback(async (): Promise<string | null> => {
    if (syncingRef.current || !navigator.onLine) return null;
    const ops = await listOfflineOps(accountId).catch(() => [] as OfflineOp[]);
    if (!ops.length) { setPending(0); return null; }
    syncingRef.current = true;
    let done = 0;
    const conflicts: string[] = [];
    let kept = 0;
    try {
      for (const op of ops) {
        let outcome: SyncOutcome;
        try {
          outcome = await syncOp(op);
        } catch {
          outcome = "keep"; // falha de rede: continua na fila
        }
        if (outcome === "keep") { kept += 1; continue; }
        await removeOfflineOp(op.id);
        if (outcome === "done") done += 1;
        else conflicts.push(op.leadName || "lead");
      }
    } finally {
      syncingRef.current = false;
    }
    await refreshPending();
    const parts: string[] = [];
    if (done) parts.push(`${done} pendência${done === 1 ? "" : "s"} sincronizada${done === 1 ? "" : "s"}.`);
    if (conflicts.length) {
      parts.push(`O servidor já tinha mudado ${conflicts.join(", ")} — valeu o que estava no servidor, a alteração offline foi descartada.`);
    }
    if (kept) parts.push(`${kept} pendência${kept === 1 ? " continua" : "s continuam"} na fila (sem conexão com o servidor).`);
    const message = parts.length ? parts.join(" ") : null;
    if (message) showToast(message);
    if (done || conflicts.length) router.refresh();
    return message;
  }, [accountId, refreshPending, router, showToast]);

  /* Conta atual: troca de conta limpa snapshot/cache da anterior
   * (a fila dela fica dormente, não é apagada nem sincronizada). */
  useEffect(() => {
    let previous: string | null = null;
    try { previous = localStorage.getItem(OFFLINE_ACCOUNT_KEY); } catch { /* sem storage */ }
    if (previous && previous !== accountId) {
      void clearOfflineSnapshot(previous);
      void clearOfflinePageCache();
    }
    try { localStorage.setItem(OFFLINE_ACCOUNT_KEY, accountId); } catch { /* segue */ }
  }, [accountId]);

  /* Snapshot dos leads já vistos (só com internet e termos aceitos:
   * offline a tela já veio do salvo, não fingir dado novo). */
  useEffect(() => {
    if (!termsAccepted || !navigator.onLine) return;
    void saveOfflineSnapshot(accountId, {
      leads: snapshotLeads, recommendations: snapshotRecommendations,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, termsAccepted, JSON.stringify(snapshotLeads)]);

  useEffect(() => {
    setOnline(navigator.onLine);
    void refreshPending();
    if (navigator.onLine) void sync();
    /* Voltou a conexão: a pílula some e sempre há confirmação breve —
     * o toast da sincronização quando havia pendências, ou um aviso
     * curto quando a fila já estava vazia. */
    const onOnline = () => {
      setOnline(true);
      void sync().then((message) => {
        if (!message) showToast("Conexão de volta.");
      });
    };
    const onOffline = () => setOnline(false);
    const onQueue = () => { void refreshPending(); };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener(OFFLINE_QUEUE_EVENT, onQueue);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener(OFFLINE_QUEUE_EVENT, onQueue);
    };
  }, [refreshPending, showToast, sync]);

  /* WhatsApp exige internet: offline, barra com aviso claro em vez de
   * abrir uma aba morta. */
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (navigator.onLine) return;
      const anchor = (event.target as HTMLElement | null)?.closest?.("a[href]");
      const href = anchor?.getAttribute("href") || "";
      if (/wa\.me|api\.whatsapp\.com|web\.whatsapp\.com/.test(href)) {
        event.preventDefault();
        event.stopPropagation();
        showToast("WhatsApp precisa de internet. Sem conexão, a conversa não abre — suas pendências ficam na fila e sincronizam quando voltar.");
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [showToast]);

  return (
    <>
      {!online && (
        <div className="offline-pill" role="status">
          <WifiOffIcon />
          <span>offline · mostrando dados salvos{pending ? ` · ${pending} pendência${pending === 1 ? "" : "s"}` : ""}</span>
        </div>
      )}
      {online && pending > 0 && (
        <div className="offline-pill pending" role="status">
          <span>{pending} pendência{pending === 1 ? "" : "s"} para sincronizar</span>
          <button type="button" onClick={() => void sync()}>Sincronizar</button>
        </div>
      )}
      {toast && <div className="offline-toast" role="status">{toast}</div>}
    </>
  );
}
