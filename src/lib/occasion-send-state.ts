/* Estado do envio comemorativo pelo celular.
 *
 * Condição do Andre: essa lista NUNCA vai para o BancoLead/banco/
 * servidor. Para o envio sobreviver ao app congelado/fechado, o
 * estado fica guardado só LOCALMENTE no aparelho dele
 * (localStorage), durante o envio, e é apagado ao concluir.
 *
 * Quem já recebeu (ou foi pulado) fica resolvido e nunca reenvia.
 * O sub-lote que estava no ar quando o app caiu é INCERTO: pode
 * ter recebido, então não reenvia automaticamente — fica marcado
 * para conferência no WhatsApp e o envio segue com os demais. */

export type OccasionRecipient = { nome: string; telefone: string; chatId: string; incluidoLista?: boolean; ambiguoLista?: boolean };

export type OccasionSendCounts = {
  sent: number;
  skipped: number;
  failed: number;
  base: number;
};

export type OccasionSendState = {
  v: 1;
  id: string;
  occasionId: string;
  message: string;
  startedAt: string;
  recipients: OccasionRecipient[];
  /** chatIds resolvidos (receberam ou foram pulados): nunca reenviar. */
  doneIds: string[];
  /** chatIds incertos (sub-lote no ar na queda/erro): nunca reenviar sozinho. */
  uncertainIds: string[];
  /** chatIds do sub-lote atualmente no ar. */
  inflightIds: string[];
  /** Falha individual confirmada nesta rodada: fora da fila até a
   * retomada, quando pode ser tentada de novo uma vez. */
  failedIds: string[];
  counts: OccasionSendCounts;
  status: "enviando" | "parado" | "erro";
  lastError?: string;
};

export const OCCASION_SEND_STORAGE_KEY = "bl-occasion-send-v1";

export function newOccasionSendState(
  occasionId: string,
  message: string,
  recipients: OccasionRecipient[],
): OccasionSendState {
  return {
    v: 1,
    id: Math.random().toString(36).slice(2) + Date.now().toString(36),
    occasionId,
    message,
    startedAt: new Date().toISOString(),
    recipients: [...recipients],
    doneIds: [],
    uncertainIds: [],
    inflightIds: [],
    failedIds: [],
    counts: { sent: 0, skipped: 0, failed: 0, base: 0 },
    status: "enviando",
  };
}

export function parseOccasionSendState(raw: string | null): OccasionSendState | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<OccasionSendState>;
    if (data.v !== 1 || !Array.isArray(data.recipients) || !data.recipients.length) return null;
    if (typeof data.message !== "string" || typeof data.occasionId !== "string") return null;
    const recipients = data.recipients.filter(
      (r): r is OccasionRecipient =>
        !!r && typeof r.chatId === "string" && !!r.chatId,
    );
    if (!recipients.length) return null;
    const ids = (value: unknown): string[] =>
      Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [];
    const counts = data.counts || ({} as Partial<OccasionSendCounts>);
    return {
      v: 1,
      id: typeof data.id === "string" ? data.id : "retomado",
      occasionId: data.occasionId,
      message: data.message,
      startedAt: typeof data.startedAt === "string" ? data.startedAt : new Date().toISOString(),
      recipients,
      doneIds: ids(data.doneIds),
      uncertainIds: ids(data.uncertainIds),
      inflightIds: ids(data.inflightIds),
      failedIds: ids(data.failedIds),
      counts: {
        sent: Number(counts.sent) || 0,
        skipped: Number(counts.skipped) || 0,
        failed: Number(counts.failed) || 0,
        base: Number(counts.base) || 0,
      },
      status: data.status === "erro" ? "erro" : data.status === "parado" ? "parado" : "enviando",
      lastError: typeof data.lastError === "string" ? data.lastError : undefined,
    };
  } catch {
    return null;
  }
}

/** Quem ainda falta enviar nesta rodada: fora resolvidos, incertos
 * e falhas confirmadas (estas só voltam na retomada). */
export function remainingRecipients(state: OccasionSendState): OccasionRecipient[] {
  const done = new Set(state.doneIds);
  const uncertain = new Set(state.uncertainIds);
  const failed = new Set(state.failedIds);
  return state.recipients.filter(
    (r) => !done.has(r.chatId) && !uncertain.has(r.chatId) && !failed.has(r.chatId),
  );
}

/** Retomada: falhas confirmadas voltam para a fila uma vez. */
export function resumeOccasionSend(state: OccasionSendState): OccasionSendState {
  return {
    ...state,
    failedIds: [],
    counts: { ...state.counts, failed: 0 },
    status: "enviando",
    lastError: undefined,
  };
}

export function uncertainRecipients(state: OccasionSendState): OccasionRecipient[] {
  const uncertain = new Set(state.uncertainIds);
  return state.recipients.filter((r) => uncertain.has(r.chatId));
}

/** App reabriu (ou envio parou com sub-lote no ar): o que estava no
 * ar vira incerto, nunca reenviado automaticamente. */
export function interruptOccasionSend(state: OccasionSendState): OccasionSendState {
  const uncertain = new Set(state.uncertainIds);
  const done = new Set(state.doneIds);
  state.inflightIds.forEach((id) => {
    if (!done.has(id)) uncertain.add(id);
  });
  return {
    ...state,
    uncertainIds: [...uncertain],
    inflightIds: [],
    status: state.status === "erro" ? "erro" : "parado",
  };
}

export type OccasionSubBatchResult = {
  sent?: number;
  failed?: number;
  skipped?: number;
  baseFallback?: number;
  results?: { chatId?: string; ok: boolean; skipped?: boolean }[];
};

/** Aplica o resultado confirmado de um sub-lote. Sem results por
 * pessoa, ninguém é marcado como resolvido (não dá para saber quem
 * recebeu) — o chamador trata como incerto. */
export function applySubBatchResult(
  state: OccasionSendState,
  batch: OccasionRecipient[],
  result: OccasionSubBatchResult,
): OccasionSendState {
  const done = new Set(state.doneIds);
  const failed = new Set(state.failedIds);
  (result.results || []).forEach((res) => {
    if (!res.chatId) return;
    if (res.ok || res.skipped) {
      done.add(res.chatId);
      failed.delete(res.chatId);
    } else {
      failed.add(res.chatId);
    }
  });
  return {
    ...state,
    doneIds: [...done],
    failedIds: [...failed],
    inflightIds: state.inflightIds.filter((id) => !batch.some((r) => r.chatId === id)),
    counts: {
      sent: state.counts.sent + (result.sent || 0),
      skipped: state.counts.skipped + (result.skipped || 0),
      failed: failed.size,
      base: state.counts.base + (result.baseFallback || 0),
    },
  };
}

export function isOccasionSendComplete(state: OccasionSendState): boolean {
  return remainingRecipients(state).length === 0;
}

/** Modo "Só quem faltou" (Andre 25/12/2026): a exceção é só para
 * os 23 da lista dele que ficaram fora do envio — não para a lista
 * inteira de novo. Devolve o conjunto de desligados ("wa:"+chatId)
 * desse modo: todo mundo que NÃO é da lista desliga, e quem é da
 * lista mas já estava desligado (já recebeu, incerto ou desligado
 * na mão) continua desligado — nunca religa. */
export function offIdsForOnlyMissing(
  recipients: OccasionRecipient[],
  currentOff: ReadonlySet<string>,
): Set<string> {
  const off = new Set<string>();
  recipients.forEach((r) => {
    const id = "wa:" + r.chatId;
    // Ambíguo (nome repetido em 2+ registros, ex.: Ana 2x/Carla 3x)
    // nunca entra automaticamente: nasce desligado e só entra se o
    // Andre ligar o registro certo na mão.
    if (!r.incluidoLista || r.ambiguoLista || currentOff.has(id)) off.add(id);
  });
  return off;
}

/** Selecionáveis únicos do modo: incluídos não ambíguos. É este
 * número que bate com o contador "X de 23" e com o botão. */
export function selectableMissingCount(recipients: OccasionRecipient[]): number {
  return recipients.filter((r) => r.incluidoLista && !r.ambiguoLista).length;
}

/** Quem recebe no modo "Só quem faltou": só incluídos da lista que
 * não estão desligados. Mesmo se um toggle for religado na tela,
 * quem não é da lista não entra no envio desse modo. */
export function onlyMissingRecipients(
  recipients: OccasionRecipient[],
  off: ReadonlySet<string>,
): OccasionRecipient[] {
  return recipients.filter((r) => r.incluidoLista && !off.has("wa:" + r.chatId));
}
