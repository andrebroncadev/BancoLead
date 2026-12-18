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

/** Enfileira (ou atualiza) uma pendência. Se o desejado voltou a ser a
 * base original, a pendência some — nada a sincronizar. */
export async function enqueueOfflineOp(op: Omit<OfflineOp, "id" | "createdAt" | "updatedAt">): Promise<void> {
  const id = `${op.accountId}:${op.type}:${op.leadId}`;
  const existing = await tx<OfflineOp | undefined>("queue", "readonly", (s) => s.get(id)).catch(() => undefined);
  const base = existing?.base ?? op.base;
  if (sameJson(op.payload, base)) {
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
}

export async function listOfflineOps(accountId: string): Promise<OfflineOp[]> {
  const all = await tx<OfflineOp[]>("queue", "readonly", (s) => s.getAll()).catch(() => [] as OfflineOp[]);
  return all
    .filter((op) => op.accountId === accountId)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function removeOfflineOp(id: string): Promise<void> {
  await tx("queue", "readwrite", (s) => s.delete(id)).catch(() => undefined);
  emitQueueChange();
}

/** Snapshot dos leads já vistos, por conta. Mescla por id do lead e
 * preserva botState/recomendações já salvos quando não vêm novos. */
export async function saveOfflineSnapshot(
  accountId: string,
  partial: { leads?: unknown[]; recommendations?: unknown[]; botState?: Record<string, boolean> },
): Promise<void> {
  const existing = await getOfflineSnapshot(accountId).catch(() => null);
  const byId = new Map<string, unknown>();
  for (const lead of existing?.leads ?? []) {
    const id = (lead as { id?: unknown })?.id;
    if (typeof id === "string") byId.set(id, lead);
  }
  for (const lead of partial.leads ?? []) {
    const id = (lead as { id?: unknown })?.id;
    if (typeof id === "string") byId.set(id, lead);
  }
  const snapshot: OfflineSnapshot = {
    accountId,
    updatedAt: partial.leads ? new Date().toISOString() : existing?.updatedAt ?? new Date().toISOString(),
    leads: [...byId.values()],
    recommendations: partial.recommendations ?? existing?.recommendations,
    botState: partial.botState ? { ...(existing?.botState ?? {}), ...partial.botState } : existing?.botState,
  };
  await tx("snapshot", "readwrite", (s) => s.put(snapshot)).catch(() => undefined);
}

export async function getOfflineSnapshot(accountId: string): Promise<OfflineSnapshot | null> {
  const snap = await tx<OfflineSnapshot | undefined>("snapshot", "readonly", (s) => s.get(accountId)).catch(() => undefined);
  return snap ?? null;
}

export async function clearOfflineSnapshot(accountId: string): Promise<void> {
  await tx("snapshot", "readwrite", (s) => s.delete(accountId)).catch(() => undefined);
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
      await Promise.all(keys.filter((k) => k.endsWith("-pages")).map((k) => caches.delete(k)));
    }
  } catch { /* sem Cache API */ }
}
