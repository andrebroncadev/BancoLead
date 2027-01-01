/* Card do lead em texto puro para WhatsApp (botão "Enviar lead",
 * Andre, 01/01/2027): linhas com negrito de WhatsApp (*asterisco*),
 * nunca parágrafo único. Nome do imóvel é apelido interno +
 * proprietário, com link do anúncio e link/número do proprietário;
 * data e quantidade de pessoas do lead. Campo faltante omite a
 * linha; sem telefone/contato do lead. Geração isolada do modal
 * para o formato ficar travado em teste
 * (tests/enviar-lead-texto.test.mjs). */

import { anuncioUrl, formatDateBR, whatsappUrl } from "./consulta";

export type EnviarLeadDados = {
  nome: string;
  checkin: string | null;
  checkout: string | null;
  pessoas: number | null;
  adultos: number | null;
  criancas: number | null;
  orcamento: string | null;
};

export type EnviarLeadImovelTexto = {
  id: string;
  codigo: string | null;
  titulo: string;
  apelido: string | null;
  proprietario: string | null;
  proprietarioWhatsapp: string | null;
};

function noites(checkin: string | null, checkout: string | null): number | null {
  if (!checkin || !checkout) return null;
  const inicio = Date.parse(checkin.slice(0, 10) + "T00:00:00Z");
  const fim = Date.parse(checkout.slice(0, 10) + "T00:00:00Z");
  if (Number.isNaN(inicio) || Number.isNaN(fim) || fim <= inicio) return null;
  return Math.round((fim - inicio) / 86400000);
}

/** Apelido interno + proprietário; sem apelido, título; sem
 * proprietário cadastrado, só o nome do imóvel. */
export function nomeImovelEnviarLead(imovel: EnviarLeadImovelTexto): string {
  const base = imovel.apelido || imovel.titulo;
  return imovel.proprietario ? `${base} — ${imovel.proprietario}` : base;
}

/** Rótulo do item na lista de seleção do modal (recomendados e
 * "Todos"): código + apelido interno — proprietário, mesma regra
 * do card; sem apelido usa o título, sem proprietário omite o nome.
 * Nunca o título público quando há apelido cadastrado. */
export function rotuloItemEnviarLead(imovel: EnviarLeadImovelTexto): string {
  const nome = nomeImovelEnviarLead(imovel);
  return imovel.codigo ? `Cód. ${imovel.codigo} · ${nome}` : nome;
}

/** Card em texto puro, negrito de WhatsApp com *asterisco*. */
export function textoEnviarLead(lead: EnviarLeadDados, imovel: EnviarLeadImovelTexto | null): string {
  const linhas: string[] = ["*Lead — locação de temporada*", ""];
  linhas.push(`*Cliente:* ${lead.nome}`);
  const de = formatDateBR(lead.checkin);
  const ate = formatDateBR(lead.checkout);
  if (de || ate) {
    const n = noites(lead.checkin, lead.checkout);
    const periodo = de && ate ? `${de} a ${ate}` : de ? `a partir de ${de}` : `até ${ate}`;
    linhas.push(`*Período:* ${periodo}${n ? ` · ${n} noite${n === 1 ? "" : "s"}` : ""}`);
  }
  if (lead.pessoas != null) {
    const detalhe = lead.adultos != null
      ? ` (${lead.adultos} adulto${lead.adultos === 1 ? "" : "s"}${lead.criancas ? ` + ${lead.criancas} criança${lead.criancas === 1 ? "" : "s"}` : ""})`
      : "";
    linhas.push(`*Pessoas:* ${lead.pessoas} pessoa${lead.pessoas === 1 ? "" : "s"}${detalhe}`);
  }
  if (lead.orcamento) linhas.push(`*Orçamento:* ${lead.orcamento}`);
  if (imovel) {
    linhas.push("", `*Imóvel:* ${nomeImovelEnviarLead(imovel)}${imovel.codigo ? ` (cód. ${imovel.codigo})` : ""}`);
    linhas.push(`*Anúncio:* ${anuncioUrl(imovel.id)}`);
    const waProprietario = whatsappUrl(imovel.proprietarioWhatsapp);
    /* Nome e link do proprietário: cada um entra se estiver
     * cadastrado; com os dois, "Nome — https://wa.me/...". */
    const proprietarioPartes = [imovel.proprietario, waProprietario].filter(Boolean);
    if (proprietarioPartes.length) {
      linhas.push(`*Proprietário:* ${proprietarioPartes.join(" — ")}`);
    }
  }
  linhas.push("", "Você tem disponibilidade nesse período?");
  return linhas.join("\n");
}
