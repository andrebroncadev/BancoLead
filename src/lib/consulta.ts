/**
 * Helpers da tela de consulta do BancoLead.
 * O robô cadastra e qualifica o lead no WhatsApp; aqui só formatamos
 * o resumo para o Andre olhar e tocar para conversar/fechar.
 */

export const brl = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/** Link público do anúncio no BancoImob, sem ?v= (preview do WhatsApp). */
export function anuncioUrl(propertyId: string): string {
  return `https://bancoimob-bronca.vercel.app/imovel/${encodeURIComponent(propertyId)}`;
}

/**
 * wa.me com DDI. Aceita telefone salvo com ou sem DDI/formatação:
 * 10–11 dígitos (DDD + número) ganham o 55; já com 55, mantém.
 * Sem telefone utilizável, retorna null (sem botão).
 */
export function whatsappUrl(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length === 10 || digits.length === 11) return `https://wa.me/55${digits}`;
  if ((digits.length === 12 || digits.length === 13) && digits.startsWith("55")) return `https://wa.me/${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return `https://wa.me/${digits}`;
  return null;
}

/** "2026-12-27" -> "27/12/2026"; entrada inesperada volta como veio. */
export function formatDateBR(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/** "27/12 a 04/01" quando há as duas datas; senão o que houver. */
export function formatPeriodBR(checkin: string | null, checkout: string | null): string | null {
  const short = (value: string | null) => {
    const full = formatDateBR(value);
    return full ? full.slice(0, 5) : null;
  };
  const from = short(checkin);
  const to = short(checkout);
  if (from && to) return `${from} a ${to}`;
  if (from) return `a partir de ${from}`;
  if (to) return `até ${to}`;
  return null;
}

export type OrcamentoTipo = "diaria" | "total" | "pacote" | null;

/** Orçamento sempre com o tipo: diária nunca vira total e vice-versa. */
export function budgetLabel(
  valor: number | null | undefined,
  tipo: OrcamentoTipo,
  fallbackMax?: number | null,
): string | null {
  if (valor != null && tipo === "diaria") return `${brl(valor)} por diária`;
  if (valor != null && tipo === "pacote") return `${brl(valor)} no pacote`;
  if (valor != null && tipo === "total") return `${brl(valor)} no total`;
  if (valor != null) return brl(valor);
  if (fallbackMax != null) return `até ${brl(fallbackMax)}`;
  return null;
}

/** Rótulo do preço do imóvel vindo do catálogo (mare_precos_imovel). */
export function priceLabel(
  price: { tipo: string; valor: number; data_inicio: string | null; data_fim: string | null } | null,
): string | null {
  if (!price || !Number.isFinite(price.valor)) return null;
  const periodo = formatPeriodBR(price.data_inicio, price.data_fim);
  if (price.tipo === "diaria") return `${brl(price.valor)} / diária`;
  if (price.tipo === "pacote") return `${brl(price.valor)} pacote${periodo ? ` (${periodo})` : ""}`;
  if (price.tipo === "total") return `${brl(price.valor)} total${periodo ? ` (${periodo})` : ""}`;
  return `${brl(price.valor)} (${price.tipo})`;
}

/** O reasoning do robô termina com "Anúncio: <url>"; o link já é botão no card. */
export function stripAnnouncementLink(reasoning: string): string {
  return reasoning.replace(/\s*Anúncio:\s*https?:\/\/\S+\s*$/, "").trim();
}

/** "agora", "há 2 h", "ontem", "há 3 dias" ou a data — para a lista de consulta. */
export function relativeActivity(value: string | null | undefined, now = Date.now()): string | null {
  if (!value) return null;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return null;
  const diffMs = now - time;
  if (diffMs < 0) return formatDateBR(value.slice(0, 10));
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 2) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "ontem";
  if (days < 30) return `há ${days} dias`;
  return formatDateBR(value.slice(0, 10));
}

const activityTime = (value: string | null | undefined) => {
  if (!value) return 0;
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
};

/**
 * Ordem da consulta: atividade mais recente primeiro (lead que o robô
 * acabou de qualificar/atualizar no topo); em empate, o mais qualificado.
 */
export function sortForConsultation<T extends { lastActivityAt: string | null; qualifiedFields: number }>(
  items: T[],
): T[] {
  return [...items].sort(
    (a, b) =>
      activityTime(b.lastActivityAt) - activityTime(a.lastActivityAt) ||
      b.qualifiedFields - a.qualifiedFields,
  );
}

/** Quantos campos da qualificação já foram informados (desempate da ordem). */
export function countQualifiedFields(fields: {
  checkin: string | null;
  checkout: string | null;
  guests: number | null;
  budgetValor: number | null;
  locations: string[];
  bedrooms: number | null;
}): number {
  return [
    fields.checkin && fields.checkout,
    fields.guests != null,
    fields.budgetValor != null,
    fields.locations.length > 0,
    fields.bedrooms != null,
  ].filter(Boolean).length;
}

/**
 * Qualificado = tem o necessário para buscar o imóvel certo:
 * período completo, quantidade de pessoas e orçamento.
 * O que faltar volta em português, para a pasta "A qualificar"
 * e para a aba Pendências dizerem o que perguntar.
 */
export function missingQualification(fields: {
  checkin: string | null;
  checkout: string | null;
  guests: number | null;
  budgetValor: number | null;
}): string[] {
  const missing: string[] = [];
  if (!fields.checkin || !fields.checkout) missing.push("período (entrada e saída)");
  if (fields.guests == null) missing.push("quantidade de pessoas");
  if (fields.budgetValor == null) missing.push("orçamento");
  return missing;
}
