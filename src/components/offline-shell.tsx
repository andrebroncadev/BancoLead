"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  getBotActive, getBotStatesVerified, getLeadSyncState, setBotActive,
  setLeadFinished, updateLead, updateLeadCharacteristics,
} from "@/app/actions";
import {
  OFFLINE_ACCOUNT_KEY, OFFLINE_ASSETS_CACHE, OFFLINE_PAGES_CACHE,
  OFFLINE_QUEUE_EVENT, clearOfflinePageCache, clearOfflineSnapshot,
  getOfflineSnapshot, listOfflineOps, removeOfflineOp, saveOfflineSnapshot,
  type OfflineOp,
} from "@/lib/offline";
import { DADOS_CONTRATUAIS_CAMPOS, normalizeDadosContratuais } from "@/lib/dados-contratuais";

/**
 * Casca offline da área logada:
 * - após o login online, baixa e VERIFICA o pacote offline inteiro:
 *   todos os leads visíveis da conta (dados completos), recomendações,
 *   chavinhas do bot, as telas principais (leads/finalizados/treino/
 *   login) e os JS/CSS/capas delas — com progresso discreto e aviso
 *   honesto se algo não baixou. Independe dos termos de uso.
 *   (Antes o snapshot só gravava com termos aceitos e o HTML da tela
 *   de leads nunca entrava no cache, porque o login navega sem
 *   recarregar: offline não abria nada.)
 * - mostra a pílula "offline · mostrando dados salvos" + pendências;
 * - sincroniza a fila da conta atual ao voltar a conexão (fila de outra
 *   conta fica dormente), com toast do resultado;
 * - conflito: servidor vence, pendência descartada com aviso;
 * - falha de rede: pendência continua na fila e o snapshot salvo
 *   nunca é apagado por refresh que falhou;
 * - troca de conta limpa o snapshot/cache da conta anterior;
 * - navegação offline entre telas é por documento (cache de páginas),
 *   não por RSC; WhatsApp/Bot (todas)/Treino/IA/login novo exigem
 *   internet, com aviso.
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
  if (normText(a.name) !== normText(b.name)
    || normPhone(a.phone) !== normPhone(b.phone)
    || normText(a.email).toLowerCase() !== normText(b.email).toLowerCase()
    || normText(a.notes) !== normText(b.notes)) return false;
  /* Operação antiga sem dados contratuais não compara nem apaga. */
  if (!b.dadosContratuais) return true;
  const da = normalizeDadosContratuais(a.dadosContratuais);
  const db = normalizeDadosContratuais(b.dadosContratuais);
  return DADOS_CONTRATUAIS_CAMPOS.every(({ key }) => da[key] === db[key]);
}

function featuresEquals(a: Record<string, unknown>, b: Record<string, unknown>) {
  const loc = (v: unknown) => normText(v).split(",").map((x) => x.trim()).filter(Boolean).join(", ");
  return loc(a.locations) === loc(b.locations)
    && normNum(a.guests) === normNum(b.guests)
    && (b.adultos == null || normNum(a.adultos) === normNum(b.adultos))
    && (b.criancas == null || Number(a.criancas) === Number(b.criancas))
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

/** Telas principais baixadas para abrir offline (documento + assets). */
const DEFAULT_SHELL_PATHS = ["/", "/?view=dashboard", "/login"];

type SnapshotLead = {
  id?: unknown; phone?: unknown; finished?: unknown;
  whatsapp?: { phone?: unknown } | null;
};

const leadPhone = (lead: SnapshotLead) =>
  normPhone(lead.phone) || normPhone(lead.whatsapp?.phone);

/** Telefone completo no mesmo critério do servidor (chavinha). */
function botPhoneOf(raw: string): string {
  let phone = raw.replace(/\D/g, "");
  if (phone.length === 10 || phone.length === 11) phone = "55" + phone;
  return /^55[1-9][0-9](9[0-9]{8}|[2-5][0-9]{7})$/.test(phone) ? phone : "";
}

/** JS/CSS/ícones que uma tela referencia (mesma leitura do sw.js). */
function assetUrlsFromHtml(html: string): string[] {
  const urls = new Set<string>();
  const patterns = [
    /(?:src|href)="(\/_next\/static\/[^"]+)"/g,
    /\/_next\/static\/[A-Za-z0-9_/.\-]+\.(?:js|css|woff2?)/g,
    /"(static\/chunks\/[A-Za-z0-9_/.\-]+\.(?:js|css))"/g,
    /(?:src|href)="(\/(?:favicon[^"]*|icon-[^"]*|apple-touch-icon\.png|manifest\.webmanifest))"/g,
  ];
  for (const pattern of patterns) {
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(html)) !== null) {
      const raw = match[1] || match[0];
      urls.add(raw.startsWith("/") ? raw : "/_next/" + raw);
    }
  }
  return [...urls];
}

const hashText = (text: string) => {
  let h = 5381;
  for (let i = 0; i < text.length; i += 1) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return String(h >>> 0);
};

/* Ícones idênticos aos do BancoImob (sync do BL = sync do BI,
 * Andre 2026-12-27): mesmos desenhos, 16px, sem emoji. */
function WifiOffIcon() {
  return (
    <svg className="offline-ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M2.5 9a15 15 0 0 1 5.2-3.4M12 4.6c3.4 0 6.7 1.4 9.5 4.4M5.6 12.8a10.5 10.5 0 0 1 3-1.9M12 10.2c2.4 0 4.7 1 6.4 2.6M8.9 16.2a5.5 5.5 0 0 1 3.1-1.1c1.2 0 2.3.4 3.1 1.1" />
      <circle cx="12" cy="19.4" r="1.15" fill="currentColor" stroke="none" />
      <line x1="3" y1="3" x2="21" y2="21" />
    </svg>
  );
}

function WifiOnIcon() {
  return (
    <svg className="offline-ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M2.5 9a15 15 0 0 1 19 0M5.6 12.8a10.5 10.5 0 0 1 12.8 0M8.9 16.2a5.5 5.5 0 0 1 6.2 0" />
      <circle cx="12" cy="19.4" r="1.15" fill="currentColor" stroke="none" />
    </svg>
  );
}
function RefreshIcon() {
  return (
    <svg className="offline-ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12a9 9 0 1 1-2.6-6.4" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}
function CheckIcon() {
  return (
    <svg className="offline-ico" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12.5 9.5 18 20 6.5" />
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
      ...(desired.dadosContratuais ? { dadosContratuais: normalizeDadosContratuais(desired.dadosContratuais) } : {}),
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
    ...(desired.adultos != null && desired.criancas != null
      ? { adultos: Number(desired.adultos), criancas: Number(desired.criancas) } : {}),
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

type DownloadState = {
  phase: "idle" | "downloading" | "ready" | "incomplete";
  done: number;
  total: number;
  leads: number;
};

export function OfflineShell({
  accountId, snapshotLeads, snapshotRecommendations, snapshotComplete = true,
  shellPaths = DEFAULT_SHELL_PATHS, snapshotSkip = false,
}: {
  accountId: string;
  snapshotLeads: unknown[];
  snapshotRecommendations: unknown[];
  /** Tela sem snapshot (Treino/Dashboard/Pendências): pílula e fila
   * seguem, mas nada baixa nem sobrescreve o snapshot salvo. */
  snapshotSkip?: boolean;
  /** false quando alguma consulta do servidor falhou: o que veio pode
   * estar parcial, então mescla sem apagar o salvo e não diz "pronto". */
  snapshotComplete?: boolean;
  shellPaths?: string[];
}) {
  const router = useRouter();
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [toast, setToast] = useState("");
  const [download, setDownload] = useState<DownloadState>({ phase: "idle", done: 0, total: 0, leads: 0 });
  /* Aviso de download incompleto é discreto e breve (Andre 28/12):
   * só o ícone, some sozinho em 4s; tocar tenta de novo. */
  const [incompleteVisible, setIncompleteVisible] = useState(false);
  useEffect(() => {
    if (download.phase !== "incomplete") { setIncompleteVisible(false); return; }
    setIncompleteVisible(true);
    const timer = window.setTimeout(() => setIncompleteVisible(false), 4000);
    return () => window.clearTimeout(timer);
  }, [download.phase]);
  const syncingRef = useRef(false);
  const toastTimerRef = useRef<number | undefined>(undefined);
  const downloadRunRef = useRef(0);
  const accountClearRef = useRef<Promise<void>>(Promise.resolve());
  const downloadKeyRef = useRef("");
  const downloadPhaseRef = useRef<DownloadState["phase"]>("idle");
  downloadPhaseRef.current = download.phase;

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
      // O download da conta nova espera esta limpeza: senão ela podia
      // apagar as telas recém-baixadas depois da verificação.
      accountClearRef.current = Promise.all([
        clearOfflineSnapshot(previous), clearOfflinePageCache(),
      ]).then(() => undefined).catch(() => undefined);
    }
    try { localStorage.setItem(OFFLINE_ACCOUNT_KEY, accountId); } catch { /* segue */ }
  }, [accountId]);

  /* Download offline proativo e verificado (pós-login, com internet,
   * independente dos termos): chavinhas → snapshot completo no
   * IndexedDB (lido de volta e conferido lead a lead) → telas
   * principais + JS/CSS + capas no cache (conferidos um a um). Só
   * diz "pronto" se tudo conferiu; se algo falhou, avisa e oferece
   * tentar de novo, sem apagar o que já estava salvo. Atualizações
   * seguintes na mesma sessão (refresh/edição online) rodam quietas. */
  const leadsJson = JSON.stringify(snapshotLeads);
  const recommendationsJson = JSON.stringify(snapshotRecommendations);
  const shellPathsKey = shellPaths.join(",");
  const downloadKey = `${accountId}:${hashText(leadsJson + recommendationsJson)}:${snapshotComplete ? "c" : "p"}:${shellPathsKey}`;

  const runDownload = useCallback(async (quiet: boolean) => {
    if (!accountId || !navigator.onLine) return;
    const run = ++downloadRunRef.current;
    const leads = snapshotLeads as SnapshotLead[];
    let done = 0;
    let total = 2 + shellPaths.length;
    let ok = snapshotComplete;
    const progress = () => {
      if (downloadRunRef.current === run && !quiet) {
        setDownload({ phase: "downloading", done, total, leads: leads.length });
      }
    };
    progress();
    try {
      await accountClearRef.current;
      // 1) Chavinhas de todos os leads visíveis, lidas do servidor.
      const phones = leads.map((lead) => leadPhone(lead)).filter(Boolean);
      const bot = await getBotStatesVerified(phones).catch(() => ({ ok: false, states: {} as Record<string, boolean> }));
      let botState: Record<string, boolean> | undefined;
      if (bot.ok) {
        botState = {};
        for (const lead of leads) {
          const id = typeof lead.id === "string" ? lead.id : "";
          if (!id) continue;
          const phone = botPhoneOf(leadPhone(lead));
          botState[id] = !!phone && lead.finished !== true && bot.states[phone] === true;
        }
      } else {
        ok = false; // ponte fora: preserva chavinhas já salvas, não chuta
      }
      done += 1; progress();

      // 2) Snapshot completo por conta + verificação da leitura.
      await saveOfflineSnapshot(accountId, {
        leads: snapshotLeads,
        recommendations: snapshotRecommendations,
        botState,
        complete: snapshotComplete,
      });
      const saved = await getOfflineSnapshot(accountId);
      const savedIds = new Set(
        (saved?.leads ?? []).map((lead) => (lead as SnapshotLead)?.id).filter((id) => typeof id === "string"),
      );
      const leadsVerified = !!saved
        && leads.every((lead) => typeof lead.id !== "string" || savedIds.has(lead.id))
        && (!snapshotComplete || (saved?.leads.length ?? -1) === leads.length)
        && (saved?.recommendations?.length ?? -1) === snapshotRecommendations.length
        && (!botState || Object.keys(saved?.botState ?? {}).length >= Object.keys(botState).length);
      if (!leadsVerified) ok = false;
      done += 1; progress();

      // 3) Telas principais + JS/CSS + capas, conferidos no cache.
      if (typeof caches === "undefined") {
        ok = false;
      } else {
        const pagesCache = await caches.open(OFFLINE_PAGES_CACHE);
        const assetsCache = await caches.open(OFFLINE_ASSETS_CACHE);
        // Fallback editável + manifest/ícones também entram no pacote,
        // mesmo se o precache de instalação do SW tiver falhado.
        const assetUrls = new Set<string>([
          "/offline.html", "/manifest.webmanifest", "/favicon.svg",
          "/icon-192.png", "/icon-512.png",
        ]);
        for (const path of shellPaths) {
          try {
            const response = await fetch(path, {
              credentials: "same-origin", cache: "no-store",
              headers: { accept: "text/html" },
            });
            const wanted = new URL(path, window.location.origin).pathname;
            if (!response.ok || new URL(response.url).pathname !== wanted) {
              throw new Error("tela não baixou");
            }
            const html = await response.text();
            await pagesCache.put(path, new Response(html, {
              headers: { "content-type": "text/html; charset=utf-8" },
            }));
            assetUrlsFromHtml(html).forEach((url) => assetUrls.add(url));
            if (!(await pagesCache.match(path))) throw new Error("tela não ficou no cache");
          } catch { ok = false; }
          done += 1; progress();
        }
        total += assetUrls.size; progress();
        for (const url of assetUrls) {
          try {
            if (!(await assetsCache.match(url))) {
              const response = await fetch(url, { credentials: "same-origin" });
              if (!response.ok) throw new Error("asset não baixou");
              await assetsCache.put(url, response.clone());
            }
            if (!(await assetsCache.match(url))) throw new Error("asset não ficou no cache");
          } catch { ok = false; }
          done += 1; progress();
        }
        // Capas das recomendações: tentam baixar, mas capa que o host
        // recusar não invalida o pacote (o dado do lead está salvo).
        const covers = [...new Set(
          (snapshotRecommendations as { property?: { cover?: unknown } }[])
            .map((rec) => rec?.property?.cover)
            .filter((cover): cover is string => typeof cover === "string" && cover.startsWith("http")),
        )];
        total += covers.length; progress();
        for (const url of covers) {
          try {
            if (!(await assetsCache.match(url))) {
              const response = await fetch(url, { mode: "no-cors" });
              await assetsCache.put(url, response);
            }
          } catch { /* capa opcional */ }
          done += 1; progress();
        }
      }
    } catch {
      ok = false;
    }
    if (downloadRunRef.current !== run) return;
    if (ok) {
      try { sessionStorage.setItem(`bl-offline-ready:${accountId}`, downloadKey); } catch { /* segue */ }
      if (quiet) {
        setDownload({ phase: "idle", done: total, total, leads: leads.length });
      } else {
        setDownload({ phase: "ready", done: total, total, leads: leads.length });
        window.setTimeout(() => {
          setDownload((current) => (current.phase === "ready" ? { ...current, phase: "idle" } : current));
        }, 4500);
      }
    } else {
      setDownload({ phase: "incomplete", done, total, leads: leads.length });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, leadsJson, recommendationsJson, shellPathsKey, snapshotComplete, downloadKey]);

  useEffect(() => {
    if (snapshotSkip) return;
    if (!navigator.onLine) return; // offline: vale o já salvo, nada apaga
    if (downloadKeyRef.current === downloadKey) return;
    downloadKeyRef.current = downloadKey;
    let quiet = false;
    try { quiet = !!sessionStorage.getItem(`bl-offline-ready:${accountId}`); } catch { /* mostra */ }
    void runDownload(quiet);
  }, [accountId, downloadKey, runDownload]);

  const retryDownload = useCallback(() => {
    if (!snapshotComplete) { router.refresh(); return; }
    downloadKeyRef.current = downloadKey;
    void runDownload(false);
  }, [downloadKey, router, runDownload, snapshotComplete]);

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
      // Download offline que ficou incompleto tenta de novo sozinho.
      if (downloadPhaseRef.current === "incomplete") retryDownload();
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
  }, [refreshPending, retryDownload, showToast, sync]);

  /* Offline: WhatsApp e links externos exigem internet (aviso claro em
   * vez de aba morta); navegação entre telas do app vai por documento,
   * servida do cache de páginas — o RSC do Next não tem rede para
   * responder e a tela salva é quem abre. */
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (navigator.onLine) return;
      const anchor = (event.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      const href = anchor?.getAttribute("href") || "";
      if (!href) return;
      if (/wa\.me|api\.whatsapp\.com|web\.whatsapp\.com/.test(href)) {
        event.preventDefault();
        event.stopPropagation();
        showToast("WhatsApp precisa de internet. Sem conexão, a conversa não abre — suas pendências ficam na fila e sincronizam quando voltar.");
        return;
      }
      let url: URL;
      try { url = new URL(href, window.location.href); } catch { return; }
      if (url.origin === window.location.origin && (url.pathname === "/" || url.pathname === "/login")) {
        if (anchor?.target === "_blank" || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        event.stopPropagation();
        window.location.href = url.pathname + url.search;
        return;
      }
      if (url.protocol === "http:" || url.protocol === "https:") {
        event.preventDefault();
        event.stopPropagation();
        showToast("Esse link precisa de internet. Sem conexão, você continua nos dados salvos deste aparelho.");
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [showToast]);

  return (
    <>
      {!online && (
        <div className="offline-pill is-offline" role="status">
          <WifiOffIcon />
          <span>offline{pending ? ` · ${pending} pendente${pending === 1 ? "" : "s"}` : ""}</span>
        </div>
      )}
      {online && download.phase === "downloading" && (
        <div className="offline-pill is-syncing" role="status" aria-live="polite">
          <WifiOnIcon />
          <span>baixando leads p/ offline…{download.total ? ` ${Math.min(100, Math.round((download.done / download.total) * 100))}%` : ""}</span>
        </div>
      )}
      {online && download.phase === "ready" && (
        <div className="offline-pill is-synced" role="status" aria-label="offline disponível" title="offline disponível">
          <WifiOnIcon />
          <CheckIcon />
        </div>
      )}
      {online && download.phase === "incomplete" && incompleteVisible && (
        <button type="button" className="offline-pill is-offline" role="status" aria-label="download offline incompleto, tocar tenta de novo" title="download offline incompleto" onClick={retryDownload}>
          <WifiOffIcon />
        </button>
      )}
      {online && download.phase === "idle" && pending > 0 && (
        <div className="offline-pill is-syncing" role="status">
          <RefreshIcon />
          <span>sincronizando {pending}…</span>
          <button type="button" onClick={() => void sync()}>Sincronizar</button>
        </div>
      )}
      {toast && <div className="offline-toast" role="status">{toast}</div>}
    </>
  );
}
