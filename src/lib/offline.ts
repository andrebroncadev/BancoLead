/**
 * Offline do BancoLead: snapshot local por conta + fila de pendências
 * (IndexedDB, neste aparelho).
 *
 * Fila: só entram chavinha do bot (grava estado, nunca dispara mensagem),
 * finalizar/reabrir pedido e edição simples de lead/características.
 * Id determinístico por conta+tipo+lead: repetir a mesma ação offline
 * atualiza a pendência existente, nunca duplica. A base (valor que estava
 * na tela) fica guardada para detectar conflito na sincronização — se o
 * servidor mudou no meio, o servidor vence e a pendência é descartada
 * com aviso. Fila de outra conta fica dormente: só sincroniza quando
 * aquela conta entrar de novo neste aparelho.
 *
 * Snapshot: o download pós-login grava o conjunto COMPLETO de leads
 * visíveis da conta (complete=true substitui o conjunto, refletindo
 * exclusões) e só depois de verificar a leitura de volta é que a tela
 * diz "pronto para usar offline". Gravação parcial (ex.: só botState)
 * mescla e nunca apaga o que já estava salvo — falha de rede/refresh
 * offline jamais limpa o snapshot. Independe dos termos de uso: quem
 * entrou online baixa os dados, aceite pendente ou não.
 */
export type OfflineOpType = "bot" | "finished" | "edit" | "features";

export type OfflineOp = {
  id: string;
  accountId: string;
  type: OfflineOpType;
  leadId: string;
  leadName: string;
  /** Valor desejado (payload da server action). */
  payload: Record<string, unknown>;
  /** Valor que estava na tela quando a ação foi feita (detectar conflito). */
  base: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
};

export type OfflineSnapshot = {
  accountId: string;
  updatedAt: string;
  leads: unknown[];
  recommendations?: unknown[];
  botState?: Record<string, boolean>;
};

export const OFFLINE_QUEUE_EVENT = "bl-offline-queue";
export const OFFLINE_ACCOUNT_KEY = "bl-offline-account";
/** Caches do service worker com nome ESTÁVEL (sem versão): trocar a
 * versão do SW não pode apagar páginas/assets já baixados. O sw.js usa
 * os mesmos nomes e migra caches antigos versionados para cá. */
export const OFFLINE_PAGES_CACHE = "bancolead-pages";
export const OFFLINE_ASSETS_CACHE = "bancolead-assets";

const DB_NAME = "bancolead-offline";
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("sem IndexedDB")); return; }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains("queue")) db.createObjectStore("queue", { keyPath: "id" });
      if (!db.objectStoreNames.contains("snapshot")) db.createObjectStore("snapshot", { keyPath: "accountId" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("IndexedDB indisponível"));
  });
}

function tx<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then((db) => new Promise<T>((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const req = run(transaction.objectStore(store));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("falha no IndexedDB"));
    transaction.oncomplete = () => db.close();
    transaction.onerror = () => { db.close(); reject(transaction.error || new Error("falha no IndexedDB")); };
  }));
}

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function emitQueueChange() {
  try { window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_EVENT)); } catch { /* sem janela */ }
}

/* Escrita serializada: snapshot e fila são read-modify-write; sem fila
 * interna, duas gravações simultâneas (download completo × botState da
 * lista) podiam se atropelar e uma ressuscitar dado velho por cima da
 * outra. */
let writeChain: Promise<unknown> = Promise.resolve();
function serialize<T>(run: () => Promise<T>): Promise<T> {
  const next = writeChain.then(run, run);
  writeChain = next.catch(() => undefined);
  return next;
}

/** Enfileira (ou atualiza) uma pendência. Se o desejado voltou a ser a
 * base original, a pendência some — nada a sincronizar. */
export async function enqueueOfflineOp(op: Omit<OfflineOp, "id" | "createdAt" | "updatedAt">): Promise<void> {
  return serialize(async () => {
    const id = `${op.accountId}:${op.type}:${op.leadId}`;
    const existing = await tx<OfflineOp | undefined>("queue", "readonly", (s) => s.get(id)).catch(() => undefined);
    const base = existing?.base ?? op.base;
    // Features carrega profileId no payload (não é valor editado):
    // a comparação com a base é só pelos campos, senão "voltar ao
    // original" nunca apagaria a pendência.
    const comparable = (value: Record<string, unknown>) =>
      ("fields" in value ? { fields: value.fields } : value);
    if (sameJson(comparable(op.payload), comparable(base))) {
      await tx("queue", "readwrite", (s) => s.delete(id)).catch(() => undefined);
      emitQueueChange();
      return;
    }
    const now = new Date().toISOString();
    const record: OfflineOp = {
      ...op, id, base,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await tx("queue", "readwrite", (s) => s.put(record));
    emitQueueChange();
  });
}

export async function listOfflineOps(accountId: string): Promise<OfflineOp[]> {
  const all = await tx<OfflineOp[]>("queue", "readonly", (s) => s.getAll()).catch(() => [] as OfflineOp[]);
  return all
    .filter((op) => op.accountId === accountId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function removeOfflineOp(id: string): Promise<void> {
  return serialize(async () => {
    await tx("queue", "readwrite", (s) => s.delete(id)).catch(() => undefined);
    emitQueueChange();
  });
}

/**
 * Grava o snapshot da conta e devolve o que ficou gravado (para o
 * chamador verificar a leitura de volta).
 * - complete=true: `leads` é o conjunto inteiro visível da conta e
 *   substitui o anterior (lead excluído no servidor some do aparelho);
 *   recommendations/botState só substituem se vierem junto — omitidos,
 *   os salvos anteriores são preservados.
 * - complete ausente/false: mescla por id e preserva o resto. É o
 *   caminho das gravações parciais (botState) e de qualquer refresh
 *   duvidoso: nunca encolhe nem apaga o snapshot existente.
 */
export async function saveOfflineSnapshot(
  accountId: string,
  partial: { leads?: unknown[]; recommendations?: unknown[]; botState?: Record<string, boolean>; complete?: boolean },
): Promise<OfflineSnapshot> {
  return serialize(async () => {
    const existing = await getOfflineSnapshot(accountId).catch(() => null);
    let leads: unknown[];
    if (partial.complete && partial.leads) {
      leads = partial.leads;
    } else {
      const byId = new Map<string, unknown>();
      for (const lead of existing?.leads ?? []) {
        const id = (lead as { id?: unknown })?.id;
        if (typeof id === "string") byId.set(id, lead);
      }
      for (const lead of partial.leads ?? []) {
        const id = (lead as { id?: unknown })?.id;
        if (typeof id === "string") byId.set(id, lead);
      }
      leads = [...byId.values()];
    }
    const snapshot: OfflineSnapshot = {
      accountId,
      updatedAt: partial.leads ? new Date().toISOString() : existing?.updatedAt ?? new Date().toISOString(),
      leads,
      recommendations: partial.recommendations && (partial.complete || partial.recommendations.length)
        ? partial.recommendations
        : existing?.recommendations,
      botState: partial.botState
        ? (partial.complete ? partial.botState : { ...(existing?.botState ?? {}), ...partial.botState })
        : existing?.botState,
    };
    await tx("snapshot", "readwrite", (s) => s.put(snapshot));
    return snapshot;
  });
}

export async function getOfflineSnapshot(accountId: string): Promise<OfflineSnapshot | null> {
  const snap = await tx<OfflineSnapshot | undefined>("snapshot", "readonly", (s) => s.get(accountId)).catch(() => undefined);
  return snap ?? null;
}

export async function clearOfflineSnapshot(accountId: string): Promise<void> {
  return serialize(async () => {
    await tx("snapshot", "readwrite", (s) => s.delete(accountId)).catch(() => undefined);
  });
}

/** Limpa o cache de páginas do service worker (HTML com dados da conta).
 * Assets estáticos ficam — não têm dado de cliente. */
export async function clearOfflinePageCache(): Promise<void> {
  try {
    const registration = await navigator.serviceWorker?.getRegistration();
    (registration?.active || navigator.serviceWorker?.controller)?.postMessage({ type: "CLEAR_PAGES" });
  } catch { /* sem SW */ }
  try {
    if (typeof caches !== "undefined") {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k === OFFLINE_PAGES_CACHE || k.endsWith("-pages")).map((k) => caches.delete(k)),
      );
    }
  } catch { /* sem Cache API */ }
}
