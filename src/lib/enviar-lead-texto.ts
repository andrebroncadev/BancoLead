/* Card do lead em texto puro para WhatsApp (botão "Enviar lead",
 * Andre, 01/01/2027): formato curto e padronizado, sem IA
 * generativa. Só: Nome (desativável), Data, _feriado_ quando o
 * período pega feriado nacional, Quantidade de pessoas, Orçamento
 * (desativável) e Link do anúncio do imóvel selecionado. Rótulos
 * em negrito de WhatsApp (*asterisco*), feriado em itálico
 * (_sublinhado_). Campo faltante omite a linha; sem
 * telefone/contato do lead. Geração isolada do modal para o
 * formato ficar travado em teste
 * (tests/enviar-lead-texto.test.mjs). */

import { anuncioUrl } from "./consulta";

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

export type EnviarLeadOpcoes = {
  mostrarNome?: boolean;
  mostrarOrcamento?: boolean;
};

/** Apelido interno + proprietário; sem apelido, título; sem
 * proprietário cadastrado, só o nome do imóvel. Usado no rótulo
 * da lista de seleção do modal, não mais no card. */
export function nomeImovelEnviarLead(imovel: EnviarLeadImovelTexto): string {
  const base = imovel.apelido || imovel.titulo;
  return imovel.proprietario ? `${base} — ${imovel.proprietario}` : base;
}

/** Rótulo do item na lista de seleção do modal (recomendados e
 * "Todos"): código + apelido interno — proprietário; sem apelido
 * usa o título, sem proprietário omite o nome. Nunca o título
 * público quando há apelido cadastrado. */
export function rotuloItemEnviarLead(imovel: EnviarLeadImovelTexto): string {
  const nome = nomeImovelEnviarLead(imovel);
  return imovel.codigo ? `Cód. ${imovel.codigo} · ${nome}` : nome;
}

const DIA_MS = 86400000;

function parseData(value: string | null): number | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return null;
  const ms = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return Number.isNaN(ms) ? null : ms;
}

/** DD/MM/AA, ano com 2 dígitos. */
function dataCurta(ms: number): string {
  const d = new Date(ms);
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const aa = String(d.getUTCFullYear() % 100).padStart(2, "0");
  return `${dd}/${mm}/${aa}`;
}

/** Domingo de Páscoa pelo computus gregoriano (determinístico). */
function pascoa(ano: number): number {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return Date.UTC(ano, mes - 1, dia);
}

type Feriado = { nome: string; inicio: number; fim: number; nucleoInicio: number; nucleoFim: number };

/** Janela do feriadão: o dia do feriado mais o fim de semana
 * colado nele e a ponte entre os dois (ex.: Carnaval sábado a
 * terça, Corpus Christi quinta a domingo). O núcleo é o feriado
 * mais a ponte; encostar num dia só da beirada do feriadão (ex.:
 * chegar no domingo depois do Ano Novo na sexta) não marca. */
function janelaFeriado(dia: number): { inicio: number; fim: number; nucleoInicio: number; nucleoFim: number } {
  const dowDia = new Date(dia).getUTCDay();
  const nucleoInicio = dowDia === 2 ? dia - DIA_MS : dia;
  const nucleoFim = dowDia === 4 ? dia + DIA_MS : dia;
  let inicio = dia;
  let fim = dia;
  for (;;) {
    const anterior = inicio - DIA_MS;
    const dow = new Date(anterior).getUTCDay();
    const dowInicio = new Date(inicio).getUTCDay();
    if (dow === 0 || dow === 6 || (dow === 1 && dowInicio === 2) || (dow === 5 && dowInicio === 1)) {
      inicio = anterior;
    } else break;
  }
  for (;;) {
    const proximo = fim + DIA_MS;
    const dow = new Date(proximo).getUTCDay();
    const dowFim = new Date(fim).getUTCDay();
    if (dow === 0 || dow === 6 || (dow === 5 && dowFim === 4)) {
      fim = proximo;
    } else break;
  }
  return { inicio, fim, nucleoInicio, nucleoFim };
}

/** Feriados nacionais brasileiros (fixos e móveis) de um ano,
 * cada um com a janela do feriadão. Réveillon é tratado à parte,
 * porque cruza o ano. Sem feriado municipal/estadual. */
function feriadosDoAno(ano: number): Feriado[] {
  const fixos: Array<[string, number, number]> = [
    ["Ano Novo", 1, 1],
    ["Tiradentes", 4, 21],
    ["Dia do Trabalho", 5, 1],
    ["Independência", 9, 7],
    ["Nossa Senhora Aparecida", 10, 12],
    ["Finados", 11, 2],
    ["Proclamação da República", 11, 15],
    ["Consciência Negra", 11, 20],
    ["Natal", 12, 25],
  ];
  const domingoPascoa = pascoa(ano);
  const moveis: Array<[string, number]> = [
    ["Carnaval", domingoPascoa - 47 * DIA_MS],
    ["Sexta-feira Santa", domingoPascoa - 2 * DIA_MS],
    ["Páscoa", domingoPascoa],
    ["Corpus Christi", domingoPascoa + 60 * DIA_MS],
  ];
  return [
    ...fixos.map(([nome, mes, dia]) => ({ nome, ...janelaFeriado(Date.UTC(ano, mes - 1, dia)) })),
    ...moveis.map(([nome, dia]) => ({ nome, ...janelaFeriado(dia) })),
  ].sort((a, b) => a.inicio - b.inicio);
}

/** Nomes dos feriados nacionais que o período pega (o dia ou o
 * feriadão colado), em ordem. Período que cruza 31/12 → 01/01 é
 * _Réveillon_ (e não também Ano Novo). */
export function feriadosNoPeriodo(checkin: string | null, checkout: string | null): string[] {
  const inicio = parseData(checkin);
  const fim = parseData(checkout) ?? inicio;
  if (inicio == null || fim == null) return [];
  const de = Math.min(inicio, fim);
  const ate = Math.max(inicio, fim);

  const nomes: string[] = [];
  const cruzaAno = new Date(de).getUTCFullYear() < new Date(ate).getUTCFullYear();

  const anoDe = new Date(de).getUTCFullYear() - 1;
  const anoAte = new Date(ate).getUTCFullYear() + 1;
  const achados: Feriado[] = [];
  if (cruzaAno) {
    const virada = Date.UTC(new Date(de).getUTCFullYear(), 11, 31);
    achados.push({ nome: "Réveillon", inicio: virada, fim: virada + DIA_MS, nucleoInicio: virada, nucleoFim: virada + DIA_MS });
  }
  for (let ano = anoDe; ano <= anoAte; ano += 1) {
    for (const feriado of feriadosDoAno(ano)) {
      const pegaNucleo = feriado.nucleoInicio <= ate && feriado.nucleoFim >= de;
      const diasJanela = Math.min(feriado.fim, ate) - Math.max(feriado.inicio, de);
      if (pegaNucleo || diasJanela >= DIA_MS) achados.push(feriado);
    }
  }
  achados.sort((a, b) => a.inicio - b.inicio);
  for (const feriado of achados) {
    if (cruzaAno && feriado.nome === "Ano Novo") continue;
    if (!nomes.includes(feriado.nome)) nomes.push(feriado.nome);
  }
  return nomes;
}

/** Card curto e padronizado, negrito de WhatsApp com *asterisco*
 * e feriado em itálico com _sublinhado_. */
export function textoEnviarLead(
  lead: EnviarLeadDados,
  imovel: EnviarLeadImovelTexto | null,
  opcoes: EnviarLeadOpcoes = {},
): string {
  const linhas: string[] = [];
  if (opcoes.mostrarNome !== false && lead.nome) {
    linhas.push(`*Nome:* ${lead.nome}`);
  }
  const checkin = parseData(lead.checkin);
  const checkout = parseData(lead.checkout);
  if (checkin != null || checkout != null) {
    const data = checkin != null && checkout != null
      ? `${dataCurta(checkin)} → ${dataCurta(checkout)}`
      : dataCurta((checkin ?? checkout) as number);
    linhas.push(`*Data:* ${data}`);
    const feriados = feriadosNoPeriodo(lead.checkin, lead.checkout);
    if (feriados.length) linhas.push(`_${feriados.join(", ")}_`);
  }
  if (lead.pessoas != null) {
    const detalhe = lead.adultos != null
      ? ` (${lead.adultos} adulto${lead.adultos === 1 ? "" : "s"}${lead.criancas ? ` + ${lead.criancas} criança${lead.criancas === 1 ? "" : "s"}` : ""})`
      : "";
    linhas.push(`*Quantidade de pessoas:* ${lead.pessoas}${detalhe}`);
  }
  if (opcoes.mostrarOrcamento !== false && lead.orcamento) {
    linhas.push(`*Orçamento:* ${lead.orcamento}`);
  }
  if (imovel) {
    linhas.push(`*Link:* ${anuncioUrl(imovel.id)}`);
  }
  return linhas.join("\n");
}
