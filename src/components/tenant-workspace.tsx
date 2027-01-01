"use client";

import { FirstUseTips } from "@/components/notificacoes";
import { useSwipeDismiss } from "@/lib/swipe-dismiss";
import { celebrate } from "@/lib/celebrate";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { haptic } from "@/components/elastic";
import { getBotActive, getBotStatesVerified, markLastMessageSent, getWahaTunnelUrl, saveWahaTunnelUrl, getPending7d, markPromiseDone, sendBroadcast, startBroadcastJob, getBroadcastJobProgress, registrarTransmissao, ultimaTransmissao, type UltimaTransmissao, getWhatsappChats, type BroadcastJobProgress, setBotActive, setBotAll, setLeadFinished, updateLead, updateLeadCharacteristics, ensureLeadProfile, type WhatsappChatsDiagnostics } from "@/app/actions";
import { BudgetInput, PeoplePicker } from "@/components/people-budget-inputs";
import { EnviarLeadModal } from "@/components/enviar-lead";
import { anuncioUrl, budgetLabel, formatDateBR, formatPeriodBR, relativeActivity, stripAnnouncementLink, whatsappUrl } from "@/lib/consulta";
import { OFFLINE_QUEUE_EVENT, enqueueOfflineOp, getOfflineSnapshot, listOfflineOps, saveOfflineSnapshot, type OfflineOp } from "@/lib/offline";
import { DADOS_CONTRATUAIS_CAMPOS, cpfValido, emailValido, normalizeDadosContratuais, temDadosContratuais, type DadosContratuais } from "@/lib/dados-contratuais";
import { OCCASION_SEND_STORAGE_KEY, applySubBatchResult, interruptOccasionSend, isOccasionSendComplete, newOccasionSendState, offIdsForOnlyMissing, onlyMissingRecipients, selectableMissingCount, parseOccasionSendState, remainingRecipients, resumeOccasionSend, uncertainRecipients, type OccasionSendState } from "@/lib/occasion-send-state";

type WhatsappMessage = { role: string; message: string };
type WhatsappInfo = {
  conversationKey: string | null; phone: string | null; atualizadoEm: string | null;
  nomeConfirmado: boolean | null; orcamentoTipo: "diaria" | "total" | "pacote" | null;
  orcamentoValor: number | null; adultos: number | null; criancas: number | null;
  pet: boolean | null; acessibilidade: boolean | null; ultimasMensagens: WhatsappMessage[];
};
type BudgetStatus = "dentro" | "acima" | "a_confirmar";
type Tenant = {
  id: string; name: string; phone: string | null; email: string | null;
  title: string | null; notes: string | null; source: string | null; createdAt: string | null;
  profileId: string;
  locations: string[]; guests: number | null; checkin: string | null;
  checkout: string | null; budget: number | null; budgetMin: number | null; bedrooms: number | null;
  suites: number | null; beachDistance: number | null; amenities: Record<string, boolean>;
  preferences: string | null; whatsapp?: WhatsappInfo; people?: { adultos: number; criancas: number };
  aviso?: { texto: string; imovel: string | null; em: string | null };
  promessas?: { texto: string; em: string | null }[];
  qualifyDismissed?: string[] | null;
  acessoVinculo?: { acessos: number; imoveis: number };
  updatedAt: string | null;
  lastMessageSentAt?: string | null; lastMessageStatus?: string | null; finishReason?: string | null;
  lastActivityAt: string | null; qualifiedFields: number; finished: boolean; missingInfo?: string[];
  ownerLabel?: string | null; atribuido?: boolean;
  dadosContratuais?: DadosContratuais;
};
type Recommendation = {
  id: string; profile_id: string; property_id: string; compatibility_score: number;
  reasoning: string; matched_criteria: string[]; unmatched_criteria: string[];
  model_name: string; status: string; generated_at: string; budgetStatus?: BudgetStatus;
  availability?: "disponivel" | "a_confirmar" | "indisponivel"; priceLabel?: string | null;
  property?: {
    codigo: string | null; titulo: string; bairro: string | null; cidade: string;
    dormitorios: number; suites: number; capacidade: number; distancia_praia: number | null;
    piscina: boolean; churrasqueira: boolean; area_gourmet: boolean; servico_praia: boolean;
    url_origem: string | null; cover: string | null;
  };
};


/* Ícones simples do menu ⋯ (SVG currentColor, claro/escuro). */
const ico = (path: React.ReactNode) => (
  <svg className="menu-ico" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{path}</svg>
);
const IconWhatsApp = () => (
  <svg className="menu-ico wa" viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.4-.7-2.9-1.2-4.7-4.1-4.9-4.3-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.4 1.8 2.2 1.2 1.1 2.3 1.5 2.6 1.6.3.1.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l2.1 1c.3.2.5.3.6.4 0 .1 0 .7-.2 1.2Z"/></svg>
);
/* Compartilhar: 3 pontos conectados (Andre, 01/01/2027), desenhado. */
const IconShare = () => ico(<><circle cx="6" cy="12" r="2.5"/><circle cx="17" cy="5.5" r="2.5"/><circle cx="17" cy="18.5" r="2.5"/><path d="m8.2 10.8 6.6-4M8.2 13.2l6.6 4"/></>);
const IconPencil = () => ico(<><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></>);
const IconSliders = () => ico(<><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h13M21 18h-1"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="19" cy="18" r="2"/></>);
const IconCheck = () => ico(<><circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/></>);
const IconReopen = () => ico(<><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></>);
/* Floco de neve: entrada da tela de ocasião/todo o WhatsApp (Andre 25/12). */
const IconSnowflake = () => ico(<><path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17"/><path d="m8.5 4.5 3.5 2 3.5-2M8.5 19.5l3.5-2 3.5 2M4.6 10.2l.4 3.9-3.4 1.9M19.4 10.2l-.4 3.9 3.4 1.9M4.6 13.8l.4-3.9-3.4-1.9M19.4 13.8l-.4-3.9 3.4-1.9"/></>);

const formatDateTime = (value: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

/** Telefone brasileiro completo, mesmo critério do servidor: faltando
 * dígito, a chavinha não liga até corrigir o número do lead. */
function validBotPhone(phoneRaw: string | null | undefined): boolean {
  let phone = String(phoneRaw || "").replace(/\D/g, "");
  if (phone.length === 10 || phone.length === 11) phone = "55" + phone;
  return /^55[1-9][0-9](9[0-9]{8}|[2-5][0-9]{7})$/.test(phone);
}
const tenantPhone = (tenant: Tenant) => tenant.phone || tenant.whatsapp?.phone || "";
const FINISH_REASON_LABEL: Record<string,string> = { negocio_fechado:"Fechou negócio", desistiu_viagem:"Desistiu da viagem", fechou_outro_imovel:"Alugou outro imóvel", fechou_com_outro:"Alugou com outro corretor/imobiliária", sem_resposta:"Sem resposta", orcamento_incompativel:"Fora do orçamento", sem_imovel_compativel:"Não encontrou imóvel", datas_indisponiveis:"Datas indisponíveis", outro:"Outro" };

/** Chavinha I/O do bot. A posição é o estado efetivo gravado no banco
 * (bot_pausado do próprio lead): ligada = aquele lead responde. Não existe
 * trava geral por cima — "Bot (todas)" é só ação em massa nos individuais. */
function BotSwitch({ on, busy = false, disabled = false, large = false, label, onToggle }: {
  on: boolean; busy?: boolean; disabled?: boolean; large?: boolean;
  label: string; onToggle: () => void;
}) {
  /* Squash do knob ao trocar de lado: estica na direção do movimento,
   * amassa ao assentar e volta com spring (WAAPI, interrompível — trocar
   * de novo no meio parte do estado visual). Não roda na primeira
   * pintura nem com prefers-reduced-motion. Vale pra individual, geral
   * (large) e resumo: é o mesmo componente. */
  const knobRef = useRef<HTMLSpanElement | null>(null);
  const knobAnimRef = useRef<Animation | null>(null);
  const firstRenderRef = useRef(true);
  useEffect(() => {
    if (firstRenderRef.current) { firstRenderRef.current = false; return; }
    const knob = knobRef.current;
    if (!knob || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    knob.style.transformOrigin = on ? "18% 50%" : "82% 50%";
    /* Só transform: o deslize é translateX (antes era `left`, layout).
     * Parte da posição visual atual (interrompível) até o destino. */
    const targetX = on ? (large ? 32 : 26) : 0;
    const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(knob).transform);
    const startX = m ? Number(m[1].split(",")[4]) : (on ? 0 : targetX);
    const at = (t: number) => startX + (targetX - startX) * t;
    knobAnimRef.current?.cancel();
    knobAnimRef.current = knob.animate([
      { transform: `translateY(-50%) translateX(${at(0)}px) scale(1,1)`, easing: "cubic-bezier(.3,1.1,.4,1)" },
      { transform: `translateY(-50%) translateX(${at(0.72)}px) scale(1.42,.84)`, offset: 0.38, easing: "cubic-bezier(.22,1,.36,1)" },
      { transform: `translateY(-50%) translateX(${at(1)}px) scale(.9,1.1)`, offset: 0.68 },
      { transform: `translateY(-50%) translateX(${at(1)}px) scale(1.05,.97)`, offset: 0.86 },
      { transform: `translateY(-50%) translateX(${at(1)}px) scale(1,1)` },
    ], { duration: 380, fill: "none" });
  }, [on, large]);
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} aria-busy={busy || undefined}
      title={label} disabled={disabled || busy} onClick={onToggle}
      className={`bot-switch${on ? " on" : " off"}${busy ? " busy" : ""}${large ? " large" : ""}`}>
      <span className="bot-switch-track" aria-hidden="true">
        <span className="bot-switch-io io-on">I</span>
        <span className="bot-switch-knob" ref={knobRef} />
        <span className="bot-switch-io io-off">O</span>
      </span>
    </button>
  );
}

function tenantBudget(tenant: Tenant): string | null {
  return budgetLabel(tenant.whatsapp?.orcamentoValor, tenant.whatsapp?.orcamentoTipo ?? null, tenant.budget);
}

/** Resumo enxuto da qualificação para a lista: datas · hóspedes · orçamento · praia. */
type SpecialDate = { label: string; start: string; end: string };
function easterSunday(year: number): Date {
  const a=year%19,b=Math.floor(year/100),c=year%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),month=Math.floor((h+l-7*m+114)/31),day=((h+l-7*m+114)%31)+1;
  return new Date(Date.UTC(year,month-1,day));
}
function dateKey(date: Date): string { return date.toISOString().slice(0,10); }
function nthWeekday(year:number,month:number,weekday:number,n:number):Date {
  const first=new Date(Date.UTC(year,month,1));const offset=(weekday-first.getUTCDay()+7)%7;
  return new Date(Date.UTC(year,month,1+offset+(n-1)*7));
}
function specialDatesForYear(year:number):SpecialDate[] {
  const easter=easterSunday(year), shift=(days:number)=>new Date(easter.getTime()+days*86400000);
  const fixed=(label:string,month:number,day:number,before=0,after=1):SpecialDate=>{
    const d=new Date(Date.UTC(year,month-1,day));return {label,start:dateKey(new Date(d.getTime()-before*86400000)),end:dateKey(new Date(d.getTime()+after*86400000))};
  };
  const movable=(label:string,days:number,before=0,after=1):SpecialDate=>{
    const d=shift(days);return {label,start:dateKey(new Date(d.getTime()-before*86400000)),end:dateKey(new Date(d.getTime()+after*86400000))};
  };
  return [
    fixed("Réveillon",12,31,4,4),fixed("Natal",12,25,1,2),
    movable("Carnaval", -47,1,2),movable("Sexta-feira Santa",-2,0,1),
    movable("Páscoa",0,0,1),movable("Corpus Christi",60,0,1),
    fixed("Tiradentes",4,21),
    fixed("Dia do Trabalho",5,1),fixed("Dia da Mulher",3,8),fixed("Dia do Consumidor",3,15),fixed("Dia de São Sebastião",1,20),nthWeekday(year,4,0,2)&&{label:"Dia das Mães",start:dateKey(nthWeekday(year,4,0,2)),end:dateKey(new Date(nthWeekday(year,4,0,2).getTime()+86400000))},
    fixed("Dia dos Namorados",6,12),nthWeekday(year,7,0,2)&&{label:"Dia dos Pais",start:dateKey(nthWeekday(year,7,0,2)),end:dateKey(new Date(nthWeekday(year,7,0,2).getTime()+86400000))},
    fixed("Independência do Brasil",9,7),fixed("Dia das Crianças",10,12),fixed("Nossa Senhora Aparecida",10,12),fixed("Dia do Professor",10,15),
    fixed("Finados",11,2),fixed("Proclamação da República",11,15),fixed("Consciência Negra",11,20),
    {label:"Black Friday",start:dateKey(nthWeekday(year,10,5,4)),end:dateKey(new Date(nthWeekday(year,10,5,4).getTime()+86400000))},
  ].filter(Boolean) as SpecialDate[];
}
function tenantSpecialDates(tenant: Tenant): SpecialDate[] {
  if(!tenant.checkin||!tenant.checkout||tenant.checkout<=tenant.checkin)return [];
  const y1=Number(tenant.checkin.slice(0,4)),y2=Number(tenant.checkout.slice(0,4));
  const dates=[...new Set([y1-1,y1,y2,y2+1])].flatMap(specialDatesForYear);
  return dates.filter(d=>tenant.checkin!<d.end&&tenant.checkout!>d.start);
}

/* Datas comemorativas do botão de neve (Andre 25/12): o botão só
 * aparece na janela da ocasião (7 dias antes até o dia, fuso
 * America/Sao_Paulo), com o rótulo dela. Fora de janela, a tela
 * continua acessível por "Enviar mensagem para todos" >
 * "Carregar todo meu WhatsApp". Os ids são os mesmos da lista
 * fechada do BancoImob; texto base no tom do Andre, sem vender. */
type BroadcastOccasion = { id: string; label: string; baseText: string };
const BROADCAST_OCCASIONS: BroadcastOccasion[] = [
  { id: "natal", label: "Natal", baseText: "Olá, {nome}! Passando pra te desejar um Feliz Natal, com muita saúde e paz pra você e sua família." },
  { id: "ano-novo", label: "Ano Novo", baseText: "Olá, {nome}! Passando pra te desejar um Feliz Ano Novo, com muita saúde e paz pra você e sua família. Que seja um ano de boas notícias." },
  { id: "pascoa", label: "Páscoa", baseText: "Olá, {nome}! Passando pra te desejar uma Feliz Páscoa, com muita paz pra você e sua família." },
  { id: "dia-das-maes", label: "Dia das Mães", baseText: "Olá, {nome}! Passando pra desejar um feliz Dia das Mães pra você e sua família, com muito carinho." },
  { id: "dia-dos-namorados", label: "Dia dos Namorados", baseText: "Olá, {nome}! Passando pra desejar um feliz Dia dos Namorados pra você, com muito carinho." },
  { id: "dia-dos-pais", label: "Dia dos Pais", baseText: "Olá, {nome}! Passando pra desejar um feliz Dia dos Pais pra você e sua família, com muito carinho." },
];
function occasionById(id: string): BroadcastOccasion {
  return BROADCAST_OCCASIONS.find(o=>o.id===id) || BROADCAST_OCCASIONS[0];
}
/* Janela [início, fim] e data da ocasião num ano. Ano Novo é 01/01
 * com janela desde 26/12 do ano anterior. */
function occasionWindow(id: string, year: number): { start: string; end: string; target: string } {
  const day=(month:number,d:number)=>new Date(Date.UTC(year,month-1,d));
  const key=(d:Date)=>dateKey(d);
  const minus7=(d:Date)=>key(new Date(d.getTime()-7*86400000));
  switch(id){
    case "ano-novo": { const t=day(1,1); return { start: key(new Date(Date.UTC(year-1,11,26))), end: key(t), target: key(t) }; }
    case "pascoa": { const t=easterSunday(year); return { start: minus7(t), end: key(t), target: key(t) }; }
    case "dia-das-maes": { const t=nthWeekday(year,4,0,2); return { start: minus7(t), end: key(t), target: key(t) }; }
    case "dia-dos-namorados": { const t=day(6,12); return { start: key(day(6,5)), end: key(t), target: key(t) }; }
    case "dia-dos-pais": { const t=nthWeekday(year,7,0,2); return { start: minus7(t), end: key(t), target: key(t) }; }
    default: { const t=day(12,25); return { start: key(day(12,18)), end: key(t), target: key(t) }; }
  }
}
/* Ocasião cuja janela contém o dia (YYYY-MM-DD); sobreposição vale
 * a data mais perto. Fora de janela, null (botão some). */
function occasionForDay(dayKey: string): BroadcastOccasion | null {
  const year=Number(dayKey.slice(0,4));
  const todayMs=Date.parse(dayKey+"T00:00:00Z");
  let best: { occasion: BroadcastOccasion; distance: number } | null = null;
  for(const occasion of BROADCAST_OCCASIONS){
    for(const y of [year-1,year,year+1]){
      const w=occasionWindow(occasion.id,y);
      if(dayKey<w.start||dayKey>w.end) continue;
      const distance=Math.abs(Date.parse(w.target+"T00:00:00Z")-todayMs);
      if(!best||distance<best.distance) best={occasion,distance};
    }
  }
  return best?.occasion || null;
}
function currentOccasion(now: Date = new Date()): BroadcastOccasion | null {
  const dayKey=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
  return occasionForDay(dayKey);
}
/* Lote de 25 fatiado em sub-lotes sequenciais de 5: cada requisição
 * fica parecida com a antiga de 8 e cabe com folga nos 60s do
 * backend (histórico + IA com concorrência 4, envio um a um com
 * respiro). O Andre clica uma vez; a tela anda sozinha. */
function chunkBroadcast<T>(items: T[], batchSize = 25, subBatchSize = 5): T[][][] {
  const batches: T[][][] = [];
  for(let i=0;i<items.length;i+=batchSize){
    const batch=items.slice(i,i+batchSize);
    const subs: T[][] = [];
    for(let j=0;j<batch.length;j+=subBatchSize) subs.push(batch.slice(j,j+subBatchSize));
    batches.push(subs);
  }
  return batches;
}

function tenantSummaryLine(tenant: Tenant): string {
  const whatsapp = tenant.whatsapp;
  const guests = tenant.guests ?? (whatsapp?.adultos != null ? whatsapp.adultos + (whatsapp.criancas || 0) : null);
  const parts = [
    formatPeriodBR(tenant.checkin, tenant.checkout),
    guests != null ? `${guests} hóspede${guests === 1 ? "" : "s"}` : null,
    tenantBudget(tenant),
    tenant.locations.join(", ") || null,
  ].filter(Boolean);
  return parts.join(" · ") || "Qualificação em andamento no WhatsApp";
}

/** Busca sem acento e sem formatação: "juquehy", "ana" e "1299999"
 * acham "Juquehy", "Ana" e "(12) 99999-…". */
const normalizeSearch = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

/** Destaca o trecho buscado (sem acento) no nome/resumo do cartão. */
function Highlight({ text, query }: { text: string; query: string }) {
  const q = normalizeSearch(query.trim());
  if (!q) return <>{text}</>;
  const idx = normalizeSearch(text).indexOf(q);
  if (idx < 0) return <>{text}</>;
  return <>{text.slice(0, idx)}<mark className="search-mark">{text.slice(idx, idx + q.length)}</mark>{text.slice(idx + q.length)}</>;
}

export 
const FEMALE_NAMES = new Set("ana andrea beatriz bianca bruna camila carolina clara eduarda elisa fernanda gabriela isabela juliana laura leticia luana luciana luiza mariana mayara milena paula renata sabrina sofia tatiana vanessa yasmin".split(" "));
const MALE_NAMES = new Set("andre antonio arthur bruno caio daniel davi diego eduardo felipe gabriel gustavo henrique joao jose lucas luiz marcelo mateus miguel murilo pedro rafael ricardo rodrigo thiago victor vinicius".split(" "));
function tenantGender(name: string): "female" | "male" {
  const first = (name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().split(/\s+/)[0]?.toLowerCase() || "";
  if (FEMALE_NAMES.has(first)) return "female";
  if (MALE_NAMES.has(first)) return "male";
  return first.endsWith("a") ? "female" : "male";
}
function TenantPortrait({ name }: { name: string }) {
  const female = tenantGender(name) === "female";
  return <svg className={`tenant-avatar tenant-avatar-photo ${female ? "is-female" : "is-male"}`} viewBox="0 0 48 48" role="img" aria-label={female ? "Avatar feminino ilustrativo" : "Avatar masculino ilustrativo"}>
    <circle cx="24" cy="24" r="24" fill={female ? "#eadbd6" : "#d9e3e9"}/>
    <path d={female ? "M8 46c1-10 7-15 16-15s15 5 16 15" : "M8 46c1-10 7-15 16-15s15 5 16 15"} fill={female ? "#9d6c72" : "#526f86"}/>
    {female ? <><path d="M12 24c-2-13 4-20 12-20s14 7 12 20l-2 10H14z" fill="#49352f"/><ellipse cx="24" cy="22" rx="10" ry="12" fill="#dcae91"/><path d="M14 19c0-10 5-14 11-14 7 0 11 5 11 13-4-1-7-4-9-7-3 4-7 7-13 8" fill="#49352f"/><path d="M19 24h1m8 0h1" stroke="#49352f" strokeWidth="1.8" strokeLinecap="round"/><path d="M21 29q3 2 6 0" fill="none" stroke="#9a5d5b" strokeWidth="1.3" strokeLinecap="round"/></> : <><path d="M13 19c0-9 4-14 11-14s11 5 11 14v5H13z" fill="#3e302b"/><ellipse cx="24" cy="23" rx="10" ry="12" fill="#c99578"/><path d="M14 18c2-7 6-10 11-10 5 0 9 3 10 9-5 0-9-2-12-5-2 3-5 5-9 6" fill="#3e302b"/><path d="M19 24h1m8 0h1" stroke="#49352f" strokeWidth="1.8" strokeLinecap="round"/><path d="M20 30q4 3 8 0" fill="none" stroke="#805449" strokeWidth="1.3" strokeLinecap="round"/></>}
  </svg>;
}

export function TenantWorkspace({ tenants: serverTenants, initialRecommendations, view = "leads", isAdmin = false, accountId = "", initialLeadId = "", initialShowFinished = false }: { tenants: Tenant[]; initialRecommendations: Recommendation[]; view?: "leads" | "bot"; isAdmin?: boolean; accountId?: string; initialLeadId?: string; initialShowFinished?: boolean }) {
  const router=useRouter();
  /* Pendências offline desta conta aplicadas por cima dos dados do
   * servidor/salvos: reabrir offline mostra a edição/chavinha/finalização
   * já feita, com a fila aguardando sincronização. */
  const [pendingOps,setPendingOps]=useState<OfflineOp[]>([]);
  useEffect(()=>{
    if(!accountId)return;
    let cancelled=false;
    const load=()=>{listOfflineOps(accountId).then(ops=>{if(!cancelled)setPendingOps(ops);}).catch(()=>undefined);};
    load();
    window.addEventListener(OFFLINE_QUEUE_EVENT,load);
    return ()=>{cancelled=true;window.removeEventListener(OFFLINE_QUEUE_EVENT,load);};
  },[accountId]);
  /* Boot local-first: offline, a lista renderiza o snapshot salvo da
   * conta (download verificado pós-login), sem esperar auth/rede —
   * a tela salva pode ser mais velha que o último download, o
   * snapshot não. Online vale o servidor. */
  const [recommendations,setRecommendations]=useState(initialRecommendations);
  const [snapshotTenants,setSnapshotTenants]=useState<Tenant[]|null>(null);
  useEffect(()=>{
    if(!accountId||navigator.onLine)return;
    let cancelled=false;
    getOfflineSnapshot(accountId).then(snap=>{
      if(cancelled||!snap?.leads?.length)return;
      setSnapshotTenants(snap.leads as Tenant[]);
      if(snap.recommendations?.length)setRecommendations(snap.recommendations as Recommendation[]);
    }).catch(()=>undefined);
    return ()=>{cancelled=true;};
  },[accountId]);
  /* Match automático: quando o servidor recalcula (abertura, refresh,
   * perfil/preço/calendário mudaram), a tela troca as recomendações
   * sozinha. Offline, valem as do snapshot salvo. */
  useEffect(()=>{if(navigator.onLine)setRecommendations(initialRecommendations);},[initialRecommendations]);
  const baseTenants=snapshotTenants??serverTenants;
  const tenants=useMemo(()=>{
    const numOrNull=(v:unknown)=>{const n=Number(String(v??"").replace(/\./g,"").replace(",","."));return Number.isFinite(n)&&n>0?n:null;};
    return baseTenants.map(tenant=>{
      let next=tenant;
      for(const op of pendingOps.filter(o=>o.leadId===tenant.id)){
        if(op.type==="finished")next={...next,finished:op.payload.finished===true,finishReason:typeof op.payload.outcome==="string"?op.payload.outcome:null};
        else if(op.type==="edit"){
          const f=op.payload.fields as Record<string,string>;
          next={...next,name:f.name||next.name,phone:f.phone||null,email:f.email||null,notes:f.notes||null};
        }else if(op.type==="features"){
          const f=op.payload.fields as Record<string,unknown>;
          next={...next,
            locations:String(f.locations||"").split(",").map(v=>v.trim()).filter(Boolean),
            guests:numOrNull(f.guests),checkin:String(f.checkin||"")||null,checkout:String(f.checkout||"")||null,
            budget:numOrNull(f.budget),bedrooms:numOrNull(f.bedrooms),suites:numOrNull(f.suites),
            beachDistance:numOrNull(f.beachDistance),
            amenities:{piscina:!!f.piscina,churrasqueira:!!f.churrasqueira,area_gourmet:!!f.areaGourmet,servico_praia:!!f.servicoPraia},
            preferences:String(f.preferences||"")||null};
        }
      }
      return next;
    });
  },[baseTenants,pendingOps,view]);
  const [selectedId,setSelectedId]=useState("");
  const [previewImage,setPreviewImage]=useState<string|null>(null);
  const [enviarLeadOpen,setEnviarLeadOpen]=useState(false);
  useEffect(()=>{if(!previewImage)return;const close=(e:KeyboardEvent)=>{if(e.key==="Escape")setPreviewImage(null);};window.addEventListener("keydown",close);return()=>window.removeEventListener("keydown",close);},[previewImage]);
  /* Toque na notificação push abre direto o lead (/?lead=<id>): abre o
   * detalhe uma vez e limpa o parâmetro da URL. */
  const deepLinkDoneRef=useRef(false);
  useEffect(()=>{
    if(deepLinkDoneRef.current)return;
    /* Offline a tela vem do cache e o servidor não viu o ?lead=:
     * lê o parâmetro da própria URL. */
    const params=new URLSearchParams(window.location.search);
    const leadId=initialLeadId||params.get("lead")||"";
    if(!leadId)return;
    const tenant=tenants.find(t=>t.id===leadId);
    if(!tenant)return;
    deepLinkDoneRef.current=true;
    try{const u=new URL(window.location.href);u.searchParams.delete("lead");u.searchParams.delete("card");window.history.replaceState(null,"",u.pathname+u.search);}catch{/* segue */}
    if(params.get("card")==="1"){goToCard(tenant);return;}
    setSelectedId(leadId);setDetailOpen(true);
  },[initialLeadId,tenants]);
  const [detailOpen,setDetailOpen]=useState(false);
  const [menuId,setMenuId]=useState("");
  const menuPanelRef=useRef<HTMLSpanElement>(null);
  /* Menu ⋯ renderizado FORA do cartão, em position:fixed ancorado no botão.
   * Dentro do cartão ele era cortado pelo overflow:hidden do .swipe-wrap
   * (slide options) — o z-index não salva quem está clipado pelo ancestral,
   * e o cartão debaixo pintava por cima da parte que vazava. */
  const [menuPos,setMenuPos]=useState<{left:number,top?:number,bottom?:number,maxHeight:number,up:boolean,ox:number,oy:string}|null>(null);
  const [menuClosing,setMenuClosing]=useState(false);
  const menuBtnRef=useRef<HTMLButtonElement|null>(null);
  const menuCloseTimer=useRef<number|undefined>(undefined);
  const placeMenu=(btn:HTMLElement)=>{
    const r=btn.getBoundingClientRect();
    const vw=window.innerWidth,vh=window.innerHeight;
    const width=Math.min(230,vw-24);
    const left=Math.max(12,Math.min(r.right-width,vw-width-12));
    const needed=252; // até 5 itens de 44px + respiros
    const below=vh-r.bottom-6, above=r.top-6;
    /* Origem da animação = centro do botão ⋯ tocado, em coordenadas do
     * próprio menu: ele nasce crescendo a partir do botão (pra baixo ou
     * pra cima), não de um canto fixo. */
    const ox=Math.round(r.left+r.width/2-left);
    const oyOff=Math.round(r.height/2+6);
    if(below>=needed||below>=above) setMenuPos({left,top:r.bottom+6,maxHeight:Math.max(140,below-12),up:false,ox,oy:`${-oyOff}px`});
    else setMenuPos({left,bottom:vh-r.top+6,maxHeight:Math.max(140,above-12),up:true,ox,oy:`calc(100% + ${oyOff}px)`});
  };
  /* Fechar reverte a abertura (encolhe de volta pro botão) antes de
   * desmontar; a ação clicada já executou, só o visual espera ~170ms.
   * Reduced-motion fecha na hora. */
  const closeMenu=()=>{
    if(!menuId||menuClosing)return;
    if(window.matchMedia("(prefers-reduced-motion: reduce)").matches){
      setMenuId("");setMenuPos(null);menuBtnRef.current=null;return;
    }
    setMenuClosing(true);
    window.clearTimeout(menuCloseTimer.current);
    menuCloseTimer.current=window.setTimeout(()=>{
      setMenuId("");setMenuPos(null);setMenuClosing(false);menuBtnRef.current=null;
    },175);
  };
  /* Saída animada (mais sutil que a entrada): popup/formulário encolhem
   * e somem em ~180ms antes de desmontar; reduced-motion fecha na hora. */
  const [detailClosing,setDetailClosing]=useState(false);
  const [formClosing,setFormClosing]=useState(false);
  const closeTimerRef=useRef<number|undefined>(undefined);
  const reducedMotion=()=>window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  /* FLIP do popup do lead: nasce do retângulo do CARD tocado e fecha
   * encolhendo de volta pra ele (WAAPI, só transform/opacity).
   * Interruptível: fechar no meio da abertura parte do transform visual
   * atual. Reduced-motion: sem crescer, abre/fecha na hora. */
  const cardRectRef=useRef<{left:number,top:number,width:number,height:number}|null>(null);
  const detailRef=useRef<HTMLElement|null>(null);
  const flipAnimRef=useRef<Animation|null>(null);
  const flipTransform=(el:HTMLElement)=>{
    const card=cardRectRef.current;if(!card)return null;
    const m=el.getBoundingClientRect();
    if(!m.width||!m.height)return null;
    const dx=(card.left+card.width/2)-(m.left+m.width/2);
    const dy=(card.top+card.height/2)-(m.top+m.height/2);
    const sx=Math.min(.98,Math.max(.18,card.width/m.width));
    const sy=Math.min(.98,Math.max(.1,card.height/m.height));
    return `translate(${dx}px,${dy}px) scale(${sx},${sy})`;
  };
  const finishCloseDetail=()=>{
    flipAnimRef.current?.cancel();flipAnimRef.current=null;
    setDetailOpen(false);setDetailClosing(false);
    if(Math.abs(window.scrollY-scrollBeforeDetailRef.current)>2)window.scrollTo(0,scrollBeforeDetailRef.current);
    returnFocusRef.current?.focus({preventScroll:true});
  };
  const closeDetail=()=>{
    if(detailClosing)return;
    if(reducedMotion()){finishCloseDetail();return;}
    setDetailClosing(true);
    window.clearTimeout(closeTimerRef.current);
    const el=detailRef.current;
    const target=el?flipTransform(el):null;
    if(el&&target){
      const current=getComputedStyle(el).transform;
      const from=current&&current!=="none"?current:"none";
      const fromOpacity=getComputedStyle(el).opacity;
      flipAnimRef.current?.cancel();
      flipAnimRef.current=el.animate([
        {transform:from,opacity:fromOpacity,borderRadius:"18px"},
        {transform:target,opacity:.35,borderRadius:"14px"},
      ],{duration:210,easing:"cubic-bezier(.5,0,.75,.4)",fill:"forwards"});
      closeTimerRef.current=window.setTimeout(finishCloseDetail,215);
    }else{
      closeTimerRef.current=window.setTimeout(finishCloseDetail,185);
    }
  };
  useSwipeDismiss(detailRef, closeDetail, detailOpen);
  useLayoutEffect(()=>{
    if(!detailOpen||detailClosing)return;
    const el=detailRef.current;if(!el||reducedMotion())return;
    const from=flipTransform(el);if(!from)return;
    flipAnimRef.current?.cancel();
    flipAnimRef.current=el.animate([
      {transform:from,opacity:.45,borderRadius:"14px"},
      {transform:"none",opacity:1,borderRadius:"18px"},
    ],{duration:330,easing:"cubic-bezier(.22,1.18,.36,1)",fill:"none"});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[detailOpen,selectedId]);
  const closeForm=()=>{
    if(formClosing)return;
    if(reducedMotion()){setFormKind(null);return;}
    setFormClosing(true);
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current=window.setTimeout(()=>{setFormKind(null);setFormClosing(false);},185);
  };
  const [formKind,setFormKind]=useState<"edit"|"features"|null>(null);
  const [formTenantId,setFormTenantId]=useState("");
  const [form,setForm]=useState<Record<string,string|boolean|number>>({});
  const [contratualOpen,setContratualOpen]=useState(false);
  const [modalOrigin,setModalOrigin]=useState({x:"50%",y:"100%"});
  const [pulseId,setPulseId]=useState("");
  const pulse=(id:string)=>{setPulseId(id);window.setTimeout(()=>setPulseId(cur=>cur===id?"":cur),420);};
  /* Ao fechar o popup: volta o foco para o cartão tocado e garante a
   * mesma posição de rolagem da lista (travar/destravar o fundo não
   * pode fazer a lista pular). */
  const returnFocusRef=useRef<HTMLElement|null>(null);
  const scrollBeforeDetailRef=useRef(0);
  const selectTenant=(id:string,el?:HTMLElement|null)=>{
    if(el){const r=el.getBoundingClientRect();
      cardRectRef.current={left:r.left,top:r.top,width:r.width,height:r.height};
      setModalOrigin({x:`${Math.round(((r.left+r.width/2)/window.innerWidth)*100)}%`,y:`${Math.round(((r.top+r.height/2)/window.innerHeight)*100)}%`});
      returnFocusRef.current=el.querySelector<HTMLElement>(".tenant-select");}
    else cardRectRef.current=null;
    scrollBeforeDetailRef.current=window.scrollY;
    window.clearTimeout(closeTimerRef.current);setDetailClosing(false);
    setSelectedId(id);setError("");setNotice("");closeMenu();setSwipeOpen(null);setDetailOpen(true);
  };
  /* Atalho "Enviar lead" (compartilhar ao lado do WhatsApp no card e
   * no menu): seleciona o lead e abre o mesmo modal do detalhe, sem
   * abrir o detalhe antes. */
  const openEnviarLead=(tenant:Tenant)=>{setSelectedId(tenant.id);closeMenu();setSwipeOpen(null);setEnviarLeadOpen(true);};
  /* Slide options (igual e-mail): arrastar o lead para a DIREITA revela
   * Pedido finalizado/Reabrir; para a ESQUERDA revela WhatsApp. Deslize
   * curto assenta aberto (ação tocável); deslize longo executa (finalizar
   * confirma). O menu ⋯ continua com tudo.
   * Rolamento vertical: o cartão tem touch-action:pan-y e a direção só
   * trava como deslize com gesto claramente horizontal (limiar de 14px e
   * |dx| > 1,6×|dy|). Gesto vertical/diagonal cancela o swipe na hora e a
   * página rola — antes bastava |dx| passar de 10px antes do |dy| para o
   * deslize "roubar" a rolagem. */
  const [swipeDx,setSwipeDx]=useState<{id:string,dx:number}|null>(null);
  const [swipeOpen,setSwipeOpen]=useState<{id:string,dir:1|-1}|null>(null);
  const dragRef=useRef<{id:string,pointerId:number,sx:number,sy:number,dx:number,active:boolean,decided:boolean}|null>(null);
  const suppressClickRef=useRef(false);
  const rubber=(dx:number)=>{const lim=120;return Math.abs(dx)<=lim?dx:Math.sign(dx)*(lim+(Math.abs(dx)-lim)*0.32);};
  /* Telinha de briefing antes do WhatsApp (pedido do Andre): tocar em
   * conversar abre o perfil do cliente — período, pessoas e orçamento —
   * e só o segundo toque, no botão do modal, abre a conversa. */
  const [waBriefingId,setWaBriefingId]=useState<string|null>(null);
  const [pendingWhatsAppId,setPendingWhatsAppId]=useState<string|null>(null);
  const [waReturnPromptId,setWaReturnPromptId]=useState<string|null>(null);
  const waLeftAppRef=useRef(false);
  const [finishPromptId,setFinishPromptId]=useState<string|null>(null);
  const waPanelRef=useRef<HTMLElement|null>(null);
  const formPanelRef=useRef<HTMLElement|null>(null);
  useSwipeDismiss(waPanelRef,()=>setWaBriefingId(null),!!waBriefingId);
  useSwipeDismiss(formPanelRef,()=>closeForm(),!!formKind);
  const openWaBriefing=(tenant:Tenant)=>{closeMenu();setSwipeOpen(null);setWaBriefingId(tenant.id);};
  const beginWhatsApp=(tenant:Tenant)=>{waLeftAppRef.current=false;setPendingWhatsAppId(tenant.id);setWaBriefingId(null);};
  useEffect(()=>{
    if(!pendingWhatsAppId)return;
    const checkReturn=()=>{
      if(document.visibilityState==="hidden"){waLeftAppRef.current=true;return;}
      if(waLeftAppRef.current){setWaReturnPromptId(pendingWhatsAppId);setPendingWhatsAppId(null);waLeftAppRef.current=false;}
    };
    document.addEventListener("visibilitychange",checkReturn);
    window.addEventListener("pageshow",checkReturn);
    window.addEventListener("focus",checkReturn);
    return()=>{document.removeEventListener("visibilitychange",checkReturn);window.removeEventListener("pageshow",checkReturn);window.removeEventListener("focus",checkReturn);};
  },[pendingWhatsAppId]);
  useEffect(()=>{
    if(!waBriefingId)return;
    const onKey=(e:KeyboardEvent)=>{if(e.key==="Escape")setWaBriefingId(null);};
    window.addEventListener("keydown",onKey);
    return ()=>window.removeEventListener("keydown",onKey);
  },[waBriefingId]);
  function runSwipeAction(tenant:Tenant,wa:string|null,dir:1|-1){
    setSwipeOpen(null);
    if(dir===-1){ if(wa)openWaBriefing(tenant); return; }
    if(tenant.finished||window.confirm(`Marcar o pedido de ${tenant.name} como finalizado?`))toggleFinished(tenant);
  }
  function swipeHandlers(tenant:Tenant,wa:string|null){
    const endDrag=(execute:boolean)=>{
      const d=dragRef.current;dragRef.current=null;setSwipeDx(null);
      window.setTimeout(()=>{suppressClickRef.current=false;},60);
      if(!execute||!d||!d.decided)return;
      const w=window.innerWidth||360;
      if(Math.abs(d.dx)>w*0.42){runSwipeAction(tenant,wa,d.dx>0?1:-1);return;}
      if(d.dx>64)setSwipeOpen({id:tenant.id,dir:1});
      else if(d.dx<-64&&wa)setSwipeOpen({id:tenant.id,dir:-1});
      else setSwipeOpen(null);
    };
    return {
      onPointerDown:(e:React.PointerEvent)=>{
        if((e.target as HTMLElement).closest(".tenant-menu-wrap,.bot-switch,a"))return;
        if(e.pointerType==="mouse"&&e.button!==0)return;
        if(dragRef.current)return; // segundo dedo não reinicia o gesto
        dragRef.current={id:tenant.id,pointerId:e.pointerId,sx:e.clientX,sy:e.clientY,dx:0,active:true,decided:false};
      },
      onPointerMove:(e:React.PointerEvent)=>{
        const d=dragRef.current;if(!d||!d.active||d.id!==tenant.id||d.pointerId!==e.pointerId)return;
        const mx=e.clientX-d.sx,my=e.clientY-d.sy;
        if(!d.decided){
          // Vertical (ou diagonal sem dominância horizontal): desiste do
          // swipe e deixa o navegador rolar a página (pan-y).
          if(Math.abs(my)>=10&&Math.abs(my)>=Math.abs(mx)){d.active=false;setSwipeDx(null);return;}
          if(Math.abs(mx)<14||Math.abs(mx)<=Math.abs(my)*1.6)return;
          d.decided=true;suppressClickRef.current=true;
          try{(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);}catch{/* ok */}
        }
        d.dx=mx;setSwipeDx({id:tenant.id,dx:rubber(mx)});
      },
      onPointerUp:(e:React.PointerEvent)=>{if(dragRef.current?.pointerId===e.pointerId)endDrag(true);},
      onPointerCancel:(e:React.PointerEvent)=>{if(dragRef.current?.pointerId===e.pointerId)endDrag(false);},
    };
  }
  const [query,setQuery]=useState("");
  const [folder,setFolder]=useState<""|"qualificados"|"a-qualificar">("");
  const [showFinished,setShowFinished]=useState(initialShowFinished);
  const [sortOpen,setSortOpen]=useState(false);
  const [onlyRecommended,setOnlyRecommended]=useState(false);
  /* Modo pastas (botão flutuante): ligado = Explorer de pastas;
   * desligado = lista direta com filtros Todos/Qualificados/A
   * qualificar/Finalizados. Fica salvo no aparelho. */
  const [foldersMode,setFoldersMode]=useState(false);
  useEffect(()=>{try{const saved=localStorage.getItem("bl-folders-mode");if(saved==="on")setFoldersMode(true);}catch{/* padrão lista */}},[]);
  const toggleFoldersMode=()=>{
    setFoldersMode(prev=>{
      const next=!prev;
      try{localStorage.setItem("bl-folders-mode",next?"on":"off");}catch{/* segue */}
      if(!next)setFolder("");
      return next;
    });
    haptic(5);
  };
  const [highlightId,setHighlightId]=useState("");
  const [promiseDoneLocal,setPromiseDoneLocal]=useState<ReadonlySet<string>>(new Set());
  const goToCard=(tenant:Tenant)=>{
    setQuery("");setSearchOpen(false);
    if(tenant.finished)setShowFinished(true);
    setFolder(tenant.finished?"":isQualified(tenant)?"qualificados":"a-qualificar");
    setRenderCount(9999);
    setHighlightId(tenant.id);
    window.setTimeout(()=>{
      document.getElementById(`lead-card-${tenant.id}`)?.scrollIntoView({block:"center",behavior:reducedMotion()?"auto":"smooth"});
    },80);
    window.setTimeout(()=>setHighlightId(cur=>cur===tenant.id?"":cur),3500);
  };
  const [searchOpen,setSearchOpen]=useState(false);
  const [searchFocused,setSearchFocused]=useState(false);
  const [searchActiveIdx,setSearchActiveIdx]=useState(-1);
  const searchInputRef=useRef<HTMLInputElement|null>(null);
  useEffect(()=>{if(searchOpen)searchInputRef.current?.focus();},[searchOpen]);
  const [botAllOpen,setBotAllOpen]=useState(false);
  const [botAllOff,setBotAllOff]=useState<Set<string>>(new Set());
  const [botAllBusy,setBotAllBusy]=useState(false);
  const [specialDateFilter,setSpecialDateFilter]=useState("");
  const [mobileView,setMobileView]=useState<"list"|"grid">("list");
  useEffect(()=>{
    try{const saved=localStorage.getItem("bl-mobile-view");if(saved==="grid"||saved==="table"||saved==="list")setMobileView(saved==="table"?"grid":saved);}catch{/* padrão */}
  },[]);
  const chooseMobileView=(mode:"list"|"grid")=>{
    setMobileView(mode);
    try{localStorage.setItem("bl-mobile-view",mode);}catch{/* ok */}
    haptic(5);
  };
  /* Ordenação igual gerenciador de arquivos (pedido do Andre): tocar
   * numa opção ordena; tocar de novo na mesma inverte cima/baixo. */
  type SortKey="atividade"|"periodo"|"pessoas"|"mensagem"|"qualificacao"|"nome"|"orcamento";
  const [sortKey,setSortKey]=useState<SortKey>("atividade");
  const [sortDir,setSortDir]=useState<1|-1>(1);
  useEffect(()=>{
    try{
      const saved=JSON.parse(localStorage.getItem("bl-sort")||"null");
      if(saved?.key)setSortKey(saved.key);
      if(saved?.dir)setSortDir(saved.dir);
    }catch{/* padrão */}
  },[]);
  const chooseSort=(key:SortKey)=>{
    const dir=key===sortKey?(sortDir===1?-1:1):1;
    setSortKey(key);setSortDir(dir as 1|-1);
    try{localStorage.setItem("bl-sort",JSON.stringify({key,dir}));}catch{/* ok */}
    haptic(6);
  };
  /* Última mensagem enviada: marcação local otimista por cima do
   * servidor + relógio de 30s para o verde de 10min apagar sozinho. */
  const [markedAt,setMarkedAt]=useState<Record<string,string>>({});
  const [markedStatus,setMarkedStatus]=useState<Record<string,"humano"|"bot">>({});
  const [nowTick,setNowTick]=useState(()=>Date.now());
  useEffect(()=>{
    const t=window.setInterval(()=>setNowTick(Date.now()),30000);
    return ()=>window.clearInterval(t);
  },[]);
  const lastSentOf=(tenant:Tenant)=>Object.prototype.hasOwnProperty.call(markedAt,tenant.id)?(markedAt[tenant.id]||null):(tenant.lastMessageSentAt||null);
  async function markMessage(tenant:Tenant,status:"humano"|"bot"="humano"){
    const existing=lastSentOf(tenant);
    // Marcar de novo desfaz; quem respondeu por último manda na cor.
    const revoke=!!existing&&(markedStatus[tenant.id]||tenant.lastMessageStatus)!=="bot";
    const previous=existing;
    const previousStatus=markedStatus[tenant.id]||tenant.lastMessageStatus||null;
    const at=revoke?null:new Date().toISOString();
    setMarkedAt(prev=>({...prev,[tenant.id]:at||""}));
    setMarkedStatus(prev=>{const next={...prev};if(revoke)delete next[tenant.id];else next[tenant.id]=status;return next;});
    haptic(10);
    if(!navigator.onLine){
      setNotice(revoke?`Marcação de ${tenant.name} desfeita neste aparelho. A sincronização depende de conexão.`:`Você respondeu ${tenant.name} (sem conexão — vale neste aparelho até sincronizar).`);
      return;
    }
    try{
      const r=await markLastMessageSent(tenant.id,revoke,status);
      if(r.error){
        setMarkedAt(prev=>{const next={...prev};if(previous)next[tenant.id]=previous;else delete next[tenant.id];return next;});
        setMarkedStatus(prev=>{const next={...prev};if(previousStatus)next[tenant.id]=previousStatus;else delete next[tenant.id];return next;});
        setError(r.error);return;
      }
      if(!revoke&&r.at)setMarkedAt(prev=>({...prev,[tenant.id]:r.at as string}));
      setNotice(revoke?`Marcação de ${tenant.name} desfeita.`:`Você respondeu ${tenant.name}.`);
    }catch{
      setMarkedAt(prev=>({...prev,[tenant.id]:previous||""}));
      setMarkedStatus(prev=>{const next={...prev};if(previousStatus)next[tenant.id]=previousStatus;else delete next[tenant.id];return next;});
      setError("Não consegui atualizar a marcação. Tente de novo.");
    }
  }
  const answeredBy=(tenant:Tenant)=>{const st=markedStatus[tenant.id]||tenant.lastMessageStatus;return st==="bot"?"bot":st?"humano":null;};
  const sentLabel=(tenant:Tenant)=>{
    const at=lastSentOf(tenant);
    if(!at)return null;
    const mins=Math.floor((nowTick-new Date(at).getTime())/60000);
    if(mins<1)return "mensagem agora";
    if(mins<60)return `mensagem há ${mins}min`;
    const hours=Math.floor(mins/60);
    if(hours<24)return `mensagem há ${hours}h`;
    const days=Math.floor(hours/24);
    return `mensagem há ${days}d`;
  };
  /* Aviso de retorno: ficou muito tempo sem entrar no BL. */
  const [visitNotice,setVisitNotice]=useState("");
  useEffect(()=>{
    if(!accountId)return;
    try{
      const key=`bl-last-visit-${accountId}`;
      const last=Number(localStorage.getItem(key)||0);
      const now=Date.now();
      if(last&&now-last>24*3600000){
        const days=Math.floor((now-last)/86400000);
        setVisitNotice(`Você ficou ${days>=1?`${days} dia${days===1?"":"s"}`:"mais de um dia"} sem entrar no BancoLead. Confira quem está esperando resposta.`);
      }
      localStorage.setItem(key,String(now));
    }catch{/* ok */}
  },[accountId]);
  /* Notificação do aparelho (1x/dia) se há cliente esquecido e a
   * permissão já foi dada no sino de notificações. */
  useEffect(()=>{
    if(!accountId||typeof Notification==="undefined"||Notification.permission!=="granted")return;
    const stale=tenants.filter(t=>!t.finished&&(()=>{const at=markedAt[t.id]||t.lastMessageSentAt;return !at||(Date.now()-new Date(at).getTime())>48*3600000;})());
    if(!stale.length)return;
    try{
      const key=`bl-stale-notified-${accountId}`;
      const today=new Date().toDateString();
      if(localStorage.getItem(key)===today)return;
      localStorage.setItem(key,today);
      navigator.serviceWorker?.ready.then(reg=>reg.showNotification("BancoLead — clientes esperando",{
        body:`${stale.length} cliente${stale.length===1?"":"s"} sem mensagem marcada há mais de 2 dias.`,
        tag:"bl-stale",
      })).catch(()=>undefined);
    }catch{/* ok */}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[accountId,tenants.length]);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [sendingRecId,setSendingRecId]=useState("");
  const [sentRecIds,setSentRecIds]=useState<ReadonlySet<string>>(new Set());
  const [fullMessages,setFullMessages]=useState<WhatsappMessage[] | null>(null);
  const [botState,setBotState]=useState<Record<string,boolean>>({});
  const [botStatesLoaded,setBotStatesLoaded]=useState(false);
  const [botGlobalBusy,setBotGlobalBusy]=useState(false);
  const [tunnelOpen,setTunnelOpen]=useState(false);
  const [tunnelValue,setTunnelValue]=useState("");
  const [tunnelBusy,setTunnelBusy]=useState(false);
  const [tunnelError,setTunnelError]=useState("");
  const tunnelResolveRef=useRef<((ok:boolean)=>void)|null>(null);
  const [broadcastOpen,setBroadcastOpen]=useState(false);
  const [topOpen,setTopOpen]=useState(false);
  const [broadcastMsg,setBroadcastMsg]=useState("");
  const [broadcastFinished,setBroadcastFinished]=useState(false);
  const [broadcastOff,setBroadcastOff]=useState<Set<string>>(new Set());
  const [broadcastBusy,setBroadcastBusy]=useState(false);
  const [broadcastError,setBroadcastError]=useState("");
  const [broadcastConfirm,setBroadcastConfirm]=useState(false);
  /* "Todo meu WhatsApp": lista transitória para conferir/desligar/
   * disparar. Nunca vira lead nem é salva em banco/servidor/log
   * (condição do Andre). Única exceção: durante o envio pelo
   * celular, o andamento fica só neste aparelho para retomar sem
   * duplicar, apagado ao concluir. null = lista de leads. */
  const [broadcastWhatsapp,setBroadcastWhatsapp]=useState<{nome:string;telefone:string;chatId:string;incluidoLista?:boolean;ambiguoLista?:boolean}[]|null>(null);
  const [broadcastWhatsappBusy,setBroadcastWhatsappBusy]=useState(false);
  /* Diagnóstico da carga (só contadores/fonte/sessão, sem nome nem
   * telefone): explica na tela uma lista vazia. Também transitório. */
  const [broadcastWhatsappDiag,setBroadcastWhatsappDiag]=useState<WhatsappChatsDiagnostics|null>(null);
  /* Modo "Só quem faltou" (Andre 25/12/2026): a exceção é só para
   * os 23 da lista dele. Ligado, o envio vai somente para os
   * incluídos da lista que ainda não receberam — todo o resto fica
   * desligado e fora do envio mesmo se um toggle for mexido. */
  const [broadcastOnlyMissing,setBroadcastOnlyMissing]=useState(false);
  /* Ocasião do botão de neve: só existe na janela da data (fuso
   * America/Sao_Paulo); calculado depois de montar para não
   * divergir da renderização do servidor. A ocasião do envio em
   * curso fica em broadcastOccasionId (padrão Natal, caminho antigo). */
  const [snowOccasion,setSnowOccasion]=useState<BroadcastOccasion|null>(null);
  const [broadcastOccasionId,setBroadcastOccasionId]=useState("natal");
  const [broadcastProgress,setBroadcastProgress]=useState("");
  const [ultimaTransm,setUltimaTransm]=useState<UltimaTransmissao|null>(null);
  useEffect(()=>{ if(broadcastOpen) void ultimaTransmissao().then(r=>setUltimaTransm(r.transmissao||null)).catch(()=>{}); },[broadcastOpen]);
  /* Registro p/ saber quem respondeu: só quem é lead entra; a lista
   * do WhatsApp pessoal continua transitória. */
  /* Aguarda e devolve aviso visível se falhar: registro nunca falha
   * em silêncio, e falha de registro nunca vira reenvio. */
  const registrarLeadsTransmissao=async(message:string,recipients:{nome:string;telefone:string}[]):Promise<string>=>{
    const canon=(v:string)=>{const d=String(v||"").replace(/\D/g,"");return d.length<=11&&d?"55"+d:d;};
    const byPhone=new Map(tenants.map(t=>[canon(tenantPhone(t)),t]));
    const matched=new Map<string,{leadId:string;nome:string;telefone:string}>();
    recipients.forEach(c=>{const t=byPhone.get(canon(c.telefone));if(t)matched.set(t.id,{leadId:t.id,nome:t.name,telefone:tenantPhone(t)});});
    if(!matched.size) return "";
    try{
      const r=await registrarTransmissao(message,[...matched.values()]);
      return r.error?" O registro da transmissão falhou — a mensagem foi, não reenvie por isso.":"";
    }catch{ return " O registro da transmissão falhou — a mensagem foi, não reenvie por isso."; }
  };
  /* Segundo plano NO CELULAR (decisão do Andre: PC fica para depois):
   * o envio anda pela tela com Wake Lock e notificação; se o app
   * for congelado/fechado, o estado guardado só neste aparelho
   * (nunca no BancoLead/banco/servidor) permite retomar sem
   * duplicar. É apagado ao concluir. */
  const [phoneSend,setPhoneSend]=useState<OccasionSendState|null>(null);
  const [phoneSending,setPhoneSending]=useState(false);
  const phoneStopRef=useRef(false);
  const phoneSendRef=useRef<OccasionSendState|null>(null);
  function persistPhoneSend(state:OccasionSendState|null){
    phoneSendRef.current=state;
    setPhoneSend(state);
    try{
      if(state) localStorage.setItem(OCCASION_SEND_STORAGE_KEY,JSON.stringify(state));
      else localStorage.removeItem(OCCASION_SEND_STORAGE_KEY);
    }catch{/* sem armazenamento local, segue só na tela */}
  }
  function notifyPhoneSend(title:string,body:string){
    try{
      if(typeof Notification==="undefined"||Notification.permission!=="granted") return;
      if(navigator.serviceWorker?.ready){
        void navigator.serviceWorker.ready.then(reg=>reg.showNotification(title,{body,tag:"bl-occasion-send"})).catch(()=>{ try{ new Notification(title,{body}); }catch{/* ok */} });
      }else{
        new Notification(title,{body});
      }
    }catch{/* notificação é aviso, nunca trava o envio */}
  }
  /* Reabriu o app com envio interrompido: reconhece, marca o
   * sub-lote que estava no ar como incerto (não reenvia) e abre a
   * tela já com quem recebeu desligado, para retomar. */
  useEffect(()=>{
    if(!isAdmin) return;
    let saved:OccasionSendState|null=null;
    try{ saved=parseOccasionSendState(localStorage.getItem(OCCASION_SEND_STORAGE_KEY)); }catch{ saved=null; }
    if(!saved) return;
    const interrupted=interruptOccasionSend(saved);
    persistPhoneSend(interrupted);
    setBroadcastWhatsapp(interrupted.recipients);
    setBroadcastWhatsappDiag(null);
    setBroadcastMsg(interrupted.message);
    setBroadcastOccasionId(interrupted.occasionId);
    setBroadcastOff(new Set([...interrupted.doneIds,...interrupted.uncertainIds].map(id=>"wa:"+id)));
    /* Envio interrompido que era só de quem faltou volta nesse modo:
     * a retomada segue só com os restantes da lista, sem religar
     * quem já recebeu nem trazer o resto de volta. */
    setBroadcastOnlyMissing(interrupted.recipients.length>0&&interrupted.recipients.every(c=>c.incluidoLista));
    setBroadcastConfirm(true);
    setBroadcastOpen(true);
    const rest=remainingRecipients(interrupted).length;
    const uncertain=uncertainRecipients(interrupted).length;
    setBroadcastProgress("Envio interrompido recuperado: "+interrupted.counts.sent+" enviada(s), "+interrupted.counts.skipped+" pulada(s), "+interrupted.counts.failed+" falha(s)"+" de "+interrupted.recipients.length+". Restam "+rest+" para enviar"+(uncertain?"; "+uncertain+" incerta(s) não serão reenviadas — confira no WhatsApp":"")+".");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[isAdmin]);
  /* Wake Lock durante todo o envio pelo celular, reacquirido ao
   * voltar para a tela; liberado ao terminar/parar. */
  useEffect(()=>{
    if(!phoneSending) return;
    let lock:{release:()=>Promise<void>}|null=null;
    let alive=true;
    const nav=navigator as Navigator&{wakeLock?:{request:(t:string)=>Promise<{release:()=>Promise<void>}>}};
    const acquire=()=>{
      if(document.visibilityState!=="visible") return;
      nav.wakeLock?.request("screen").then(l=>{ if(alive) lock=l; else void l.release().catch(()=>{}); }).catch(()=>{});
    };
    acquire();
    document.addEventListener("visibilitychange",acquire);
    window.addEventListener("pageshow",acquire);
    window.addEventListener("focus",acquire);
    return ()=>{
      alive=false;
      document.removeEventListener("visibilitychange",acquire);
      window.removeEventListener("pageshow",acquire);
      window.removeEventListener("focus",acquire);
      void lock?.release().catch(()=>{});
    };
  },[phoneSending]);
  /* Segundo plano pelo PC: id + contadores do trabalho no servidor
   * local do Andre. Só isso fica na tela — a lista nunca é salva. */
  const [broadcastJob,setBroadcastJob]=useState<BroadcastJobProgress|null>(null);
  useEffect(()=>{ setSnowOccasion(currentOccasion()); },[]);
  useEffect(()=>{
    if(!broadcastJob||broadcastJob.status==="concluido") return;
    const timer=setInterval(async()=>{
      const r=await getBroadcastJobProgress(broadcastJob.id).catch(()=>null);
      if(r?.job) setBroadcastJob(r.job);
    },5000);
    return ()=>clearInterval(timer);
  },[broadcastJob?.id,broadcastJob?.status]);
  /* Com a tela de progresso aberta, segura a tela acesa (Wake Lock).
   * Fechou o app, o envio segue no PC do mesmo jeito. */
  useEffect(()=>{
    if(!broadcastJob||broadcastJob.status==="concluido") return;
    let lock:{release:()=>Promise<void>}|null=null;
    const nav=navigator as Navigator&{wakeLock?:{request:(t:string)=>Promise<{release:()=>Promise<void>}>}};
    nav.wakeLock?.request("screen").then(l=>{lock=l;}).catch(()=>{});
    return ()=>{ lock?.release().catch(()=>{}); };
  },[broadcastJob?.id,broadcastJob?.status]);
  function closeBroadcast(){
    if(broadcastBusy) return;
    setBroadcastOpen(false);setBroadcastWhatsapp(null);setBroadcastWhatsappDiag(null);setBroadcastConfirm(false);setBroadcastOnlyMissing(false);
  }
  const isQualified=(t:Tenant)=>!t.finished&&!(t.missingInfo?.length);
  const inGroup=(t:Tenant,group:string)=>group==="todos"?true:group==="qualificados"?isQualified(t):group==="ativos"?!t.finished:group==="a-qualificar"?!t.finished&&!isQualified(t):t.finished;
  const broadcastList=tenants.filter(t=>validBotPhone(tenantPhone(t))&&(broadcastFinished||!t.finished))
    .sort((a,b)=> broadcastFinished
      ? (Number(a.finished)-Number(b.finished)) || a.name.localeCompare(b.name,"pt-BR")
      : 0);
  const [broadcastPending,setBroadcastPending]=useState<Record<string,{motivo:string;resumo:string}>>({});
  const [broadcastPendingBusy,setBroadcastPendingBusy]=useState(false);
  async function loadPending7d(){
    if(broadcastPendingBusy) return;
    setBroadcastPendingBusy(true);setBroadcastError("");
    try{
      const r=await getPending7d(broadcastList.map(t=>tenantPhone(t)));
      if(r.error){setBroadcastError(r.error);return;}
      const map:Record<string,{motivo:string;resumo:string}>={};
      const phones=new Set<string>();
      (r.pending||[]).forEach(x=>{ map[x.telefone]={motivo:x.motivo,resumo:x.resumo}; phones.add(x.telefone.replace(/\D/g,"")); });
      setBroadcastPending(map);
      // Seleciona só os pendentes; o resto desliga (dá pra religar no toggle).
      setBroadcastOff(new Set(broadcastList.filter(t=>{
        const d=tenantPhone(t).replace(/\D/g,"");
        const canon=d.length<=11?"55"+d:d;
        return !phones.has(canon);
      }).map(t=>t.id)));
      setNotice((r.pending||[]).length+" lead(s) pendente(s) nos últimos 7 dias selecionado(s).");
    }catch{ setBroadcastError("Não consegui consultar os pendentes agora."); }
    finally{ setBroadcastPendingBusy(false); }
  }
  async function loadWhatsappChats(occasionOverride?: BroadcastOccasion){
    if(broadcastWhatsappBusy||broadcastBusy||phoneSending) return;
    if(phoneSendRef.current){setBroadcastError("Há um envio interrompido guardado neste aparelho. Retome ou descarte ele antes de carregar a lista de novo, para não duplicar.");return;}
    setBroadcastWhatsappBusy(true);setBroadcastError("");
    try{
      const r=await getWhatsappChats();
      if(r.error){setBroadcastError(r.error);return;}
      const chats=r.chats||[];
      setBroadcastWhatsapp(chats);
      setBroadcastWhatsappDiag(r.diagnostics||null);
      // Nome repetido (ambíguo) nasce desligado: só entra se ele
      // ligar o registro certo na mão, nunca no automático.
      setBroadcastOff(new Set(chats.filter(c=>c.ambiguoLista).map(c=>"wa:"+c.chatId)));
      setBroadcastOnlyMissing(false);
      setBroadcastConfirm(false);
      // Texto base da ocasião vigente: preenche se vazio ou se ainda
      // é a base de outra ocasião (ex.: abriu no Natal, voltou no
      // Ano Novo pelo caminho antigo). Texto editado pelo Andre fica.
      const occasion=occasionOverride||snowOccasion||occasionById(broadcastOccasionId);
      setBroadcastOccasionId(occasion.id);
      if(!broadcastMsg.trim()||BROADCAST_OCCASIONS.some(o=>o.baseText===broadcastMsg.trim())) setBroadcastMsg(occasion.baseText);
      setNotice(chats.length+" conversa(s) individual(is) do seu WhatsApp carregada(s)"+(r.skippedGroups?" ("+r.skippedGroups+" grupo(s)/status/canal ficaram fora)":"")+". Confira a lista antes de enviar.");
    }catch{ setBroadcastError("Não consegui listar as conversas do WhatsApp agora. Confira o servidor e o túnel."); }
    finally{ setBroadcastWhatsappBusy(false); }
  }
  /* Botão de neve (Andre 25/12): aparece só na janela da ocasião,
   * abre direto o modo "Todo meu WhatsApp" com o texto base dela e
   * já carrega a lista transitória. Ele confere, desliga quem
   * quiser e decide o envio; nada é salvo no BancoLead. */
  function openOccasionWhatsapp(occasion: BroadcastOccasion){
    if(broadcastBusy) return;
    setBroadcastError("");setBroadcastConfirm(false);setBroadcastOff(new Set());setBroadcastOnlyMissing(false);setBroadcastProgress("");
    setBroadcastWhatsapp([]);setBroadcastWhatsappDiag(null);
    setBroadcastOccasionId(occasion.id);
    setBroadcastMsg(occasion.baseText);
    setBroadcastOpen(true);
    void loadWhatsappChats(occasion);
  }
  /* Resumo do diagnóstico da carga, sem nome/telefone: fonte usada,
   * sessão/status e quantos ficaram fora e por quê. Com a lista
   * vazia, mostra também cada fonte tentada. */
  function whatsappDiagText(){
    const d=broadcastWhatsappDiag;
    if(!d) return "";
    const fonteLabel=d.fonte==="chats"?"conversas":d.fonte==="chats/overview"?"resumo de conversas":d.fonte==="contacts/all"?"contatos":"nenhuma fonte";
    const parts=[
      "Fonte: "+fonteLabel,
      "sessão "+(d.sessao||"?")+(d.statusSessao?" ("+d.statusSessao+")":"")+(d.sessaoTrocada?" — a configurada era "+d.sessaoConfigurada:""),
      d.totalBruto+" lida(s) no total",
    ];
    if(d.gruposStatus) parts.push(d.gruposStatus+" grupo(s)/status/canal fora");
    if(d.cus||d.lid) parts.push(d.cus+" com telefone · "+d.lid+" oculta(s) (@lid)");
    if(d.semTelefoneConhecido) parts.push(d.semTelefoneConhecido+" sem telefone conhecido (entram pelo ID da conversa)");
    if(d.semNomeFora) parts.push(d.semNomeFora+" sem nome fora");
    if(d.excluidosNome) parts.push(d.excluidosNome+" excluído(s) por nome fora");
    if(d.empresasFora) parts.push(d.empresasFora+" empresa(s) fora");
    if(d.incluidosListaTotal) parts.push("incluídos da sua lista: "+d.incluidosLista+" de "+d.incluidosListaTotal);
    if(d.incluidosAmbiguos?.length) parts.push("nome repetido, conferir na lista: "+d.incluidosAmbiguos.join(", "));
    if(d.incluidosNaoEncontrados?.length) parts.push("não encontrados: "+d.incluidosNaoEncontrados.join(", "));
    if(d.idInvalido) parts.push(d.idInvalido+" ID(s) inválido(s) fora");
    if(d.duplicados) parts.push(d.duplicados+" duplicada(s) unida(s)");
    if(d.bloqueados) parts.push(d.bloqueados+" bloqueado(s) fora");
    if(d.proprio) parts.push("seu próprio número fora");
    let text=parts.join(" · ")+".";
    if(!broadcastWhatsapp?.length&&d.tentativas.length){
      text+=" Tentativas: "+d.tentativas.map(t=>t.fonte+" na sessão "+t.sessao+": "+t.totalBruto+" lida(s), "+t.validos+" válida(s)"+(t.httpStatus&&t.httpStatus!==200?" (HTTP "+t.httpStatus+")":"")).join("; ")+".";
      text+=" Confira no servidor se a sessão do WhatsApp está WORKING e com as conversas carregadas, e tente de novo.";
    }
    return text;
  }
  const broadcastOn=broadcastList.filter(t=>!broadcastOff.has(t.id));
  /* No modo "Só quem faltou", quem recebe é só incluído da lista
   * não desligado — trava na derivação, não só no toggle. */
  const broadcastWhatsappOn=broadcastOnlyMissing
    ? onlyMissingRecipients(broadcastWhatsapp||[],broadcastOff)
    : (broadcastWhatsapp||[]).filter(c=>!broadcastOff.has("wa:"+c.chatId));
  const broadcastMissingFound=selectableMissingCount(broadcastWhatsapp||[]);
  const broadcastMissingAmbiguous=(broadcastWhatsapp||[]).filter(c=>c.incluidoLista&&c.ambiguoLista).length;
  const broadcastMissingTotal=broadcastWhatsappDiag?.incluidosListaTotal||23;
  function selectOnlyMissing(){
    if(!broadcastWhatsapp||broadcastBusy||phoneSending) return;
    // Desliga todo o resto; quem é da lista e já estava desligado
    // (já recebeu/incerto/manual) continua desligado.
    setBroadcastOff(prev=>offIdsForOnlyMissing(broadcastWhatsapp,prev));
    setBroadcastOnlyMissing(true);
    setBroadcastConfirm(false);
    setBroadcastError("");
  }
  function clearOnlyMissing(){
    setBroadcastOnlyMissing(false);
    setBroadcastOff(new Set());
    setBroadcastConfirm(false);
  }
  const broadcastTotalList=broadcastWhatsapp?broadcastWhatsapp.length:broadcastList.length;
  const broadcastTotalOn=broadcastWhatsapp?broadcastWhatsappOn.length:broadcastOn.length;
  /* Envio "Todo meu WhatsApp": mensagem literal, só {nome} vira o
   * primeiro nome certo (nada é salvo no BancoLead), em lotes de
   * 25. Cada lote anda sozinho em sub-lotes sequenciais de 5, com
   * progresso na tela. Quem já recebeu é desligado na lista a cada
   * sub-lote; se um sub-lote falhar, para e reporta, sem repetir
   * quem já recebeu nem sub-lote concluído. */
  async function sendWhatsappBroadcastNow(resumeState?:OccasionSendState){
    const message=(resumeState?.message||broadcastMsg).trim();
    if(!message){setBroadcastError("Escreva a mensagem que vai para todo o seu WhatsApp. Use {nome} para o primeiro nome de cada pessoa.");return;}
    const occasionId=resumeState?.occasionId||broadcastOccasionId;
    let state=resumeState?resumeOccasionSend(resumeState):newOccasionSendState(occasionId,message,[...broadcastWhatsappOn]);
    if(!state.recipients.length){setBroadcastError("Ninguém selecionado para receber.");return;}
    // Permissão de notificação ao disparar: avisa ao terminar/parar.
    try{
      if("Notification" in window&&Notification.permission==="default") await Notification.requestPermission().catch(()=>{});
    }catch{/* segue sem notificação */}
    phoneStopRef.current=false;
    setPhoneSending(true);
    state={...state,status:"enviando",lastError:undefined};
    persistPhoneSend(state);
    setBroadcastWhatsapp(state.recipients);
    const total=state.recipients.length;
    const summary=(st:OccasionSendState)=>st.counts.sent+" enviada(s), "+st.counts.skipped+" pulada(s), "+st.counts.failed+" falha(s)"+" de "+total;
    try{
      while(!isOccasionSendComplete(state)){
        if(phoneStopRef.current){
          state={...state,status:"parado",inflightIds:[]};
          persistPhoneSend(state);
          setBroadcastProgress("Envio parado por você: "+summary(state)+". Restam "+remainingRecipients(state).length+" — retome quando quiser, quem já recebeu não recebe de novo.");
          notifyPhoneSend("BancoLead — envio parado",summary(state)+". Restam "+remainingRecipients(state).length+" para retomar.");
          return;
        }
        const remaining=remainingRecipients(state);
        const batches=chunkBroadcast(remaining,25,5);
        const batch=batches[0][0];
        const processedBefore=total-remaining.length;
        const batchNo=Math.floor(processedBefore/25)+1;
        const batchesTotal=Math.ceil(total/25);
        const subNo=Math.floor((processedBefore%25)/5)+1;
        const subsTotal=Math.min(5,Math.ceil((total-(batchNo-1)*25)/5));
        state={...state,inflightIds:batch.map(c=>c.chatId)};
        persistPhoneSend(state);
        setBroadcastProgress("Enviando pelo celular… "+processedBefore+" de "+total+" (lote "+batchNo+" de "+batchesTotal+", sub-lote "+subNo+" de "+subsTotal+") · "+summary(state));
        let r;
        try{ r=await sendBroadcast(message,batch.map(c=>({telefone:c.telefone,nome:c.nome,chatId:c.chatId,incluidoLista:c.incluidoLista===true}))); }
        catch{ r={error:"Não consegui falar com o BancoImob para enviar."}; }
        if(r.error){
          // Sub-lote no ar com erro é incerto: pode ter recebido.
          // Não reenvia automaticamente; segue na retomada com os demais.
          state={...interruptOccasionSend(state),status:"erro",lastError:r.error};
          persistPhoneSend(state);
          setBroadcastOff(new Set([...state.doneIds,...state.uncertainIds].map(id=>"wa:"+id)));
          const uncertain=uncertainRecipients(state);
          setBroadcastError("Parei no lote "+batchNo+" de "+batchesTotal+": "+r.error+" "+summary(state)+". O sub-lote que estava no ar ("+uncertain.map(c=>c.nome||"sem nome").join(", ")+") ficou incerto e não será reenviado — confira no WhatsApp. Retome para enviar aos demais.");
          setBroadcastProgress("");
          notifyPhoneSend("BancoLead — envio parou por erro",summary(state)+". Abra o app para retomar sem duplicar.");
          return;
        }
        if(!(r.results||[]).length&&batch.length){
          state={...interruptOccasionSend(state),status:"erro",lastError:"Envio sem confirmação por pessoa."};
          persistPhoneSend(state);
          setBroadcastOff(new Set([...state.doneIds,...state.uncertainIds].map(id=>"wa:"+id)));
          setBroadcastError("O envio voltou sem confirmação por pessoa, então o sub-lote no ar ficou incerto e não será reenviado. "+summary(state)+". Retome para enviar aos demais.");
          setBroadcastProgress("");
          notifyPhoneSend("BancoLead — envio parou sem confirmação",summary(state)+". Abra o app para retomar.");
          return;
        }
        state=applySubBatchResult(state,batch,r);
        persistPhoneSend(state);
        setBroadcastOff(new Set([...state.doneIds,...state.uncertainIds].map(id=>"wa:"+id)));
        setBroadcastProgress("Enviando pelo celular… "+(total-remainingRecipients(state).length)+" de "+total+" (lote "+batchNo+" de "+batchesTotal+") · "+summary(state));
      }
      const uncertain=uncertainRecipients(state);
      const finalText="Envio terminou: "+summary(state)+"."+(uncertain.length?" "+uncertain.length+" incerta(s) ("+uncertain.map(c=>c.nome||"sem nome").join(", ")+") não foram reenviadas — confira no WhatsApp.":"")+(state.failedIds.length?" Toque em retomar para tentar só as falhas de novo.":"");
      // Com falha confirmada, o estado local fica para retomar só
      // as falhas; sem falha, concluiu e o estado é apagado.
      persistPhoneSend(state.failedIds.length?{...state,status:"parado",inflightIds:[]}:null);
      const avisoRegistro=await registrarLeadsTransmissao(message,state.recipients.filter(c=>state.doneIds.includes(c.chatId)));
      setBroadcastProgress(finalText+avisoRegistro);
      setNotice(finalText+avisoRegistro);
      notifyPhoneSend("BancoLead — envio terminou",summary(state)+(uncertain.length?". "+uncertain.length+" incerta(s) para conferir no WhatsApp.":".")+avisoRegistro);
      if(!state.failedIds.length) setBroadcastConfirm(false);
    }finally{
      setPhoneSending(false);
    }
  }
  function stopPhoneSend(){
    phoneStopRef.current=true;
    setBroadcastProgress("Parando depois do sub-lote atual… quem já recebeu não recebe de novo.");
  }
  function discardPhoneSend(){
    if(phoneSending) return;
    persistPhoneSend(null);
    setBroadcastProgress("");
    setBroadcastError("");
    setNotice("Envio interrompido descartado neste aparelho. Nada foi reenviado.");
  }
  /* Segundo plano pelo PC (pedido do Andre): a fila roda no servidor
   * local dele, ao lado do WAHA. Disparou, pode fechar o app; o
   * progresso aparece aqui enquanto a tela estiver aberta e o push
   * avisa quando terminar. O envio pela tela continua como reserva. */
  async function startBackgroundBroadcast(){
    if(broadcastBusy||!broadcastWhatsappOn.length) return;
    const message=broadcastMsg.trim();
    if(!message){setBroadcastError("Escreva a mensagem base antes de enviar.");return;}
    setBroadcastBusy(true);setBroadcastError("");
    try{
      // Pede permissão de notificação para o aviso de término (push).
      if("Notification" in window&&Notification.permission==="default"){
        await Notification.requestPermission().catch(()=>{});
      }
      const r=await startBroadcastJob(message,broadcastWhatsappOn.map(c=>({telefone:c.telefone,nome:c.nome,chatId:c.chatId,incluidoLista:c.incluidoLista===true})));
      if(r.error||!r.job){setBroadcastError(r.error||"O servidor do seu PC não aceitou o envio.");return;}
      setBroadcastJob(r.job);
      const avisoRegistro=await registrarLeadsTransmissao(message,broadcastWhatsappOn);
      setBroadcastConfirm(false);
      setNotice("Envio em segundo plano iniciado no seu PC para "+r.job.total+" pessoa(s). Pode fechar o app: ele continua sozinho e avisa por notificação quando terminar."+avisoRegistro);
    }catch{ setBroadcastError("Não consegui iniciar o envio em segundo plano agora."); }
    finally{ setBroadcastBusy(false); }
  }
  async function sendBroadcastNow(resumeState?:OccasionSendState){
    if(broadcastBusy||!broadcastTotalOn) return;
    setBroadcastBusy(true);setBroadcastError("");
    if(broadcastWhatsapp){
      try{ await sendWhatsappBroadcastNow(resumeState); }
      finally{ setBroadcastBusy(false); }
      return;
    }
    try{
      if(!broadcastMsg.trim()){setBroadcastError("Escreva a mensagem. Use {nome} para o primeiro nome de cada lead.");return;}
      /* Registro da transmissão grava no servidor ANTES do envio
       * (registrar=true): se falhar, nada sai e o erro aparece. */
      const r=await sendBroadcast(broadcastMsg.trim(),broadcastOn.map(t=>({telefone:tenantPhone(t),nome:t.name,leadId:t.id})),true);
      if(r.error){setBroadcastError(r.error+(r.registroAviso?" "+r.registroAviso:""));return;}
      /* Quem recebeu fica marcado como resposta sua (humano, verde)
       * no card. Sem results, não marca ninguém. */
      const canon=(v:string)=>{const d=String(v||"").replace(/\D/g,"");return d.length<=11&&d?"55"+d:d;};
      const okPhones=new Set((r.results||[]).filter(x=>x.ok).map(x=>canon(x.telefone||"")));
      const okNames=new Set((r.results||[]).filter(x=>x.ok&&!x.telefone).map(x=>x.nome));
      const received=broadcastOn.filter(t=>okPhones.has(canon(tenantPhone(t)))||okNames.has(t.name));
      const avisos:string[]=[];
      if(r.registroAviso) avisos.push(r.registroAviso);
      if((r.sent??0)>0&&!received.length) avisos.push("Não consegui casar quem recebeu para marcar no card — confira antes de reenviar.");
      if(received.length){
        const at=new Date().toISOString();
        setMarkedAt(prev=>{const next={...prev};received.forEach(t=>{next[t.id]=at;});return next;});
        setMarkedStatus(prev=>{const next={...prev};received.forEach(t=>{next[t.id]="humano";});return next;});
        const marks=await Promise.allSettled(received.map(t=>markLastMessageSent(t.id,false,"humano")));
        if(marks.some(m=>m.status==="rejected"||m.value?.error)) avisos.push("A marcação de respondido no card falhou — a mensagem foi, não reenvie por isso.");
      }
      setNotice("Mensagem enviada para "+(r.sent??0)+" lead(s)"+((r.failed??0)>0?"; "+r.failed+" falharam.":".")+(avisos.length?" "+avisos.join(" "):""));
      setBroadcastOpen(false);
    }catch{ setBroadcastError("Não consegui enviar agora. Confira o túnel WAHA e tente de novo."); }
    finally{ setBroadcastBusy(false); }
  }
  const [botBusyId,setBotBusyId]=useState("");
  const [historyLoading,setHistoryLoading]=useState(false);
  const [exitingId,setExitingId]=useState("");
  /* Render progressivo: primeira leva curta, resto entra ao rolar
   * (content-visibility no CSS cuida do custo de pintura dos demais). */
  const [renderCount,setRenderCount]=useState(36);
  const sentinelRef=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{setRenderCount(36);},[query,view]);
  useEffect(()=>{
    const el=sentinelRef.current;if(!el)return;
    const io=new IntersectionObserver((entries)=>{
      if(entries.some(e=>e.isIntersecting))setRenderCount(c=>c+36);
    },{rootMargin:"600px"});
    io.observe(el);return ()=>io.disconnect();
  },[tenants.length,renderCount,query]);
  /* "Bot (todas)" NÃO é uma trava por cima dos individuais: o estado efetivo
   * de cada lead é só a chavinha dele (bot_pausado). A geral é ação em massa
   * (set-all liga/desliga os individuais elegíveis) e a posição dela é
   * derivada: ligada só quando TODOS os elegíveis estão ligados. Tocar com
   * nem todos ligados = liga todos; tocar com todos ligados = desliga todos. */
  const botEligible=tenants.filter(t=>!t.finished&&validBotPhone(tenantPhone(t)));
  const botOnCount=botEligible.filter(t=>botState[t.id]).length;
  const botAllOn=botStatesLoaded&&botEligible.length>0&&botOnCount===botEligible.length;

  function openTunnelScreen(): Promise<boolean> {
    setTunnelError("");
    setTunnelOpen(true);
    getWahaTunnelUrl().then(r=>{ if(r.url) setTunnelValue(r.url); else if(r.error) setTunnelError(r.error); }).catch(()=>{});
    return new Promise(resolve=>{ tunnelResolveRef.current=resolve; });
  }
  function closeTunnelScreen(ok:boolean){
    setTunnelOpen(false);
    tunnelResolveRef.current?.(ok);
    tunnelResolveRef.current=null;
  }
  async function saveTunnelScreen(){
    const url=tunnelValue.trim().replace(/\/+$/,"");
    if(!/^https:\/\/[a-z0-9.-]+\.trycloudflare\.com$/i.test(url)){
      setTunnelError("Endereço inválido. Cole a URL HTTPS completa terminada em .trycloudflare.com.");
      return;
    }
    setTunnelBusy(true);setTunnelError("");
    try{
      const result=await saveWahaTunnelUrl(url);
      if(result.error){setTunnelError(result.error);return;}
      setTunnelValue(result.url||url);
      setNotice("Endereço do túnel WAHA salvo: "+(result.url||url));
      closeTunnelScreen(true);
    }catch{ setTunnelError("Não consegui salvar agora. Confira a conexão e tente de novo."); }
    finally{ setTunnelBusy(false); }
  }

  async function toggleBotGlobal(){
    if(botGlobalBusy||!botStatesLoaded||!botEligible.length) return;
    if(!navigator.onLine){setError("Bot (todas) precisa de internet: é uma ação em massa no servidor e não entra na fila offline. A chavinha individual de cada lead pode ser mexida offline.");return;}
    const next=!botAllOn;
    // Ao ligar, confirma a URL atual do túnel e salva no BancoImob antes da ação em massa.
    if(next) {
      if(!window.confirm("Ligar o bot para todos os leads elegíveis?")) return;
      setError("");
      if(!(await openTunnelScreen())) return;
    }
    setBotGlobalBusy(true);setError("");setNotice("");
    try{
      const r=await setBotAll(next);
      // Relê do banco: as chavinhas mostram o estado gravado, não o clique.
      const states=await refreshBotStates();
      if(r.error){setError(r.error);return;}
      const avisoTelefone = next && (r.excluidosTelefone ?? 0) > 0
        ? ` ${r.excluidosTelefone} lead${r.excluidosTelefone===1?"":"s"} não ${r.excluidosTelefone===1?"foi":"foram"} ativado${r.excluidosTelefone===1?"":"s"} porque o telefone está incompleto.`
        : "";
      const resumo = next
        ? `Bot ligado para ${r.alterados??0} conversa${(r.alterados??0)===1?"":"s"}.${avisoTelefone}`
        : `Pronto: ${r.alterados??0} conversa${(r.alterados??0)===1?"":"s"} pausada${(r.alterados??0)===1?"":"s"}.`;
      if(r.falhas){setError(`${resumo} Mas ${r.falhas} não salvou — confira as chavinhas e tente de novo.`);return;}
      // Divergência explicada pelos excluídos do servidor (ex.: lead manual
      // sem conversa no WhatsApp) não é erro; o resto é.
      const divergentes=botEligible.filter(t=>!!states[t.id]!==next).length;
      if(divergentes>(r.excluidosTotal??0)){setError(`${resumo} Mas ${divergentes} chavinha${divergentes===1?"":"s"} não ${divergentes===1?"mudou":"mudaram"} no banco — confira a lista e tente de novo.`);return;}
      pulse("global");setNotice(resumo);
    }catch{
      setError("Não consegui mudar o estado do bot agora. Recarregue a página e tente de novo.");
    }finally{setBotGlobalBusy(false);}
  }
  const selected=tenants.find(t=>t.id===selectedId);
  const selectedProfileId=selected?.profileId||"";
  const current=useMemo(()=>recommendations
    .filter(r=>selectedProfileId && r.profile_id===selectedProfileId)
    .sort((a,b)=>{
      const avail=(r:Recommendation)=>r.availability==="disponivel"?0:r.availability==="indisponivel"?2:1;
      const rank=(r:Recommendation)=>r.budgetStatus==="dentro"?0:r.budgetStatus==="acima"?2:1;
      return avail(a)-avail(b) || rank(a)-rank(b) || b.compatibility_score-a.compatibility_score;
    }),[recommendations,selectedProfileId]);
  /* Enviar o imóvel recomendado direto no WhatsApp do lead (Andre
   * 28/12/2026): toque envia, pelo mesmo canal WAHA/BancoImob do
   * broadcast, para um destinatário só. Link é o anúncio público do
   * BI com o corretor dono do lead — nunca a origem do portal. */
  async function sendRecommendation(item:Recommendation){
    if(!selected||sendingRecId)return;
    const phone=tenantPhone(selected);
    if(!validBotPhone(phone)){setError("Telefone do lead incompleto — corrija o número para enviar no WhatsApp.");return;}
    if(!navigator.onLine){setError("Sem conexão — o envio no WhatsApp precisa de internet.");return;}
    const firstName=selected.name.trim().split(/\s+/)[0]||"";
    const titulo=item.property?.titulo||"esse imóvel";
    const slug=(selected.ownerLabel||"").toLowerCase().includes("érica")||(selected.ownerLabel||"").toLowerCase().includes("erica")?"erica-bronca":"andre-bronca";
    const link=anuncioUrl(item.property_id)+"?corretor="+slug;
    const message=`Oi ${firstName}, separei esse imóvel pra você: ${titulo}${item.priceLabel?` — ${item.priceLabel}`:""}\n${link}`;
    setSendingRecId(item.id);setError("");setNotice("");haptic(10);
    try{
      const r=await sendBroadcast(message,[{telefone:phone,nome:selected.name,leadId:selected.id}]);
      if(r.error||r.sent!==1){
        setError(r.error||"Não consegui enviar no WhatsApp agora. Tente de novo.");
        return;
      }
      setSentRecIds(prev=>new Set(prev).add(item.id));
      const at=new Date().toISOString();
      setMarkedAt(prev=>({...prev,[selected.id]:at}));
      setMarkedStatus(prev=>({...prev,[selected.id]:"humano"}));
      void markLastMessageSent(selected.id,false,"humano").catch(()=>undefined);
      setNotice(`Enviado no WhatsApp de ${firstName}.`+(r.registroAviso?" "+r.registroAviso:""));
      haptic(14);
    }catch{
      setError("Não consegui enviar no WhatsApp agora. Tente de novo.");
    }finally{
      setSendingRecId("");
    }
  }
  /* Resumo do match no cartão da lista: quantos imóveis livres no
   * período (ou recomendados, sem período) cada lead tem agora. */
  const matchCountByProfile=useMemo(()=>{
    const map=new Map<string,{livres:number;total:number}>();
    recommendations.forEach(r=>{
      if(r.availability==="indisponivel")return;
      const entry=map.get(r.profile_id)||{livres:0,total:0};
      entry.total+=1;
      if(r.availability==="disponivel")entry.livres+=1;
      map.set(r.profile_id,entry);
    });
    return map;
  },[recommendations]);
  /* Cada lead tem o próprio perfil: abriu o detalhe de quem ainda não
   * tem, o perfil é criado sozinho e a tela recarrega já com match. */
  const ensuredProfileRef=useRef<ReadonlySet<string>>(new Set());
  useEffect(()=>{
    if(!detailOpen||!selectedId||selectedProfileId||!navigator.onLine)return;
    if(ensuredProfileRef.current.has(selectedId))return;
    ensuredProfileRef.current=new Set(ensuredProfileRef.current).add(selectedId);
    ensureLeadProfile(selectedId).then(r=>{if(r.success)router.refresh();}).catch(()=>undefined);
  },[detailOpen,selectedId,selectedProfileId,router]);
  /* Com o detalhe aberto, o match se atualiza sozinho: a cada minuto,
   * ao voltar para a aba/app e ao focar a janela — sem tocar em nada
   * enquanto há formulário ou menu aberto. */
  useEffect(()=>{
    if(!detailOpen)return;
    const tick=()=>{
      if(document.visibilityState==="visible"&&navigator.onLine&&!formKind&&!menuId)router.refresh();
    };
    const interval=window.setInterval(tick,60000);
    document.addEventListener("visibilitychange",tick);
    window.addEventListener("focus",tick);
    return ()=>{window.clearInterval(interval);document.removeEventListener("visibilitychange",tick);window.removeEventListener("focus",tick);};
  },[detailOpen,formKind,menuId,router]);
  const [hiddenIds,setHiddenIds]=useState<ReadonlySet<string>>(new Set());
  /* Depois do refresh do servidor a lista já reflete a verdade: os
   * cartões escondidos pelo desfazer pendente voltam a ser governados
   * pelos dados, não pelo estado local. */
  useEffect(()=>{setHiddenIds(new Set());},[tenants]);
  const normalizedQuery=normalizeSearch(query.trim());
  const queryDigits=query.replace(/\D/g,"");
  const visibleFiltered=tenants.filter(t=>{
    if(hiddenIds.has(t.id))return false;
    if(view==="bot"&&t.finished&&!normalizedQuery)return false;
    if(view==="leads"&&!showFinished&&!normalizedQuery&&t.finished)return false;
    if(view==="leads"&&folder&&!normalizedQuery){
      if(folder==="qualificados"&&!isQualified(t))return false;
      if(folder==="a-qualificar"&&(t.finished||isQualified(t)))return false;
    }
    if(view==="leads"&&foldersMode&&!folder&&!normalizedQuery)return false;
    if(!normalizedQuery&&specialDateFilter&&!tenantSpecialDates(t).some(d=>d.label===specialDateFilter))return false;
    if(onlyRecommended&&!(t.profileId&&matchCountByProfile.get(t.profileId)?.total))return false;
    if(!normalizedQuery)return true;
    const haystack=normalizeSearch([t.name,t.phone,t.email,t.title,...t.locations].join(" "));
    if(haystack.includes(normalizedQuery))return true;
    return queryDigits.length>=3&&(t.phone||"").replace(/\D/g,"").includes(queryDigits);
  });
  /* Pasta de cada lead, explícita na busca e no cartão: a busca varre
   * TODOS os leads, não só a pasta aberta. */
  const folderOf=(t:Tenant):"qualificados"|"a-qualificar"|"finalizados"=>
    t.finished?"finalizados":isQualified(t)?"qualificados":"a-qualificar";
  const FOLDER_LABEL={qualificados:"Qualificado","a-qualificar":"A qualificar",finalizados:"Finalizado"} as const;
  const searchMatches=normalizedQuery?visibleFiltered:[];
  const searchCounts={
    qualificados:searchMatches.filter(t=>folderOf(t)==="qualificados").length,
    "a-qualificar":searchMatches.filter(t=>folderOf(t)==="a-qualificar").length,
    finalizados:searchMatches.filter(t=>folderOf(t)==="finalizados").length,
  };
  /* Sugestões estilo Google: conforme digita, aparecem os leads que
   * casam (nome primeiro, depois telefone/praia), com a pasta de cada
   * um, e os termos de praia disponíveis para completar a busca. */
  type SearchSuggestion={kind:"lead",tenant:Tenant}|{kind:"term",term:string,count:number};
  const searchSuggestions:SearchSuggestion[]=(()=>{
    if(!normalizedQuery){
      return [...tenants].filter(t=>!hiddenIds.has(t.id))
        .sort((a,b)=>(b.lastActivityAt?new Date(b.lastActivityAt).getTime():0)-(a.lastActivityAt?new Date(a.lastActivityAt).getTime():0))
        .slice(0,5).map(tenant=>({kind:"lead" as const,tenant}));
    }
    const score=(t:Tenant)=>{
      const name=normalizeSearch(t.name);
      if(name.startsWith(normalizedQuery))return 0;
      if(name.split(/\s+/).some(w=>w.startsWith(normalizedQuery)))return 1;
      if(name.includes(normalizedQuery))return 2;
      if(queryDigits.length>=3&&(t.phone||"").replace(/\D/g,"").includes(queryDigits))return 3;
      return 4;
    };
    const leads=[...searchMatches]
      .sort((a,b)=>score(a)-score(b)||((b.lastActivityAt?new Date(b.lastActivityAt).getTime():0)-(a.lastActivityAt?new Date(a.lastActivityAt).getTime():0)))
      .slice(0,8).map(tenant=>({kind:"lead" as const,tenant}));
    const termCounts=new Map<string,number>();
    tenants.forEach(t=>t.locations.forEach(loc=>{
      if(normalizeSearch(loc).includes(normalizedQuery)&&normalizeSearch(loc)!==normalizedQuery)
        termCounts.set(loc,(termCounts.get(loc)||0)+1);
    }));
    const terms=[...termCounts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,3)
      .map(([term,count])=>({kind:"term" as const,term,count}));
    return [...leads,...terms];
  })();
  const pickSuggestion=(sug:SearchSuggestion)=>{
    setSearchActiveIdx(-1);
    if(sug.kind==="term"){setQuery(sug.term);searchInputRef.current?.focus();return;}
    setSearchFocused(false);
    searchInputRef.current?.blur();
    selectTenant(sug.tenant.id);
  };
  const visible=useMemo(()=>{
    const guestsOf=(t:Tenant)=>t.guests ?? (t.whatsapp?.adultos!=null?t.whatsapp.adultos+(t.whatsapp.criancas||0):null);
    const valueOf=(t:Tenant):number|null=>{
      if(sortKey==="nome")return null;
      if(sortKey==="periodo"){
        if(!t.checkin)return null;
        const periodDate=new Date(t.checkin+"T00:00:00");
        if(Number.isNaN(periodDate.getTime()))return null;
        const today=new Date();today.setHours(0,0,0,0);
        return Math.abs(periodDate.getTime()-today.getTime());
      }
      if(sortKey==="pessoas")return guestsOf(t);
      if(sortKey==="mensagem"){const at=markedAt[t.id]||t.lastMessageSentAt;return at?new Date(at).getTime():null;}
      if(sortKey==="qualificacao")return t.qualifiedFields;
      if(sortKey==="orcamento")return t.whatsapp?.orcamentoValor??t.budget??null;
      return t.lastActivityAt?new Date(t.lastActivityAt).getTime():null;
    };
    /* Padrão de cada critério: período/pessoas do menor pro maior;
     * mensagem/qualificação/atividade do maior pro menor (recente e
     * mais qualificado primeiro). Inverter troca o sentido. Sem valor
     * vai pro fim nos dois sentidos. */
    const base=sortKey==="periodo"||sortKey==="pessoas"||sortKey==="nome"||sortKey==="orcamento"?1:-1;
    return [...visibleFiltered].sort((a,b)=>{
      /* Quem tem promessa aberta vai em cima, com prioridade, em
       * qualquer ordenação/filtro/busca. */
      const pa=a.promessas?.length?0:1,pb=b.promessas?.length?0:1;
      if(pa!==pb)return pa-pb;
      if(sortKey==="nome")return a.name.localeCompare(b.name,"pt-BR",{sensitivity:"base"})*sortDir;
      const va=valueOf(a),vb=valueOf(b);
      if(va==null&&vb==null)return a.name.localeCompare(b.name,"pt-BR");
      if(va==null)return 1;
      if(vb==null)return -1;
      return (va-vb)*base*sortDir||a.name.localeCompare(b.name,"pt-BR");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[visibleFiltered.map(t=>t.id).join(","),sortKey,sortDir,markedAt]);
  const isWhatsapp = selected?.source === "whatsapp" || selected?.whatsapp != null;
  const whatsapp = selected?.whatsapp;
  const conversationKey = whatsapp?.conversationKey || null;

  // Histórico completo (opcional): só chama a rota quando há conversationKey.
  // Sem SUPABASE_SERVICE_ROLE_KEY no servidor a rota responde available:false e
  // a UI segue usando só as últimas mensagens sincronizadas em regras.
  useEffect(()=>{
    setFullMessages(null);
    if(!conversationKey || !selectedProfileId || !navigator.onLine){setHistoryLoading(false);return;}
    let cancelled=false;setHistoryLoading(true);
    fetch(`/api/whatsapp-history?profileId=${encodeURIComponent(selectedProfileId)}`)
      .then((response)=>response.json())
      .then((payload)=>{
        if(cancelled) return;
        if(payload?.available && Array.isArray(payload.messages) && payload.messages.length) {
          setFullMessages(payload.messages.filter((item: { message?: unknown })=>typeof item?.message === "string" && item.message.length > 0));
        }
      })
      .catch(()=>{ /* rota indisponível: segue com o resumo sincronizado */ })
      .finally(()=>{if(!cancelled)setHistoryLoading(false);});
    return ()=>{cancelled=true;};
  },[conversationKey, selectedProfileId]);

  // Botão Ativar/Pausar IA já abre no estado real gravado no banco.
  const selectedPhone = selected?.phone || whatsapp?.phone || "";
  const selectedIdForBot = selected?.id || "";
  useEffect(()=>{
    if(!selectedPhone || !selectedIdForBot || !validBotPhone(selectedPhone) || selected?.finished || !navigator.onLine) return;
    if(pendingOps.some(o=>o.type==="bot"&&o.leadId===selectedIdForBot))return; // pendência manda na tela
    let cancelled=false;
    getBotActive(selectedPhone)
      .then((r)=>{ if(!cancelled) setBotState(prev=>({...prev,[selectedIdForBot]:r.active})); })
      .catch(()=>{ /* sem estado: botão fica em Ativar */ });
    return ()=>{cancelled=true;};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[selectedPhone, selectedIdForBot]);

  // Chavinhas: estado do bot de todos os leads, relido do banco.
  async function refreshBotStates():Promise<Record<string,boolean>>{
    const pendingBot:Record<string,boolean>={};
    pendingOps.filter(o=>o.type==="bot").forEach(o=>{pendingBot[o.leadId]=o.payload.active===true;});
    if(!navigator.onLine){
      // Offline: estado salvo no snapshot + chavinhas já mexidas na fila.
      const snap=accountId?await getOfflineSnapshot(accountId).catch(()=>null):null;
      const next:Record<string,boolean>={...(snap?.botState||{}),...pendingBot};
      tenants.forEach(t=>{if(t.finished||!validBotPhone(tenantPhone(t)))next[t.id]=false;});
      setBotState(prev=>({...prev,...next}));
      setBotStatesLoaded(true);
      return next;
    }
    const phones=tenants.map(t=>tenantPhone(t)).filter(Boolean);
    const bot=phones.length
      ? await getBotStatesVerified(phones).catch(()=>({ok:false,states:{} as Record<string,boolean>}))
      : {ok:true,states:{} as Record<string,boolean>};
    if(!bot.ok){
      // Ponte fora do ar: vale o estado salvo, nada é sobrescrito
      // com "tudo desligado" chutado.
      const snap=accountId?await getOfflineSnapshot(accountId).catch(()=>null):null;
      const next:Record<string,boolean>={...(snap?.botState||{}),...pendingBot};
      tenants.forEach(t=>{if(t.finished||!validBotPhone(tenantPhone(t)))next[t.id]=false;});
      setBotState(prev=>({...prev,...next}));
      setBotStatesLoaded(true);
      return next;
    }
    const states=bot.states;
    const next:Record<string,boolean>={};
    tenants.forEach(t=>{
      let phone=tenantPhone(t).replace(/\D/g,"");
      if(phone.length===10||phone.length===11)phone="55"+phone;
      // Telefone incompleto ou pedido finalizado nunca aparece ligado.
      next[t.id]=validBotPhone(tenantPhone(t))&&!t.finished&&phone in states?!!states[phone]:false;
    });
    /* Bot/botão desativou: transição ligado->desligado vira item do
     * sino (neste aparelho, 7 dias). Primeira leitura não gera nada. */
    try{
      const prev=JSON.parse(localStorage.getItem("bl-bot-states")||"null") as Record<string,boolean>|null;
      if(prev){
        const events=JSON.parse(localStorage.getItem("bl-bot-off-events")||"[]") as {leadId:string;name:string;em:string}[];
        const hoje=new Date().toISOString().slice(0,10);
        tenants.forEach(t=>{
          if(prev[t.id]&&!next[t.id]&&!t.finished&&!events.some(e=>e.leadId===t.id&&e.em.slice(0,10)===hoje))
            events.unshift({leadId:t.id,name:t.name,em:new Date().toISOString()});
        });
        localStorage.setItem("bl-bot-off-events",JSON.stringify(events.slice(0,30)));
      }
      localStorage.setItem("bl-bot-states",JSON.stringify(next));
    }catch{/* sino é apoio, nunca trava a lista */}
    if(accountId)void saveOfflineSnapshot(accountId,{botState:next}).catch(()=>undefined);
    const display={...next,...pendingBot};
    setBotState(prev=>({...prev,...display}));
    setBotStatesLoaded(true);
    return display;
  }
  const tenantPhonesKey = tenants.map(t=>tenantPhone(t)).join(",");
  /* Pendência de chavinha manda na tela também depois de recarregar
   * offline: sem isto, a leitura do snapshot (antes da fila carregar)
   * mostrava o estado salvo velho por cima da pendência. */
  const pendingBotKey = pendingOps.filter(o=>o.type==="bot").map(o=>`${o.leadId}:${o.payload.active===true}`).join(",");
  useEffect(()=>{
    refreshBotStates().catch(()=>undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[tenantPhonesKey,pendingBotKey]);

  const messages = fullMessages ?? whatsapp?.ultimasMensagens ?? [];

  const qualification = useMemo(()=>{
    if(!selected) return { confirmed: [] as string[], missing: [] as string[] };
    const confirmed: string[] = [];
    const missing: string[] = [];
    if(selected.checkin && selected.checkout) confirmed.push(`Datas: ${formatDateBR(selected.checkin)} a ${formatDateBR(selected.checkout)}`);
    else missing.push("datas da viagem");
    const guests = selected.guests ?? (whatsapp?.adultos != null ? (whatsapp.adultos + (whatsapp.criancas || 0)) : null);
    if(guests != null) confirmed.push(`Hóspedes: ${guests} pessoa${guests === 1 ? "" : "s"}${whatsapp?.adultos != null ? ` (${whatsapp.adultos} adulto${whatsapp.adultos === 1 ? "" : "s"}${whatsapp.criancas ? `, ${whatsapp.criancas} criança${whatsapp.criancas === 1 ? "" : "s"}` : ""})` : ""}`);
    else missing.push("nº de hóspedes");
    const budget = tenantBudget(selected);
    if(budget) confirmed.push(`Orçamento: ${budget}`);
    else missing.push("orçamento");
    if(selected.locations.length) confirmed.push(`Localização: ${selected.locations.join(", ")}`);
    else missing.push("localização");
    if(selected.bedrooms != null) confirmed.push(`Dormitórios: a partir de ${selected.bedrooms}`);
    else missing.push("nº de quartos");
    if(selected.beachDistance != null) confirmed.push(selected.beachDistance === 0 ? "Praia: pé na areia" : `Praia: até ${selected.beachDistance} m`);
    if(whatsapp?.pet === true) confirmed.push("Pet: sim");
    if(whatsapp?.pet === false) confirmed.push("Pet: não");
    if(whatsapp?.acessibilidade === true) confirmed.push("Acessibilidade necessária");
    return { confirmed, missing };
  },[selected, whatsapp]);

  async function toggleBot(tenant:Tenant) {
    if(botBusyId||botGlobalBusy) return;
    const phone=tenantPhone(tenant);
    if(tenant.finished){setError("Pedido finalizado: reabra o pedido para ativar o bot deste lead.");return;}
    if(!validBotPhone(phone)){setError(`Telefone de ${tenant.name} incompleto ou inválido: corrija o número no menu ⋯ → Editar o lead para poder ligar o bot.`);return;}
    const previous=botState[tenant.id]??false;
    const next=!previous;
    if(next && isAdmin) {
      setError("");
      if(!(await openTunnelScreen())) return;
    }
    const queueBot=async()=>{
      if(!accountId)throw new Error("sem conta");
      await enqueueOfflineOp({accountId,type:"bot",leadId:tenant.id,leadName:tenant.name,
        payload:{phone,active:next},base:{phone,active:previous}});
    };
    setBotBusyId(tenant.id);setError("");setNotice("");
    setBotState(prev=>({...prev,[tenant.id]:next})); // otimista; reverte se falhar
    if(!navigator.onLine){
      try{
        await queueBot();haptic(8);
        setNotice(`Sem conexão: chavinha de ${tenant.name} guardada na fila (${next?"ligar":"pausar"} o bot). Sincroniza quando a internet voltar — isso só grava o estado, não dispara mensagem.`);
      }catch{
        setBotState(prev=>({...prev,[tenant.id]:previous}));
        setError("Não consegui guardar a chavinha na fila offline deste aparelho. Tente de novo.");
      }finally{setBotBusyId("");}
      return;
    }
    try{
      const r=await setBotActive(phone,next);
      if(r.error){
        if(/Não consegui falar/i.test(r.error)){
          await queueBot().catch(()=>undefined);
          setNotice(`Sem conexão com o servidor: chavinha de ${tenant.name} ficou na fila e sincroniza quando voltar.`);
          return;
        }
        setBotState(prev=>({...prev,[tenant.id]:previous}));
        setError(r.error);return;
      }
      // Relê do banco: a chavinha mostra o estado gravado, não o clique.
      const check=await getBotActive(phone).catch(()=>null);
      setBotState(prev=>({...prev,[tenant.id]:check?check.active:next}));
      pulse(tenant.id);haptic(8);
      setNotice(next
        ? `Bot ativado para ${tenant.name}: as próximas mensagens dele no WhatsApp serão respondidas automaticamente.`
        : `Bot pausado para ${tenant.name}: você assume a conversa.`);
    }catch{
      // Falha de rede: mantém na fila em vez de perder a ação.
      try{
        await queueBot();
        setNotice(`Sem conexão com o servidor: chavinha de ${tenant.name} ficou na fila e sincroniza quando voltar.`);
      }catch{
        setBotState(prev=>({...prev,[tenant.id]:previous}));
        setError("Não consegui mudar a chavinha agora. Tente de novo.");
      }
    }finally{setBotBusyId("");}
  }

  function openMenu(tenant:Tenant,btn:HTMLButtonElement) {
    if(menuId===tenant.id&&!menuClosing){closeMenu();return;}
    window.clearTimeout(menuCloseTimer.current);setMenuClosing(false);
    menuBtnRef.current=btn;
    placeMenu(btn);
    setSwipeOpen(null);
    setMenuId(tenant.id);
    const phone=tenant.phone||tenant.whatsapp?.phone||"";
    if(phone&&botState[tenant.id]===undefined&&navigator.onLine){
      getBotActive(phone).then(r=>setBotState(prev=>({...prev,[tenant.id]:r.active}))).catch(()=>undefined);
    }
  }

  /* Fundo travado enquanto menu/popup/formulário está aberto; fechar (ou
   * desmontar) destrava restaurando o overflow anterior do body. */
  useSwipeDismiss(menuPanelRef,closeMenu,!!menuId);
  const overlayOpen=!!menuId||detailOpen||!!formKind||!!waBriefingId;
  useEffect(()=>{
    /* Trava o fundo só com overlay aberto e SEMPRE destrava ao fechar/
     * desmontar. Antes restaurava o valor anterior capturado: se uma
     * remontagem (refresh) capturasse "hidden" como anterior, a página
     * ficava travada para sempre — um dos jeitos da rolagem "não
     * funcionar" depois de abrir/fechar menu ou popup. */
    document.body.style.overflow=overlayOpen?"hidden":"";
    return ()=>{document.body.style.overflow="";};
  },[overlayOpen]);
  useEffect(()=>{
    if(!detailOpen&&!formKind)return;
    const onKey=(e:KeyboardEvent)=>{
      if(e.key!=="Escape")return;
      if(formKind)closeForm();else closeDetail();
    };
    window.addEventListener("keydown",onKey);
    return ()=>window.removeEventListener("keydown",onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[detailOpen,formKind,detailClosing,formClosing]);

  useEffect(()=>{
    if(!menuId)return;
    const onKey=(e:KeyboardEvent)=>{if(e.key==="Escape")closeMenu();};
    const onResize=()=>{if(menuBtnRef.current)placeMenu(menuBtnRef.current);};
    window.addEventListener("keydown",onKey);
    window.addEventListener("resize",onResize);
    return ()=>{window.removeEventListener("keydown",onKey);window.removeEventListener("resize",onResize);};
  },[menuId]);

  function openForm(kind:"edit"|"features",tenant:Tenant,openContratual=false) {
    window.clearTimeout(closeTimerRef.current);setFormClosing(false);
    closeMenu();setFormKind(kind);setFormTenantId(tenant.id);setError("");
    setContratualOpen(openContratual);
    /* Dados contratuais: nome/e-mail nascem sugeridos do cadastro,
     * editáveis aqui sem sobrescrever o cadastro principal. */
    const dc=normalizeDadosContratuais(tenant.dadosContratuais);
    setForm(kind==="edit"?{
      name:tenant.name,phone:tenant.phone||"",email:tenant.email||"",notes:tenant.notes||"",
      dc_nome:dc.nome||tenant.name,dc_estadoCivil:dc.estadoCivil,dc_profissao:dc.profissao,
      dc_endereco:dc.endereco,dc_rg:dc.rg,dc_cpf:dc.cpf,dc_bairro:dc.bairro,dc_cep:dc.cep,
      dc_email:dc.email||tenant.email||"",
    }:{
      locations:tenant.locations.join(", "),guests:tenant.guests?.toString()||"",
      adultos:tenant.people?.adultos??tenant.whatsapp?.adultos??(tenant.guests?Math.max(1,tenant.guests-(tenant.people?.criancas??tenant.whatsapp?.criancas??0)):1),
      criancas:tenant.people?.criancas??tenant.whatsapp?.criancas??0,
      checkin:tenant.checkin||"",checkout:tenant.checkout||"",
      budget:tenant.budget?.toString()||"",bedrooms:tenant.bedrooms?.toString()||"",
      suites:tenant.suites?.toString()||"",beachDistance:tenant.beachDistance?.toString()||"",
      piscina:!!tenant.amenities?.piscina,churrasqueira:!!tenant.amenities?.churrasqueira,
      areaGourmet:!!tenant.amenities?.area_gourmet,servicoPraia:!!tenant.amenities?.servico_praia,
      preferences:tenant.preferences||"",
    });
  }

  async function saveForm() {
    if(busy)return; // trava duplo clique
    const tenant=tenants.find(t=>t.id===formTenantId);
    if(!tenant||!formKind)return;
    const kind=formKind;
    const text=(key:string)=>String(form[key]??"");
    const dadosContratuais:DadosContratuais={
      nome:text("dc_nome"),estadoCivil:text("dc_estadoCivil"),profissao:text("dc_profissao"),
      endereco:text("dc_endereco"),rg:text("dc_rg"),cpf:text("dc_cpf"),bairro:text("dc_bairro"),
      cep:text("dc_cep"),email:text("dc_email"),
    };
    const fields=kind==="edit"
      ? {name:text("name"),phone:text("phone"),email:text("email"),notes:text("notes"),dadosContratuais}
      : {locations:text("locations"),guests:text("guests"),adultos:Number(form.adultos??1),criancas:Number(form.criancas??0),checkin:text("checkin"),checkout:text("checkout"),
          budget:text("budget"),bedrooms:text("bedrooms"),suites:text("suites"),beachDistance:text("beachDistance"),
          piscina:!!form.piscina,churrasqueira:!!form.churrasqueira,areaGourmet:!!form.areaGourmet,
          servicoPraia:!!form.servicoPraia,preferences:text("preferences")};
    if(kind==="edit"&&!text("name").trim()){setError("Informe o nome do lead.");return;}
    if(kind==="features"&&!tenant.profileId&&!navigator.onLine){setError("Conecte-se à internet para adicionar as primeiras informações deste pedido.");return;}
    if(kind==="features"&&text("checkin")&&text("checkout")&&text("checkin")>=text("checkout")){
      setError("O check-out precisa ser posterior ao check-in.");return;
    }
    const baseFields=kind==="edit"
      ? {name:tenant.name,phone:tenant.phone||"",email:tenant.email||"",notes:tenant.notes||"",
         dadosContratuais:normalizeDadosContratuais(tenant.dadosContratuais)}
      : {locations:tenant.locations.join(", "),guests:tenant.guests?.toString()||"",...(tenant.people ? {adultos:tenant.people.adultos,criancas:tenant.people.criancas} : {}),
          checkin:tenant.checkin||"",checkout:tenant.checkout||"",budget:tenant.budget?.toString()||"",
          bedrooms:tenant.bedrooms?.toString()||"",suites:tenant.suites?.toString()||"",
          beachDistance:tenant.beachDistance?.toString()||"",piscina:!!tenant.amenities?.piscina,
          churrasqueira:!!tenant.amenities?.churrasqueira,areaGourmet:!!tenant.amenities?.area_gourmet,
          servicoPraia:!!tenant.amenities?.servico_praia,preferences:tenant.preferences||""};
    const queueEdit=async()=>{
      if(!accountId)throw new Error("sem conta");
      await enqueueOfflineOp({accountId,type:kind,leadId:tenant.id,leadName:tenant.name,
        payload:kind==="edit"?{fields}:{profileId:tenant.profileId,fields},base:{fields:baseFields}});
    };
    setBusy(true);setError("");
    if(!navigator.onLine){
      try{
        await queueEdit();closeForm();haptic(8);
        setNotice(`Sem conexão: edição de ${tenant.name} guardada na fila. Sincroniza quando a internet voltar.`);
      }catch{setError("Não consegui guardar a edição na fila offline deste aparelho. Tente de novo.");}
      setBusy(false);return;
    }
    try{
      const r=kind==="edit"
        ? await updateLead(tenant.id,fields as {name:string;phone:string;email:string;notes:string;dadosContratuais:DadosContratuais})
        : await updateLeadCharacteristics(tenant.profileId,fields as Parameters<typeof updateLeadCharacteristics>[1],tenant.id);
      if(r.error){setError(r.error);return;}
      closeForm();haptic(8);celebrate();
      setNotice(kind==="edit"?`Lead ${tenant.name} atualizado.`:`Informações de ${tenant.name} atualizadas.`);
      router.refresh();
    }catch{
      // Falha de rede: edição vai para a fila, sem perder o que foi digitado.
      try{
        await queueEdit();closeForm();haptic(8);
        setNotice(`Sem conexão com o servidor: edição de ${tenant.name} ficou na fila e sincroniza quando voltar.`);
      }catch{setError("Não consegui salvar agora. Tente de novo.");}
    }finally{setBusy(false);}
  }

  /* Desfazer de verdade: finalizar/reabrir grava no servidor na hora,
   * o cartão sai da lista sem recarregar a página (busca e rolagem
   * ficam) e o toast oferece desfazer por 6s — desfazer grava o
   * caminho inverso no servidor. Sem desfazer, um refresh sincroniza
   * contagens/abas com o estado gravado. */
  const [undoToast,setUndoToast]=useState<{tenant:Tenant,toFinished:boolean}|null>(null);
  const undoTimerRef=useRef<number|undefined>(undefined);
  const expireUndo=()=>{
    setUndoToast(null);
    if(navigator.onLine)router.refresh();
    // Se o refresh não trouxer dados novos (offline), o cartão volta:
    // a lista mostra a verdade do servidor, não um sumiço local eterno.
    // Só os escondidos até aqui — finalizar outro lead depois não é afetado.
    const snapshot=new Set(hiddenIds);
    window.setTimeout(()=>setHiddenIds(prev=>{
      const next=new Set(prev);snapshot.forEach(id=>next.delete(id));return next;
    }),4000);
  };
  const queueFinished=async(tenant:Tenant,toFinished:boolean,outcome?:string)=>{
    if(!accountId)throw new Error("sem conta");
    await enqueueOfflineOp({accountId,type:"finished",leadId:tenant.id,leadName:tenant.name,
      payload:{phone:tenant.phone||tenant.whatsapp?.phone||"",finished:toFinished,...(outcome?{outcome}:{})},
      base:{phone:tenant.phone||tenant.whatsapp?.phone||"",finished:!toFinished}});
  };
  async function toggleFinished(tenant:Tenant,outcome?:string) {
    if(busy||exitingId)return; // trava duplo clique (menu e swipe)
    setBusy(true);setError("");closeMenu();
    const toFinished=!tenant.finished;
    if(toFinished&&!outcome){setBusy(false);setFinishPromptId(tenant.id);return;}
    if(!navigator.onLine){
      try{await queueFinished(tenant,toFinished,outcome);}
      catch{setBusy(false);setError("Não consegui guardar na fila offline deste aparelho. Tente de novo.");return;}
      setBusy(false);
      setNotice(`Sem conexão: ${toFinished?"finalizar":"reabrir"} o pedido de ${tenant.name} ficou na fila e sincroniza quando a internet voltar.`);
    }else{
      try{
        const r=await setLeadFinished(tenant.id,tenant.phone||tenant.whatsapp?.phone||"",toFinished,outcome);
        if(r.error){setBusy(false);setError(r.error);return;}
        if(toFinished)celebrate();
      }catch{
        try{await queueFinished(tenant,toFinished,outcome);}
        catch{setBusy(false);setError("Não consegui finalizar agora. Tente de novo.");return;}
        setNotice(`Sem conexão com o servidor: ${toFinished?"finalizar":"reabrir"} o pedido de ${tenant.name} ficou na fila.`);
      }
      setBusy(false);
    }
    haptic(12);
    setExitingId(tenant.id);setSwipeOpen(null);
    window.clearTimeout(undoTimerRef.current);
    window.setTimeout(()=>{
      setHiddenIds(prev=>new Set(prev).add(tenant.id));
      setExitingId("");
      setUndoToast({tenant,toFinished});
      undoTimerRef.current=window.setTimeout(expireUndo,4500);
    },reducedMotion()?0:260);
  }
  async function undoFinished() {
    if(!undoToast||busy)return;
    const {tenant,toFinished}=undoToast;
    window.clearTimeout(undoTimerRef.current);
    setBusy(true);
    if(!navigator.onLine){
      // Desfazer offline: volta ao estado original e a pendência some da fila.
      try{await queueFinished(tenant,!toFinished);}
      catch{setBusy(false);setError("Não consegui desfazer na fila offline. Tente de novo.");return;}
    }else{
      try{
        const r=await setLeadFinished(tenant.id,tenant.phone||tenant.whatsapp?.phone||"",!toFinished);
        if(r.error){setBusy(false);setError(r.error);expireUndo();return;}
      }catch{
        try{await queueFinished(tenant,!toFinished);}
        catch{setBusy(false);setError("Não consegui desfazer agora. Tente de novo.");return;}
      }
    }
    setBusy(false);
    haptic(10);
    setUndoToast(null);
    setHiddenIds(prev=>{const next=new Set(prev);next.delete(tenant.id);return next;});
    setNotice(toFinished?`Pedido de ${tenant.name} reaberto — voltou para a lista. (O bot continua como estava; ligue na chavinha se quiser.)`:`Pedido de ${tenant.name} voltou para finalizados.`);
    if(navigator.onLine)router.refresh();
  }

  /* Índice lateral A–Z: a ordem da lista continua a da consulta
   * (atividade recente primeiro — é o que o Andre usa no fluxo do bot);
   * tocar/arrastar na letra rola até o PRIMEIRO lead daquela letra na
   * ordem atual. Letra sem lead fica apagada. */
  const leadInitial=(name:string)=>{
    const c=normalizeSearch(name.trim()).charAt(0).toUpperCase();
    return c>="A"&&c<="Z"?c:"#";
  };
  const alphaLetters=useMemo(()=>{
    const present=new Set(visible.map(t=>leadInitial(t.name)));
    return [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ#"].filter(l=>present.has(l));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[visible.map(t=>t.id).join(",")]);
  const showAlpha=visible.length>=8&&alphaLetters.length>1;
  const [alphaBubble,setAlphaBubble]=useState("");
  const [alphaMark,setAlphaMark]=useState("");
  const alphaDragRef=useRef(false);
  /* Mecânica definida pelo Andre (18/12): barrinha fixa com pontinhos,
   * sem letras, sem crescer/diminuir. Tocou em outra coisa, ela some;
   * tocou em cima dela, ela aparece. A área de toque na borda continua
   * existindo mesmo com ela invisível, senão não haveria como voltar. */
  const [alphaVisible,setAlphaVisible]=useState(true);
  useEffect(()=>{
    if(!showAlpha)return;
    const onDown=(e:PointerEvent)=>{
      const t=e.target as HTMLElement|null;
      setAlphaVisible(!!t?.closest(".lead-alpha-rail"));
      if(!t?.closest(".lead-alpha-rail")&&!alphaDragRef.current){setAlphaBubble("");setAlphaMark("");}
    };
    document.addEventListener("pointerdown",onDown,true);
    return ()=>document.removeEventListener("pointerdown",onDown,true);
  },[showAlpha]);
  /* Dedo DENTRO da barrinha: rolagem normal e puxe-para-atualizar
   * desligados enquanto arrasta (touch-action:none na barrinha +
   * preventDefault só durante o arrasto + fora do elástico em
   * elastic.tsx). Quem move a página é só o índice, pulando/marcando
   * a letra. Dedo fora da barrinha: nada muda, descer a página
   * recarrega normalmente. O ouvinte não-passivo só existe durante
   * o arrasto, para não pesar a rolagem normal da lista. */
  const alphaTouchBlockRef=useRef<((e:TouchEvent)=>void)|null>(null);
  const startAlphaTouchBlock=()=>{
    if(alphaTouchBlockRef.current)return;
    const fn=(e:TouchEvent)=>{if(alphaDragRef.current)e.preventDefault();};
    alphaTouchBlockRef.current=fn;
    document.addEventListener("touchmove",fn,{passive:false});
  };
  const stopAlphaTouchBlock=()=>{
    if(!alphaTouchBlockRef.current)return;
    document.removeEventListener("touchmove",alphaTouchBlockRef.current);
    alphaTouchBlockRef.current=null;
  };
  useEffect(()=>()=>stopAlphaTouchBlock(),[]);
  const jumpToLetter=(letter:string,smooth:boolean)=>{
    const idx=visible.findIndex(t=>leadInitial(t.name)===letter);
    if(idx<0)return;
    const tenant=visible[idx];
    /* Sem pula-pula: se algum lead da letra já está visível na tela,
     * só marca — não rola. Só desce/sobe se nenhum estiver aparecendo. */
    const anyVisible=visible.some(t=>{
      if(leadInitial(t.name)!==letter)return false;
      const el=document.getElementById(`lead-card-${t.id}`);
      if(!el)return false;
      const r=el.getBoundingClientRect();
      return r.bottom>70&&r.top<window.innerHeight-90;
    });
    if(anyVisible)return;
    const scroll=()=>{
      document.getElementById(`lead-card-${tenant.id}`)?.scrollIntoView({block:"start",behavior:smooth&&!reducedMotion()?"smooth":"auto"});
    };
    if(idx>=renderCount){setRenderCount(idx+12);requestAnimationFrame(()=>requestAnimationFrame(scroll));}
    else scroll();
  };
  const alphaFromPointer=(e:React.PointerEvent)=>{
    const rail=e.currentTarget as HTMLElement;
    const r=rail.getBoundingClientRect();
    const ratio=Math.min(.999,Math.max(0,(e.clientY-r.top)/r.height));
    return alphaLetters[Math.floor(ratio*alphaLetters.length)]||"";
  };

  if(!tenants.length) return <div className="empty"><strong>Nenhum lead ainda.</strong><span>Quando um cliente conversar no WhatsApp, o robô cadastra e qualifica aqui sozinho. Para cadastrar na mão, toque no botão +.</span></div>;

  return <div className="tenant-workspace">
    <section className={`tenant-list-panel${showAlpha?" has-alpha":""}`}>
      <div className="section-title"><div><h2>{view==="bot"?"Bot":normalizedQuery?"Busca em todos os leads":folder==="qualificados"?"Qualificados":folder==="a-qualificar"?"A qualificar":"Leads"}</h2></div>
      {view==="leads"&&<button type="button" className="search-open-btn" aria-expanded={searchOpen} onClick={()=>{
        if(searchOpen){setSearchOpen(false);setQuery("");setTopOpen(false);return;}
        /* flushSync + focus dentro do próprio toque: é isso que faz o
         * teclado abrir no mobile (foco depois, em efeito, não abre). */
        flushSync(()=>setSearchOpen(true));
        searchInputRef.current?.focus();
      }}>⌕ Buscar</button>}
      </div>
      {botStatesLoaded&&botOnCount>0&&<p className="bot-global-state">{botAllOn?`● Bot ligado para todos os leads elegíveis (${botEligible.length})`:`● Bot ligado em ${botOnCount} de ${botEligible.length} conversas`}</p>}
      {view==="bot"&&isAdmin&&<div className="bot-tab">
        <button type="button" className="bot-tab-card" onClick={()=>{setBroadcastError("");setBroadcastConfirm(false);setBroadcastWhatsapp(null);setBroadcastWhatsappDiag(null);setBroadcastFinished(true);setBroadcastOff(new Set(tenants.filter(t=>t.finished||!validBotPhone(tenantPhone(t))).map(t=>t.id)));setBroadcastOpen(true);}}>
          <strong>Mensagem para todos</strong></button>
        <button type="button" className="bot-tab-card" onClick={()=>openOccasionWhatsapp(snowOccasion||occasionById("ano-novo"))}>
          <strong><IconSnowflake/> Data comemorativa{snowOccasion?": "+snowOccasion.label:""}</strong>{!snowOccasion&&<small>Fora da janela da ocasião</small>}</button>
        <button type="button" className="bot-tab-card" onClick={()=>{setBotAllOff(new Set(botEligible.filter(t=>botState[t.id]).map(t=>t.id)));setBotAllOpen(true);}}>
          <strong>Ativar bot para todos</strong></button>
        <button type="button" className="bot-tab-card" onClick={()=>{void openTunnelScreen();}}>
          <strong>Túnel WAHA</strong></button>
        <span className={`bot-global-control${pulseId==="global"?" ux-pulse":""}`}><span className="bot-global-label">{botGlobalBusy?"Salvando…":"Bot (todas)"}</span><BotSwitch large on={botAllOn} busy={botGlobalBusy} disabled={!botStatesLoaded||!botEligible.length} label={botAllOn?"Desligar o bot de todos os leads":"Ligar o bot para todos os leads"} onToggle={toggleBotGlobal}/></span>
      </div>}
      {view==="leads"&&foldersMode&&!folder&&!normalizedQuery&&!searchOpen&&<div className="lead-folders" role="list" aria-label="Pastas de leads">
        {([["qualificados","Qualificados",tenants.filter(t=>isQualified(t)).length],
           ["a-qualificar","A qualificar",tenants.filter(t=>!t.finished&&!isQualified(t)).length]] as const).map(([id,label,count])=>
          <button key={id} type="button" className="lead-folder" onClick={()=>setFolder(id)}>
            <span className="lead-folder-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg></span>
            <span className="lead-folder-text"><strong>{label}</strong></span>
            <span className="lead-folder-count">{count}</span>
          </button>)}
      </div>}
      {view==="leads"&&foldersMode&&folder&&!normalizedQuery&&<button type="button" className="btn secondary folder-back" onClick={()=>setFolder("")}>‹ Pastas</button>}
      {view==="leads"&&!foldersMode&&!normalizedQuery&&<div className="folder-filter-chips" role="group" aria-label="Filtrar leads por pasta">
        {([["","Todos",tenants.filter(t=>showFinished||!t.finished).length],
           ["qualificados","Qualificados",tenants.filter(t=>isQualified(t)).length],
           ["a-qualificar","A qualificar",tenants.filter(t=>!t.finished&&!isQualified(t)).length]] as const).map(([id,label,count])=>
          <button key={id||"todos"} type="button" className={`sort-chip${folder===id?" active":""}`} aria-pressed={folder===id}
            onClick={()=>setFolder(id)}>{label} ({count})</button>)}
        <label className="show-finished"><input type="checkbox" checked={showFinished} onChange={e=>setShowFinished(e.currentTarget.checked)} /> Mostrar finalizados</label>
      </div>}
      {broadcastOpen&&<div className="info-backdrop" role="presentation" onClick={closeBroadcast}>
        <section className="info-modal broadcast-modal" role="dialog" aria-modal="true" aria-label="Enviar mensagem para todos" onClick={e=>e.stopPropagation()}>
          <div className="info-head"><div><small className="kicker">WHATSAPP · TODOS</small><h2>Enviar mensagem para todos</h2></div>
          <button type="button" className="info-close" aria-label="Fechar" disabled={broadcastBusy} onClick={closeBroadcast}>×</button></div>
          <p className="info-text">{broadcastWhatsapp?"Todo o seu WhatsApp: conversas individuais (pessoal, proprietários e leads), fora grupos, status, quem está sem nome, empresas e quem você excluiu. A mensagem vai igual para todo mundo, só {nome} vira o primeiro nome certo de cada pessoa. Ninguém dessa lista é salvo no BancoLead. Confira a lista e desligue quem não deve receber.":"A mensagem vai igual para todos os selecionados, só {nome} vira o primeiro nome certo de cada lead. Confira a lista e desligue quem não deve receber."}</p>
          {ultimaTransm&&<div className="info-text" role="status">
            <p><strong>Última transmissão:</strong> {ultimaTransm.respondidos.length} de {ultimaTransm.total} lead(s) responderam.</p>
            {ultimaTransm.respondidos.length>0&&<p>{ultimaTransm.respondidos.slice(0,12).map((r,i)=><span key={r.telefone+i}>{i>0?" · ":""}<a href={"https://wa.me/"+r.telefone} target="_blank" rel="noreferrer">{r.nome}</a></span>)}{ultimaTransm.respondidos.length>12?" · …":""}</p>}
          </div>}
          <label className="tunnel-field"><span>{"Mensagem ({nome} = primeiro nome de cada um)"}</span>
            <textarea rows={4} value={broadcastMsg} placeholder={broadcastWhatsapp?"Ex.: "+occasionById(broadcastOccasionId).baseText:"Ex.: Oi, {nome}! Passando pra saber como anda sua busca por aqui."} onChange={e=>setBroadcastMsg(e.currentTarget.value)} /></label>
          {!broadcastWhatsapp&&<label className="broadcast-finished"><input type="checkbox" checked={broadcastFinished} onChange={e=>setBroadcastFinished(e.currentTarget.checked)} /> Leads inativos</label>}{!broadcastWhatsapp&&<div className="broadcast-groups" role="group" aria-label="Selecionar por grupo">
            <span>Quem entra na transmissão:</span>
            {([["todos","Todos"],["qualificados","Qualificados"],["ativos","Ativos"],["a-qualificar","A qualificar"],["finalizados","Finalizados"]] as const).map(([group,label])=>{
              const members=tenants.filter(t=>validBotPhone(tenantPhone(t))&&inGroup(t,group));
              const onCount=members.filter(t=>!broadcastOff.has(t.id)).length;
              return <label key={group} className="broadcast-group"><input type="checkbox" checked={members.length>0&&onCount===members.length}
                ref={el=>{if(el)el.indeterminate=onCount>0&&onCount<members.length;}}
                onChange={e=>{const on=e.currentTarget.checked;if(group==="todos"||group==="finalizados")setBroadcastFinished(true);
                  setBroadcastOff(prev=>{const next=new Set(prev);members.forEach(t=>{if(on)next.delete(t.id);else next.add(t.id);});return next;});}} />
                {label} ({onCount}/{members.length})</label>;
            })}
          </div>}
          {!broadcastWhatsapp&&<button type="button" className="btn secondary" disabled={broadcastPendingBusy||broadcastBusy||broadcastWhatsappBusy} onClick={()=>void loadPending7d()}>{broadcastPendingBusy?"Consultando WAHA…":"Selecionar pendentes dos últimos 7 dias"}</button>}
          {broadcastWhatsapp
            ? <>{broadcastWhatsappBusy
                ? <button type="button" className="btn secondary" disabled>Carregando seu WhatsApp…</button>
                : !broadcastWhatsapp.length&&<button type="button" className="btn secondary" disabled={broadcastBusy} onClick={()=>void loadWhatsappChats()}>Carregar todo meu WhatsApp</button>}
              <button type="button" className="btn secondary" disabled={broadcastBusy||broadcastWhatsappBusy} onClick={()=>{setBroadcastWhatsapp(null);setBroadcastWhatsappDiag(null);setBroadcastOff(new Set());setBroadcastOnlyMissing(false);setBroadcastConfirm(false);}}>Voltar para a lista de leads</button></>
            : <button type="button" className="btn secondary" disabled={broadcastWhatsappBusy||broadcastBusy||broadcastPendingBusy} onClick={()=>void loadWhatsappChats()}>{broadcastWhatsappBusy?"Carregando seu WhatsApp…":"Carregar todo meu WhatsApp"}</button>}
          <p className="info-text">{broadcastTotalOn} de {broadcastTotalList} {broadcastWhatsapp?"pessoa(s) do WhatsApp vão receber, em lotes de 25.":"lead(s) vão receber."}</p>
          {broadcastWhatsapp&&broadcastWhatsappDiag&&<p className="info-text">{whatsappDiagText()}</p>}
          {broadcastWhatsapp&&!broadcastWhatsappBusy&&<div className="info-text">
            {broadcastOnlyMissing
              ? <><p><strong>Só quem faltou:</strong> o envio vai somente para {broadcastTotalOn} pessoa(s) da sua lista que ainda não receberam. Todo o resto está desligado e fora deste envio.</p>
                <button type="button" className="btn secondary" disabled={broadcastBusy||phoneSending||!!phoneSend} onClick={clearOnlyMissing}>Voltar para a lista completa</button></>
              : <button type="button" className="btn secondary" disabled={broadcastBusy||phoneSending||!!phoneSend||(!broadcastMissingFound&&!broadcastMissingAmbiguous)} onClick={selectOnlyMissing}>{"Só quem faltou ("+broadcastMissingFound+" de "+broadcastMissingTotal+")"}</button>}
            {!broadcastMissingFound&&!broadcastMissingAmbiguous&&<p>Nenhum dos {broadcastMissingTotal} da sua lista foi encontrado nesta carga — confira se o servidor está com as conversas carregadas e carregue de novo.</p>}
          </div>}
          <div className="broadcast-list">
            {broadcastWhatsapp
              ? broadcastWhatsapp.map(c=><div key={"wa:"+c.chatId} className="broadcast-row">
                  <span className="broadcast-name">{c.nome||"Sem nome"}{c.incluidoLista&&<span style={{marginLeft:8,padding:"2px 8px",borderRadius:999,border:"1px solid var(--theme-line)",fontSize:12,opacity:.85}}>{c.ambiguoLista?"faltou · nome repetido, confira":"faltou"}</span>}</span>
                  <BotSwitch on={broadcastOnlyMissing?!c.incluidoLista?false:!broadcastOff.has("wa:"+c.chatId):!broadcastOff.has("wa:"+c.chatId)} disabled={broadcastOnlyMissing&&!c.incluidoLista} label={"Receber mensagem: "+(c.nome||"Sem nome")} onToggle={()=>setBroadcastOff(prev=>{const next=new Set(prev); const id="wa:"+c.chatId; if(next.has(id))next.delete(id); else next.add(id); return next;})} />
                </div>)
              : broadcastList.map(t=><div key={t.id} className="broadcast-row">
                  <span className="broadcast-name">{t.name}{t.finished?" · finalizado":""}{broadcastPending[tenantPhone(t).replace(/\D/g,"").length<=11?"55"+tenantPhone(t).replace(/\D/g,""):tenantPhone(t).replace(/\D/g,"")]?" · pendente":""}</span>
                  <BotSwitch on={!broadcastOff.has(t.id)} label={"Receber mensagem: "+t.name} onToggle={()=>setBroadcastOff(prev=>{const next=new Set(prev); if(next.has(t.id))next.delete(t.id); else next.add(t.id); return next;})} />
                </div>)}
            {!broadcastTotalList&&<p className="info-text">{broadcastWhatsapp?"Nenhuma conversa individual encontrada no seu WhatsApp.":"Nenhum lead com telefone válido nesta lista."}</p>}
          </div>
          {broadcastWhatsapp&&broadcastConfirm&&!phoneSending&&<div className="info-text">
            <p><strong>Enviar pelo celular (2º plano do jeito que o app permite):</strong> deixe o BancoLead aberto com a tela acesa — o app segura a tela ligada e avisa por notificação quando terminar. Antes, uma vez só no Android: Configurações → Apps → BancoLead → Bateria → <strong>Sem restrições</strong>, e permita as notificações do app. Se fechar o app, o envio pode pausar; ao reabrir, ele retoma de onde parou sem duplicar quem já recebeu. Sobrepor outros apps não é necessário. O andamento fica guardado só neste aparelho durante o envio e é apagado ao concluir — nada vai para o BancoLead/banco.</p>
          </div>}
          {phoneSend&&!phoneSending&&<div className="info-text" role="status">
            <p>Envio pelo celular interrompido neste aparelho: {phoneSend.counts.sent} enviada(s), {phoneSend.counts.skipped} pulada(s), {phoneSend.counts.failed} falha(s) de {phoneSend.recipients.length}. Restam {remainingRecipients(phoneSend).length+phoneSend.failedIds.length} para enviar{uncertainRecipients(phoneSend).length?"; "+uncertainRecipients(phoneSend).length+" incerta(s) ("+uncertainRecipients(phoneSend).map(c=>c.nome||"sem nome").join(", ")+") não serão reenviadas — confira no WhatsApp":""}.</p>
            <button type="button" className="btn primary" disabled={broadcastBusy} onClick={()=>void sendBroadcastNow(phoneSend)}>Retomar envio de onde parou</button>{" "}
            <button type="button" className="btn secondary" disabled={broadcastBusy} onClick={discardPhoneSend}>Descartar envio interrompido</button>
          </div>}
          {broadcastProgress&&<p className="info-text" role="status">{broadcastProgress}</p>}
          {phoneSending&&<button type="button" className="btn secondary" onClick={stopPhoneSend}>Parar envio (retoma depois sem duplicar)</button>}
          {broadcastJob&&<div className="info-text" role="status">
            <p>{broadcastJob.status==="concluido"
              ? "Envio em segundo plano terminou: "+broadcastJob.enviados+" enviada(s), "+broadcastJob.pulados+" pulada(s) (deseducada/excluída), "+broadcastJob.falhas+" falha(s), de "+broadcastJob.total+"."
              : "Enviando em segundo plano pelo seu PC: "+broadcastJob.enviados+" de "+broadcastJob.total+" enviada(s)"+(broadcastJob.pulados?", "+broadcastJob.pulados+" pulada(s)":"")+(broadcastJob.falhas?", "+broadcastJob.falhas+" falha(s)":"")+". Pode fechar o app — continua sozinho no PC e avisa por notificação quando terminar. Só deixe o notebook ligado e sem suspender."}</p>
            {broadcastJob.status!=="concluido"&&<p>Para o aviso chegar com o app fechado, libere no Android: Configurações → Apps → BancoLead → Bateria → Sem restrições; e permita as notificações do app. Sobrepor outros apps não é necessário.</p>}
          </div>}
          {broadcastError&&<p className="tunnel-error" role="alert">{broadcastError}</p>}
          <div className="tunnel-actions">
            <button type="button" className="btn secondary" disabled={broadcastBusy} onClick={closeBroadcast}>{broadcastJob&&broadcastJob.status!=="concluido"?"Fechar (segue no PC)":"Cancelar"}</button>
            {broadcastConfirm&&broadcastWhatsapp
              ? <><button type="button" className="btn primary" disabled={broadcastBusy||phoneSending||!!phoneSend} onClick={()=>void sendBroadcastNow()}>{phoneSending?(broadcastProgress||"Enviando pelo celular…"):phoneSend?"Retome ou descarte o envio interrompido acima":(broadcastOnlyMissing?"Enviar pelo celular só pra quem faltou (":"Enviar pelo celular (")+broadcastTotalOn+")"}</button>
                <button type="button" className="btn secondary" disabled={broadcastBusy||phoneSending} onClick={()=>void startBackgroundBroadcast()}>{broadcastBusy&&!phoneSending?"Iniciando…":(broadcastOnlyMissing?"Enviar pelo PC só pra quem faltou (":"Enviar em 2º plano pelo meu PC (")+broadcastTotalOn+")"}</button></>
              : broadcastConfirm
              ? <button type="button" className="btn primary" disabled={broadcastBusy} onClick={()=>void sendBroadcastNow()}>{broadcastBusy?(broadcastProgress||"Enviando…"):"Confirmar envio para "+broadcastTotalOn}</button>
              : <button type="button" className="btn primary" disabled={!broadcastTotalOn||broadcastWhatsappBusy} onClick={()=>setBroadcastConfirm(true)}>{broadcastWhatsapp?(broadcastOnlyMissing?"Enviar pelo celular só pra quem faltou (":"Enviar pelo celular (")+broadcastTotalOn+")":"Enviar para "+broadcastTotalOn}</button>}
          </div>
        </section>
      </div>}
      {botAllOpen&&<div className="info-backdrop" role="presentation" onClick={()=>{if(!botAllBusy)setBotAllOpen(false);}}>
        <section className="info-modal broadcast-modal" role="dialog" aria-modal="true" aria-label="Ativar bot para todos" onClick={e=>e.stopPropagation()}>
          <div className="info-head"><div><small className="kicker">WHATSAPP · BOT</small><h2>Ativar bot para todos</h2></div>
          <button type="button" className="info-close" aria-label="Fechar" disabled={botAllBusy} onClick={()=>setBotAllOpen(false)}>×</button></div>
          <p className="info-text">Escolha quem entra: os grupos marcam/desmarcam de uma vez e o toggle ajusta um a um. Ligado = o bot responde esse lead quando ele chamar.</p>
          <div className="broadcast-groups" role="group" aria-label="Selecionar por grupo">
            <span>Quem entra:</span>
            {([["todos","Todos"],["qualificados","Qualificados"],["ativos","Ativos"],["a-qualificar","A qualificar"]] as const).map(([group,label])=>{
              const members=botEligible.filter(t=>inGroup(t,group));
              const onCount=members.filter(t=>!botAllOff.has(t.id)).length;
              return <label key={group} className="broadcast-group"><input type="checkbox" checked={members.length>0&&onCount===members.length}
                ref={el=>{if(el)el.indeterminate=onCount>0&&onCount<members.length;}}
                onChange={e=>{const on=e.currentTarget.checked;setBotAllOff(prev=>{const next=new Set(prev);members.forEach(t=>{if(on)next.delete(t.id);else next.add(t.id);});return next;});}} />
                {label} ({onCount}/{members.length})</label>;
            })}
          </div>
          <div className="broadcast-list">
            {botEligible.map(t=><div key={t.id} className="broadcast-row">
              <span className="broadcast-name">{t.name}{isQualified(t)?" · qualificado":" · a qualificar"}{botState[t.id]?" · bot já ativo":""}</span>
              <BotSwitch on={!botAllOff.has(t.id)} label={"Ativar bot: "+t.name} onToggle={()=>setBotAllOff(prev=>{const next=new Set(prev);if(next.has(t.id))next.delete(t.id);else next.add(t.id);return next;})} />
            </div>)}
            {!botEligible.length&&<p className="info-text">Nenhum lead elegível (telefone válido e pedido ativo).</p>}
          </div>
          <div className="tunnel-actions">
            <button type="button" className="btn secondary" disabled={botAllBusy} onClick={()=>setBotAllOpen(false)}>Cancelar</button>
            <button type="button" className="btn primary" disabled={botAllBusy||!botEligible.some(t=>!botAllOff.has(t.id))} onClick={async()=>{
              const chosen=botEligible.filter(t=>!botAllOff.has(t.id));
              if(!window.confirm("Ligar o bot para "+chosen.length+" lead(s) selecionado(s)?"))return;
              if(!(await openTunnelScreen()))return;
              setBotAllBusy(true);setError("");
              let ok=0,falhas=0;
              for(const t of chosen){try{const r=await setBotActive(tenantPhone(t),true);if(r.error)falhas++;else ok++;}catch{falhas++;}}
              await refreshBotStates();setBotAllBusy(false);setBotAllOpen(false);
              setNotice("Bot ligado para "+ok+" lead(s)."+(falhas?" "+falhas+" não salvou — confira as chavinhas.":""));
            }}>{botAllBusy?"Ligando…":"Ligar bot para "+botEligible.filter(t=>!botAllOff.has(t.id)).length+" selecionado(s)"}</button>
          </div>
        </section>
      </div>}
      {tunnelOpen&&<div className="info-backdrop" role="presentation" onClick={()=>{if(!tunnelBusy)closeTunnelScreen(false);}}>
        <section className="info-modal tunnel-modal" role="dialog" aria-modal="true" aria-label="Endereço do túnel WAHA" onClick={e=>e.stopPropagation()}>
          <div className="info-head"><div><small className="kicker">WHATSAPP · WAHA</small><h2>Endereço do túnel</h2></div>
          <button type="button" className="info-close" aria-label="Fechar" disabled={tunnelBusy} onClick={()=>closeTunnelScreen(false)}>×</button></div>
          <p className="info-text">Cole o endereço HTTPS atual do túnel Cloudflare do notebook onde o WAHA está rodando. Ele muda quando o túnel reinicia — salvando aqui, o bot passa a usar o endereço novo.</p>
          <label className="tunnel-field"><span>Endereço do túnel</span>
            <input type="url" inputMode="url" autoComplete="off" autoCapitalize="none" spellCheck={false}
              placeholder="https://exemplo.trycloudflare.com" value={tunnelValue}
              onChange={e=>setTunnelValue(e.currentTarget.value)}
              onKeyDown={e=>{if(e.key==="Enter"&&!tunnelBusy)void saveTunnelScreen();}} />
          </label>
          {tunnelError&&<p className="tunnel-error" role="alert">{tunnelError}</p>}
          <div className="tunnel-actions">
            <button type="button" className="btn secondary" disabled={tunnelBusy} onClick={()=>closeTunnelScreen(false)}>Cancelar</button>
            <button type="button" className="btn primary" disabled={tunnelBusy||!tunnelValue.trim()} onClick={()=>void saveTunnelScreen()}>{tunnelBusy?"Salvando…":"Salvar endereço"}</button>
          </div>
        </section>
      </div>}      {topOpen&&<>{tenants.some(t=>t.promessas?.length)&&<div className="notice aviso-qualificado" role="status">📌 <strong>Promessas pendentes do bot:</strong>{tenants.filter(t=>t.promessas?.length).map(t=><div key={t.id}>{t.name}: {t.promessas!.map(pr=><span key={pr.texto}>{pr.texto} <button type="button" className="btn secondary" onClick={()=>goToCard(t)}>Ver cartão</button> <button type="button" className="btn secondary" onClick={()=>{void markPromiseDone(t.profileId,pr.texto).then(()=>window.location.reload());}}>Feito</button> </span>)}</div>)}</div>}
      {visitNotice&&<div className="notice" role="status">👋 {visitNotice}</div>}
      {error&&!detailOpen&&!formKind&&<div className="notice error" role="alert" key={error}>{error}</div>}
      {notice&&!detailOpen&&<div className="notice notice-ok" role="status" key={notice}><span className="notice-check" aria-hidden="true">✓</span>{notice}</div>}
      </>}
      {(searchOpen||query)&&<div className="toolbar tenant-search">
        <input ref={searchInputRef} autoFocus type="search" inputMode="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false}
          role="combobox" aria-expanded={searchFocused&&searchSuggestions.length>0} aria-controls="search-suggestions" aria-autocomplete="list"
          aria-label="Buscar em todos os leads: nome, telefone ou praia" value={query}
          onChange={e=>{setQuery(e.target.value);setSearchActiveIdx(-1);}}
          onFocus={()=>setSearchFocused(true)}
          onBlur={()=>window.setTimeout(()=>setSearchFocused(false),180)}
          onKeyDown={e=>{
            if(e.key==="ArrowDown"&&searchSuggestions.length){e.preventDefault();setSearchActiveIdx(i=>(i+1)%searchSuggestions.length);}
            else if(e.key==="ArrowUp"&&searchSuggestions.length){e.preventDefault();setSearchActiveIdx(i=>(i-1+searchSuggestions.length)%searchSuggestions.length);}
            else if(e.key==="Enter"&&searchActiveIdx>=0&&searchSuggestions[searchActiveIdx]){e.preventDefault();pickSuggestion(searchSuggestions[searchActiveIdx]);}
            else if(e.key==="Escape"){setSearchFocused(false);searchInputRef.current?.blur();}
          }}
          placeholder="Buscar em todos os leads: nome, telefone ou praia…"/>
        {query&&<button type="button" className="search-clear" aria-label="Limpar busca" onClick={()=>{setQuery("");searchInputRef.current?.focus();}}>×</button>}
        <button type="button" className={`search-clear search-options${query?" has-clear":""}`} aria-label={topOpen?"Recolher opções":"Expandir opções"} aria-expanded={topOpen} onClick={()=>setTopOpen(v=>!v)}>{topOpen?"∧":"∨"}</button>
        {searchFocused&&(searchSuggestions.length>0||normalizedQuery)&&<div className="search-suggestions" id="search-suggestions" role="listbox" aria-label="Sugestões de busca">
          <p className="search-suggestions-head">{normalizedQuery
            ?<>{searchMatches.length} resultado{searchMatches.length===1?"":"s"} em todos os leads · <b>{searchCounts.qualificados} qualificado{searchCounts.qualificados===1?"":"s"}</b> · <b>{searchCounts["a-qualificar"]} a qualificar</b> · <b>{searchCounts.finalizados} finalizado{searchCounts.finalizados===1?"":"s"}</b></>
            :<>Buscando em <b>todos os leads</b> — qualificados, a qualificar e finalizados. Recentes:</>}</p>
          {searchSuggestions.map((sug,idx)=>sug.kind==="lead"
            ?<button key={sug.tenant.id} type="button" role="option" aria-selected={idx===searchActiveIdx}
                className={`search-suggestion${idx===searchActiveIdx?" is-active":""}`}
                onPointerDown={e=>{e.preventDefault();pickSuggestion(sug);}}
                onMouseEnter={()=>setSearchActiveIdx(idx)}>
                <span className="search-suggestion-icon" aria-hidden="true">⌕</span>
                <span className="search-suggestion-text"><strong><Highlight text={sug.tenant.name} query={query}/></strong>
                <small>{[sug.tenant.phone||sug.tenant.whatsapp?.phone,sug.tenant.locations.join(", ")].filter(Boolean).join(" · ")||tenantSummaryLine(sug.tenant)}</small></span>
                <span className={`folder-badge folder-${folderOf(sug.tenant)}`}>{FOLDER_LABEL[folderOf(sug.tenant)]}</span>
              </button>
            :<button key={"term-"+sug.term} type="button" role="option" aria-selected={idx===searchActiveIdx}
                className={`search-suggestion${idx===searchActiveIdx?" is-active":""}`}
                onPointerDown={e=>{e.preventDefault();pickSuggestion(sug);}}
                onMouseEnter={()=>setSearchActiveIdx(idx)}>
                <span className="search-suggestion-icon" aria-hidden="true">⌕</span>
                <span className="search-suggestion-text"><strong><Highlight text={sug.term} query={query}/></strong>
                <small>{sug.count} lead{sug.count===1?"":"s"} nessa praia</small></span>
              </button>)}
          {!searchSuggestions.length&&<p className="search-suggestions-empty">Nada encontrado para “{query.trim()}” em nenhum lead. Confira a escrita ou tente o telefone.</p>}
          {normalizedQuery&&searchMatches.length>0&&<button type="button" className="search-suggestions-all"
            onPointerDown={e=>{e.preventDefault();setSearchFocused(false);searchInputRef.current?.blur();}}>
            Ver todos os {searchMatches.length} resultados na lista ↓</button>}
        </div>}
      </div>}
      {normalizedQuery&&<p className="search-count" role="status">Buscando em todos os leads: {searchMatches.length} resultado{searchMatches.length===1?"":"s"} — {searchCounts.qualificados} qualificado{searchCounts.qualificados===1?"":"s"}, {searchCounts["a-qualificar"]} a qualificar, {searchCounts.finalizados} finalizado{searchCounts.finalizados===1?"":"s"}.</p>}
      {topOpen&&<>
      <div className="special-date-filter"><label htmlFor="special-date-filter">Ocasião</label><select id="special-date-filter" value={specialDateFilter} onChange={e=>setSpecialDateFilter(e.target.value)}><option value="">Todas as datas</option>{["Réveillon","Natal","Páscoa","Carnaval","Sexta-feira Santa","Corpus Christi","Dia das Mães","Dia dos Pais","Dia dos Namorados","Tiradentes","Dia do Trabalho","Dia da Mulher","Dia do Consumidor","Dia de São Sebastião","Independência do Brasil","Dia das Crianças","Nossa Senhora Aparecida","Dia do Professor","Finados","Proclamação da República","Consciência Negra","Black Friday"].map(label=><option key={label} value={label}>{label}</option>)}</select></div>

      </>}
      {(view!=="leads"||folder||normalizedQuery||!foldersMode)&&<>
      <div className="leads-controls-row">
      <div className="mobile-view-toggle" role="group" aria-label="Visualização dos leads">
        <button type="button" className={mobileView==="grid"?"active":""} aria-pressed={mobileView==="grid"} onClick={()=>chooseMobileView("grid")}>Grade</button>
        <button type="button" className={mobileView==="list"?"active":""} aria-pressed={mobileView==="list"} onClick={()=>chooseMobileView("list")}>Lista</button>
      </div>
      <button type="button" className="sort-toggle" data-tour="ordenar" aria-expanded={sortOpen} onClick={()=>setSortOpen(v=>!v)}>Ordenar {sortOpen?"∧":"∨"}</button>
      </div>
      {sortOpen&&<div className="sort-bar" role="group" aria-label="Filtrar e ordenar leads">
        <button type="button" className={`sort-chip${onlyRecommended?" active":""}`} aria-pressed={onlyRecommended}
          onClick={()=>setOnlyRecommended(v=>!v)}>Com recomendação</button>
        {([["atividade","Atividade"],["nome","A-Z"],["periodo","Período"],["pessoas","Pessoas"],["mensagem","Última mensagem"],["qualificacao","Qualificação"],["orcamento","Orçamento"]] as [SortKey,string][]).map(([key,label])=>
          <button key={key} type="button" className={`sort-chip${sortKey===key?" active":""}`} aria-pressed={sortKey===key}
            onClick={()=>chooseSort(key)}>{label}{sortKey===key?(sortDir===1?" ↑":" ↓"):""}</button>)}
      </div>}
      </>}
      <div className={`tenant-list ${mobileView==="grid"?"is-grid":"is-list"}`}>
        {visible.slice(0,renderCount).map(tenant=>{
          const wa=whatsappUrl(tenant.phone||tenant.whatsapp?.phone);
          const activity=relativeActivity(tenant.lastActivityAt);
          const dxNow=swipeDx?.id===tenant.id?swipeDx.dx:(swipeOpen?.id===tenant.id?swipeOpen.dir*92:0);
          const swipeIsOpen=swipeOpen?.id===tenant.id;
          return <div id={`lead-card-${tenant.id}`} data-letter={leadInitial(tenant.name)} className={`swipe-wrap${dxNow>10?" show-finish":""}${dxNow<-10?" show-wa":""}${swipeIsOpen?" is-open":""}${exitingId===tenant.id?" is-exiting":""}${alphaMark&&leadInitial(tenant.name)===alphaMark?" is-alpha-preselected":""}`} key={tenant.id}>
          <button type="button" className="swipe-bg swipe-bg-finish" tabIndex={swipeIsOpen&&swipeOpen.dir===1?0:-1} aria-hidden={!(swipeIsOpen&&swipeOpen.dir===1)} aria-label={tenant.finished?`Reabrir pedido de ${tenant.name}`:`Finalizar pedido de ${tenant.name}`} onClick={()=>runSwipeAction(tenant,wa,1)}>{tenant.finished?<><IconReopen/>Reabrir</>:<><IconCheck/>Finalizar</>}</button>
          <button type="button" className="swipe-bg swipe-bg-wa" tabIndex={swipeIsOpen&&swipeOpen.dir===-1?0:-1} aria-hidden={!(swipeIsOpen&&swipeOpen.dir===-1)} aria-label={`Conversar com ${tenant.name} no WhatsApp`} onClick={()=>runSwipeAction(tenant,wa,-1)}><IconWhatsApp/>WhatsApp</button>
          <article className={`tenant-item${selectedId===tenant.id?" active":""}${tenant.promessas?.length?" has-promise":""}${highlightId===tenant.id?" is-highlighted":""}${wa&&validBotPhone(tenantPhone(tenant))?" has-wa":""}`}
            style={{transform:dxNow?`translateX(${dxNow}px)`:"none",transition:swipeDx?.id===tenant.id?"none":"transform .3s cubic-bezier(.22,1.18,.36,1)"}}
            {...swipeHandlers(tenant,wa)}>
          <button className="tenant-select" type="button" onClick={(e)=>{if(suppressClickRef.current)return;if(swipeOpen?.id===tenant.id){setSwipeOpen(null);return;}selectTenant(tenant.id,e.currentTarget.closest("article"));}}>
            <TenantPortrait name={tenant.name}/>
            <span className="tenant-summary"><strong><Highlight text={tenant.name} query={query}/>{tenant.whatsapp && tenant.whatsapp.nomeConfirmado === false ? " · nome não confirmado" : ""}{activity?` · ${activity}`:""}</strong><small><Highlight text={tenantSummaryLine(tenant)} query={query}/></small>{tenantSpecialDates(tenant).length>0&&<span className="tenant-special-dates" aria-label={tenantSpecialDates(tenant).map(x=>x.label).join(", ")}>{tenantSpecialDates(tenant).map(x=><span key={x.label} title={x.label}>{x.label}</span>)}</span>}<span className="tenant-badges">
              {(()=>{const c=tenant.profileId?matchCountByProfile.get(tenant.profileId):undefined;return c?<span className="match-chip">{c.livres?`⌂ ${c.livres} livre${c.livres===1?"":"s"} no período`:`⌂ ${c.total} recomendado${c.total===1?"":"s"}`}</span>:null;})()}
              {tenant.finished&&tenant.finishReason&&<span className="finish-reason-badge">{FINISH_REASON_LABEL[tenant.finishReason]||tenant.finishReason}</span>}
              {tenant.aviso&&<span className="aviso-badge">⚑ Qualificado{tenant.aviso?.imovel?` · ${tenant.aviso.imovel}`:""}</span>}{tenant.promessas?.length?<span className="aviso-badge promise-badge">📌 {tenant.promessas.length} promessa{tenant.promessas.length===1?"":"s"} · prioridade</span>:null}
            </span></span>
          </button>
          <span className={`tenant-bot-control${pulseId===tenant.id?" ux-pulse":""}`}>
            <BotSwitch on={!!botState[tenant.id]} busy={botBusyId===tenant.id||!botStatesLoaded}
              disabled={!botStatesLoaded||tenant.finished||!validBotPhone(tenantPhone(tenant))||botGlobalBusy}
              label={tenant.finished?`Bot de ${tenant.name} desligado (pedido finalizado)`:!validBotPhone(tenantPhone(tenant))?`Bot de ${tenant.name} desligado (telefone incompleto)`:botState[tenant.id]?`Desligar o bot de ${tenant.name}`:`Ligar o bot de ${tenant.name}`}
              onToggle={()=>toggleBot(tenant)}/>
            <small>{!botStatesLoaded?"lendo…":tenant.finished?"finalizado":!validBotPhone(tenantPhone(tenant))?"tel. incompleto":botState[tenant.id]?"Bot ativo":"Bot inativo"}</small>
          </span>
          {wa&&validBotPhone(tenantPhone(tenant))&&<button type="button" className="tenant-share-btn" aria-label={`Enviar lead ${tenant.name}`} title="Enviar lead" onClick={e=>{e.stopPropagation();openEnviarLead(tenant);}}><IconShare/></button>}
          {wa&&validBotPhone(tenantPhone(tenant))&&<a className="tenant-wa-btn" href={wa} target="_blank" rel="noreferrer" aria-label={`Conversar com ${tenant.name} no WhatsApp`} title="WhatsApp" onClick={e=>e.stopPropagation()}><IconWhatsApp/></a>}
          <span className="tenant-menu-wrap">
            <button className="tenant-menu-btn" type="button" aria-label={`Opções de ${tenant.name}`} aria-haspopup="menu" aria-expanded={menuId===tenant.id} onClick={(e)=>openMenu(tenant,e.currentTarget)}>⋯</button>
          </span>
        </article></div>;})}
        {visible.length>renderCount&&<div ref={sentinelRef} className="list-sentinel swipe-wrap" aria-hidden="true"><article className="tenant-item skel-tenant-item"><span className="tenant-select"><span className="tenant-avatar skeleton skel-avatar"/><span className="tenant-summary skel-summary"><span className="skeleton skel-line skel-w-name"/><span className="skeleton skel-line skel-w-sub"/></span></span><span className="tenant-bot-control"><span className="skeleton skel-switch"/><span className="skeleton skel-line skel-w-bot-label"/></span><span className="tenant-menu-wrap"><span className="skeleton skel-menu-btn"/></span></article></div>}
        {showAlpha&&<>
          <nav className={`lead-alpha-rail${alphaVisible?"":" is-hidden"}${overlayOpen?" is-behind":""}`} aria-label="Índice de leads por letra" aria-hidden={overlayOpen||undefined} data-no-elastic
            onPointerDown={e=>{if(overlayOpen)return;e.preventDefault();alphaDragRef.current=true;startAlphaTouchBlock();setAlphaVisible(true);(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);const l=alphaFromPointer(e);setAlphaBubble(l);setAlphaMark(l);jumpToLetter(l,true);}}
            onPointerEnter={e=>{if(overlayOpen||e.pointerType==="touch")return;setAlphaVisible(true);}}
            onPointerMove={e=>{if(overlayOpen)return;/* Notebook: passar o mouse na barrinha também identifica a letra (popup + contorno), com a mesma regra de rolagem do toque. */if(!alphaDragRef.current&&e.pointerType==="touch")return;const l=alphaFromPointer(e);if(l!==alphaBubble){setAlphaBubble(l);setAlphaMark(l);jumpToLetter(l,false);if(alphaDragRef.current)haptic(4);}}}
            onPointerLeave={e=>{if(e.pointerType==="touch"||alphaDragRef.current)return;/* Popup some ao sair; a marca (contorno) fica até tocar em outra coisa. */setAlphaBubble("");}}
            onPointerUp={()=>{alphaDragRef.current=false;stopAlphaTouchBlock();window.setTimeout(()=>setAlphaBubble(""),300);}}
            onPointerCancel={()=>{alphaDragRef.current=false;stopAlphaTouchBlock();setAlphaBubble("");}}
            onLostPointerCapture={()=>{alphaDragRef.current=false;stopAlphaTouchBlock();}}>
            <span className="lead-alpha-track" aria-hidden="true">{alphaLetters.map(l=><span key={l} className={`lead-alpha-dot${alphaBubble===l?" is-current":""}`}/>)}</span>
          </nav>
          <div className={`lead-alpha-bubble${alphaBubble?" show":""}`} aria-hidden="true">{alphaBubble}</div>
        </>}
        {view==="leads"&&foldersMode&&!folder&&!normalizedQuery&&!searchOpen
          ?<div className="empty compact"><strong>Escolha uma pasta acima</strong><span>Ou desligue o modo pastas no botão flutuante para ver todos os leads com filtros.</span></div>
          :!visible.length&&<div className="empty compact"><strong>Nenhum lead encontrado{query.trim()?` para “${query.trim()}”`:""}.</strong><span>Confira a escrita ou limpe a busca para ver todos.</span>{query&&<button type="button" className="btn ghost empty-action" onClick={()=>setQuery("")}>Limpar busca</button>}</div>}
      </div>
    </section>
    {view==="leads"&&<button type="button" className={`folders-fab${foldersMode?" is-on":""}`} data-tour="pastas"
      aria-pressed={foldersMode} aria-label={foldersMode?"Pastas ligado — desligar e ver todos os leads com filtros":"Pastas desligado — ligar modo pastas"}
      onClick={toggleFoldersMode}>
      <svg viewBox="0 0 24 24" fill={foldersMode?"currentColor":"none"} stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
    </button>}
    {view==="leads"&&<FirstUseTips/>}

    {menuId&&menuPos&&(()=>{const tenant=tenants.find(t=>t.id===menuId);if(!tenant)return null;const wa=whatsappUrl(tenant.phone||tenant.whatsapp?.phone);return <>
      <button type="button" className={`menu-scrim tenant-menu-scrim${menuClosing?" closing":""}`} aria-label="Fechar menu" onClick={closeMenu}/>
      <span ref={menuPanelRef} className={`tenant-menu tenant-menu-fixed${menuPos.up?" up":""}${menuClosing?" closing":""}`} role="menu" aria-label={`Opções de ${tenant.name}`}
        style={{left:menuPos.left,top:menuPos.top,bottom:menuPos.bottom,maxHeight:menuPos.maxHeight,transformOrigin:`${menuPos.ox}px ${menuPos.oy}`}}><span className="swipe-dismiss-handle" aria-hidden="true"/>
        <button type="button" onClick={()=>{closeMenu();markMessage(tenant);}}><IconCheck/>Marcar que eu respondi agora</button>
        <button type="button" onClick={()=>openForm("edit",tenant)}><IconPencil/>Editar o lead</button>
        <button type="button" onClick={()=>openForm("edit",tenant,true)}>{ico(<><path d="M7 3h7l4 4v14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z"/><path d="M14 3v4h4M9.5 12h5M9.5 16h5"/></>)}Dados contratuais{temDadosContratuais(tenant.dadosContratuais)?" ✓":""}</button>
        {wa&&<button type="button" role="menuitem" onClick={()=>openWaBriefing(tenant)}><IconWhatsApp/>Conversar no WhatsApp</button>}
        <button type="button" role="menuitem" onClick={()=>openEnviarLead(tenant)}><IconShare/>Enviar lead</button>
        <button type="button" onClick={()=>openForm("features",tenant)}><IconSliders/>Adicionar características</button>
        <button type="button" disabled={busy} onClick={()=>toggleFinished(tenant)}>{tenant.finished?<><IconReopen/>Reabrir pedido</>:<><IconCheck/>Pedido finalizado</>}</button>
      </span>
    </>;})()}

    {detailOpen&&selected&&<div className={`lead-modal-backdrop${detailClosing?" closing":""}`} onClick={closeDetail}>
    <section ref={detailRef} className={`tenant-detail-panel lead-modal lead-modal-flip${detailClosing?" closing":""}`} style={{"--ux-ox":modalOrigin.x,"--ux-oy":modalOrigin.y} as React.CSSProperties} role="dialog" aria-modal="true" aria-label={`Resumo de ${selected.name}`} onClick={e=>e.stopPropagation()}>
      <div className="lead-modal-drag-handle" aria-hidden="true"/>
      <button className="lead-modal-close" type="button" aria-label="Fechar resumo" onClick={closeDetail}>×</button>
      <>
        <div className="tenant-detail-head">
          <div className="tenant-detail-identity"><TenantPortrait name={selected.name}/><div><span className="kicker">RESUMO DO LEAD</span><h2>{selected.name}</h2><p>{[selected.title,selected.phone,selected.email].filter(Boolean).join(" · ")||"Dados de contato não informados"}</p>
            <p className="detail-badges">
              <span className={`folder-badge folder-${folderOf(selected)}`}>{FOLDER_LABEL[folderOf(selected)]}</span>
              {selected.ownerLabel&&<span className="owner-badge">Cliente {selected.ownerLabel}</span>}
              <button type="button" className={`sent-chip${sentLabel(selected)?(answeredBy(selected)==="bot"?" sent-bot":" sent-human"):""}`}
                aria-label={lastSentOf(selected)?`Desfazer marcação de resposta para ${selected.name}`:`Marcar que eu respondi ${selected.name} agora`}
                onClick={()=>markMessage(selected)}>
                {sentLabel(selected)?`✓ ${answeredBy(selected)==="bot"?"Bot respondeu":"Você respondeu"} · ${sentLabel(selected)}`:"✓ Marcar que eu respondi"}
              </button>
              {isWhatsapp&&<span className="badge whatsapp">Veio do WhatsApp</span>}
              {isWhatsapp&&whatsapp?.nomeConfirmado===false&&<span className="badge warn">Nome não confirmado</span>}
            </p>
          </div></div>
          <div className="detail-actions">
            <span className="detail-bot-control">
              <span className="detail-bot-label">Bot no WhatsApp<small>{selected.finished?"pedido finalizado":!validBotPhone(tenantPhone(selected))?"telefone incompleto":botState[selected.id]?"Bot ativo · respondendo automaticamente":"Bot inativo · pausado"}</small></span>
              <BotSwitch large on={!!botState[selected.id]} busy={botBusyId===selected.id||!botStatesLoaded}
                disabled={!botStatesLoaded||selected.finished||!validBotPhone(tenantPhone(selected))||botGlobalBusy}
                label={botState[selected.id]?`Desligar o bot de ${selected.name}`:`Ligar o bot de ${selected.name}`}
                onToggle={()=>toggleBot(selected)}/>
            </span>
            <button type="button" className="btn primary enviar-lead-btn" onClick={()=>setEnviarLeadOpen(true)}>
              <IconShare/>
              Enviar lead
            </button>
          </div>
        </div>
        {selected.aviso&&<div className="notice aviso-qualificado" role="status">⚑ <strong>Cliente qualificado.</strong> {selected.aviso.texto}</div>}
        {!!selected.promessas?.filter(pr=>!promiseDoneLocal.has(selected.profileId+pr.texto)).length&&<div className="detail-promises" role="status">
          <strong>📌 Promessa{selected.promessas!.length===1?"":"s"} para cumprir</strong>
          {selected.promessas!.filter(pr=>!promiseDoneLocal.has(selected.profileId+pr.texto)).map(pr=>
            <div key={pr.texto} className="detail-promise">
              <span>{pr.texto}{pr.em?<small> · {new Date(pr.em).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}</small>:null}</span>
              <span style={{display:"flex",gap:8}}>
                <button type="button" className="btn primary" onClick={()=>{void markPromiseDone(selected.profileId,pr.texto).then(r=>{if(!r.error){setPromiseDoneLocal(cur=>new Set(cur).add(selected.profileId+pr.texto));router.refresh();}});}}>Fiz</button>
                <button type="button" className="btn secondary" onClick={()=>{void markPromiseDone(selected.profileId,pr.texto).then(r=>{if(!r.error){setPromiseDoneLocal(cur=>new Set(cur).add(selected.profileId+pr.texto));router.refresh();}});}}>Descartar</button>
              </span>
            </div>)}
        </div>}
        {selected.acessoVinculo&&<div className="notice" role="status">◉ <strong>Vinculado a acessos no BancoImob.</strong> {selected.acessoVinculo.acessos} {selected.acessoVinculo.acessos===1?"acesso":"acessos"} · {selected.acessoVinculo.imoveis} {selected.acessoVinculo.imoveis===1?"imóvel visto":"imóveis vistos"}.</div>}
        {isWhatsapp&&<>
          <div className="qual-panel">
            <small>QUALIFICAÇÃO — WHATSAPP</small>
            {qualification.confirmed.length>0&&<ul className="qual-confirmed">{qualification.confirmed.map((item)=><li key={item}>✓ {item}</li>)}</ul>}
            {qualification.missing.length>0&&<p className="qual-missing">Ainda não informado: {qualification.missing.join(", ")}.</p>}
            {whatsapp?.atualizadoEm&&<p className="qual-updated">Última atualização da conversa: {formatDateTime(whatsapp.atualizadoEm) || whatsapp.atualizadoEm}</p>}
          </div>
          {historyLoading&&<div className="wa-messages" aria-busy="true" aria-label="Carregando conversa"><small>ÚLTIMAS MENSAGENS DA CONVERSA</small><div className="skeleton skeleton-msg"/><div className="skeleton skeleton-msg short"/></div>}
          {!historyLoading&&messages.length>0&&<div className="wa-messages">
            <small>ÚLTIMAS MENSAGENS DA CONVERSA</small>
            <ul>{messages.map((item,i)=><li key={i} className={item.role==="cliente"?"msg-client":"msg-agent"}><span>{item.role==="cliente"?"Cliente":"Atendente"}</span><p>{item.message}</p></li>)}</ul>
          </div>}
        </>}
        <div className="section-title profile-title"><div><h2>Perfil deste lead</h2></div></div>
        {!isWhatsapp&&!!selected.missingInfo?.length&&<p className="qual-missing">Para o match ficar certo, falta: {selected.missingInfo.join(", ")}.</p>}
        <div className="lead-highlights">
          {(()=>{const g=selected.guests ?? (whatsapp?.adultos!=null?whatsapp.adultos+(whatsapp.criancas||0):null);return g!=null&&<div><small>HÓSPEDES</small><strong>{g} pessoa{g===1?"":"s"}</strong></div>;})()}
          {(selected.checkin||selected.checkout)&&<div><small>PERÍODO</small><strong>{formatDateBR(selected.checkin)||"—"} até {formatDateBR(selected.checkout)||"—"}</strong></div>}
          {tenantBudget(selected)&&<div><small>ORÇAMENTO</small><strong>{tenantBudget(selected)}</strong></div>}
        </div>
        <div className="criteria-summary">
          {selected.locations.length>0&&<div><small>LOCALIZAÇÃO</small><strong>{selected.locations.join(", ")}</strong></div>}
          {selected.bedrooms!=null&&<div><small>DORMITÓRIOS</small><strong>A partir de {selected.bedrooms}</strong></div>}
          {selected.suites!=null&&<div><small>SUÍTES</small><strong>A partir de {selected.suites}</strong></div>}
          {selected.beachDistance!=null&&<div><small>PRAIA</small><strong>{selected.beachDistance===0?"Pé na areia":`Até ${selected.beachDistance} m`}</strong></div>}
        </div>
        {Object.entries(selected.amenities||{}).filter(([,v])=>v).length>0&&<div className="tenant-amenities">{Object.entries(selected.amenities).filter(([,v])=>v).map(([k])=><span key={k}>{({piscina:"Piscina",churrasqueira:"Churrasqueira",area_gourmet:"Área gourmet",servico_praia:"Serviço de praia"} as Record<string,string>)[k]||k}</span>)}</div>}
        <div className="match-results">
          <div className="section-title"><div><h2>Imóveis recomendados</h2></div><span className="result-count">{current.filter(item=>item.availability!=="indisponivel").length}</span></div>
          {error&&<div className="notice error" role="alert" key={error}>{error}</div>}
          {notice&&<div className="notice notice-ok" role="status" key={notice}><span className="notice-check" aria-hidden="true">✓</span>{notice}</div>}
          {([["disponivel","Livres no período"],["a_confirmar","A confirmar"],["indisponivel","Indisponíveis no período"]] as const).map(([avail,label])=>{
            const group=current.filter(item=>(item.availability||"a_confirmar")===avail);
            return group.length?<div key={avail} className="match-group"><h3 className="match-group-title">{label} <span>{group.length}</span></h3>{group.map(item=><article className={`match-card${avail==="indisponivel"?" is-unavailable":""}`} key={item.id}>
            <div className="match-cover" role={item.property?.cover?"button":undefined} tabIndex={item.property?.cover?0:undefined} aria-label={item.property?.cover?"Ampliar foto do imóvel":undefined} onClick={()=>item.property?.cover&&setPreviewImage(item.property.cover)} onKeyDown={e=>{if(item.property?.cover&&(e.key==="Enter"||e.key===" ")){e.preventDefault();setPreviewImage(item.property.cover);}}}>{item.property?.cover?<img src={item.property.cover} alt="" loading="lazy" decoding="async"/>:<span>≈ BancoImob</span>}<b>{item.compatibility_score}%</b></div>
            <div className="match-card-body">
              <div className="match-card-title"><div><small>{item.property?.codigo||"IMÓVEL"} · {item.property?.bairro||item.property?.cidade||"Litoral Norte"}</small><h3>{item.property?.titulo||"Imóvel do catálogo"}</h3></div><a href={anuncioUrl(item.property_id)} target="_blank" rel="noreferrer">Ver anúncio ↗</a></div>
              <p className="match-price">{item.priceLabel?<strong>{item.priceLabel}</strong>:<strong>Preço a confirmar</strong>}{item.budgetStatus&&<span className={`budget-badge ${item.budgetStatus}`}>{item.budgetStatus==="dentro"?"Dentro do orçamento":item.budgetStatus==="acima"?"Acima do orçamento":"Preço a confirmar"}</span>}{item.availability&&<span className={`budget-badge avail-${item.availability}`}>{item.availability==="disponivel"?"Livre no período":item.availability==="indisponivel"?"Indisponível no período":"Disponibilidade a confirmar"}</span>}</p>
              <p>{stripAnnouncementLink(item.reasoning)}</p>
              <div className="match-facts"><span>{item.property?.dormitorios??"—"} dorm.</span><span>{item.property?.suites??"—"} suítes</span><span>{item.property?.capacidade??"—"} pessoas</span><span>{item.property?.distancia_praia==null?"Distância n/d":item.property.distancia_praia===0?"Pé na areia":`${item.property.distancia_praia} m do mar`}</span></div>
              {item.matched_criteria?.length>0&&<div className="match-tags"><small>ATENDE</small>{item.matched_criteria.map((v,i)=><span className="good" key={i}>✓ {v}</span>)}</div>}
              {item.unmatched_criteria?.length>0&&<div className="match-tags"><small>A CONFIRMAR</small>{item.unmatched_criteria.map((v,i)=><span className="warn" key={i}>! {v}</span>)}</div>}
              <button type="button" className="match-send-wa" disabled={!!sendingRecId||!validBotPhone(tenantPhone(selected))} onClick={()=>void sendRecommendation(item)}><IconWhatsApp/>{sendingRecId===item.id?"Enviando…":sentRecIds.has(item.id)?"Enviar de novo para o lead no WhatsApp":"Enviar para o lead no WhatsApp"}</button>
              <footer>{item.model_name==="automatico"?"Match automático":item.model_name==="filtros"?"Match por filtros do perfil":`Analisado por ${item.model_name}`} · atualizado {new Date(item.generated_at).toLocaleString("pt-BR",{day:"2-digit",month:"2-digit",hour:"2-digit",minute:"2-digit"})}</footer>
            </div>
          </article>)}</div>:null;
          })}
          {!current.length&&!error&&<div className="empty compact">Nenhum imóvel do catálogo encaixa neste perfil agora. O match roda sozinho: assim que o perfil, um preço ou o calendário mudar, os recomendados aparecem aqui.</div>}
        </div>
      </>
    </section>
    </div>}

    {enviarLeadOpen&&selected&&<EnviarLeadModal
      lead={{
        nome: selected.name,
        checkin: selected.checkin,
        checkout: selected.checkout,
        pessoas: selected.guests ?? (whatsapp?.adultos!=null?whatsapp.adultos+(whatsapp.criancas||0):null),
        adultos: selected.people?.adultos ?? whatsapp?.adultos ?? null,
        criancas: selected.people?.criancas ?? whatsapp?.criancas ?? null,
        orcamento: tenantBudget(selected),
      }}
      recomendados={current.map(item=>({propertyId:item.property_id,availability:item.availability}))}
      onClose={()=>setEnviarLeadOpen(false)} />}

    {previewImage&&<div className="property-photo-backdrop" role="dialog" aria-modal="true" aria-label="Foto do imóvel ampliada" onClick={()=>setPreviewImage(null)}><div className="property-photo-dialog" onClick={e=>e.stopPropagation()}><button type="button" className="property-photo-close" aria-label="Fechar foto" onClick={()=>setPreviewImage(null)}>×</button><img src={previewImage} alt="Foto do imóvel" /></div></div>}

    {undoToast&&<div className="undo-toast" role="status">
      <span>{undoToast.toFinished?`Pedido de ${undoToast.tenant.name} finalizado.`:`Pedido de ${undoToast.tenant.name} reaberto.`}</span>
      <button type="button" disabled={busy} onClick={undoFinished}>Desfazer</button>
    </div>}

    {waBriefingId&&(()=>{const tenant=tenants.find(t=>t.id===waBriefingId);if(!tenant)return null;
      const wa=whatsappUrl(tenant.phone||tenant.whatsapp?.phone);
      const w=tenant.whatsapp;
      const guests=tenant.guests ?? (w?.adultos!=null?w.adultos+(w.criancas||0):null);
      const people=tenant.people ? `${tenant.people.adultos===99?"99 ou mais":tenant.people.adultos} adulto(s) + ${tenant.people.criancas} criança(s)` : w?.adultos!=null?`${w.adultos} adulto${w.adultos===1?"":"s"}${w.criancas?` + ${w.criancas} criança${w.criancas===1?"":"s"}`:""}`:guests!=null?`${guests} pessoa${guests===1?"":"s"}`:null;
      const period=(tenant.checkin||tenant.checkout)?`${formatDateBR(tenant.checkin)||"—"} → ${formatDateBR(tenant.checkout)||"—"}`:null;
      const budget=tenantBudget(tenant);
      const prioritario=(tenant.notes||"").trimStart().startsWith("⭐");
      const nota=(tenant.notes||"").replace(/^⭐\s*PRIORITÁRIO[^\n]*\n?/,"").split("\n").map(l=>l.trim()).find(Boolean)||null;
      return <div className="lead-modal-backdrop" onClick={()=>setWaBriefingId(null)}>
      <section ref={waPanelRef} className="lead-modal wa-briefing-modal" role="dialog" aria-modal="true" aria-label={`Perfil de ${tenant.name} antes do WhatsApp`} onClick={e=>e.stopPropagation()}>
        <div className="lead-modal-drag-handle" aria-hidden="true"/>
        <button className="lead-modal-close" type="button" aria-label="Fechar" onClick={()=>setWaBriefingId(null)}>×</button>
        <span className="kicker">ANTES DE CONVERSAR</span>
        <h2>{prioritario?"⭐ ":""}{tenant.name}</h2>
        {tenant.title&&<p className="wa-briefing-title">{tenant.title}</p>}
        {tenantSpecialDates(tenant).length>0&&<div className="wa-special-date-focus">{tenantSpecialDates(tenant).map(d=><strong key={d.label}>{d.label}</strong>)}</div>}
        <div className="lead-highlights wa-briefing-highlights">
          <div><small>PERÍODO</small><strong>{period||"Não informado"}</strong></div>
          <div><small>PESSOAS</small><strong>{people||"Não informado"}</strong></div>
          <div><small>ORÇAMENTO</small><strong>{budget||"Ainda não qualificado"}</strong></div>
        </div>
        {nota&&<p className="wa-briefing-note">{nota}</p>}
        {wa?<a className="btn wa-main wa-briefing-open" href={wa} target="_blank" rel="noopener noreferrer" onClick={()=>beginWhatsApp(tenant)}><IconWhatsApp/>Abrir WhatsApp</a>
        :<p className="wa-briefing-note">Telefone não informado ou incompleto — corrija no menu ⋯ → Editar o lead.</p>}
      </section>
      </div>;})()}

    {waReturnPromptId&&(()=>{const tenant=tenants.find(t=>t.id===waReturnPromptId);if(!tenant)return null;return <div className="lead-modal-backdrop" onClick={()=>setWaReturnPromptId(null)}><section className="lead-modal wa-return-modal" role="dialog" aria-modal="true" aria-label="Registrar contato no WhatsApp" onClick={e=>e.stopPropagation()}><div className="lead-modal-drag-handle" aria-hidden="true"/><button className="lead-modal-close" type="button" aria-label="Cancelar" onClick={()=>setWaReturnPromptId(null)}>×</button><span className="kicker">REGISTRAR ATENDIMENTO</span><h2>Você conseguiu falar com {tenant.name}?</h2>{tenantSpecialDates(tenant).length>0&&<div className="wa-special-date-focus">{tenantSpecialDates(tenant).map(d=><strong key={d.label}>{d.label}</strong>)}</div>}<p>Como deseja registrar esse contato?</p><div className="lead-form-actions wa-return-actions"><button type="button" className="btn wa-finish-outline" onClick={()=>{setWaReturnPromptId(null);toggleFinished(tenant);}}>Finalizar pedido</button>{answeredBy(tenant)==="humano"?<span className="wa-already-responded" role="status">✓ Você já respondeu</span>:<button type="button" className="btn primary" onClick={()=>{setWaReturnPromptId(null);markMessage(tenant,"humano");}}>Marcar que eu respondi</button>}<button type="button" className="btn ghost" onClick={()=>{setWaReturnPromptId(null);openForm("features",tenant);}}>Adicionar/editar informações</button><button type="button" className="btn ghost" onClick={()=>setWaReturnPromptId(null)}>Cancelar</button></div></section></div>;})()}

    {finishPromptId&&(()=>{const tenant=tenants.find(t=>t.id===finishPromptId);if(!tenant)return null;const options:[string,string][]=[["negocio_fechado","Fechou negócio"],["desistiu_viagem","Desistiu da viagem"],["fechou_outro_imovel","Alugou outro imóvel"],["fechou_com_outro","Alugou com outro corretor/imobiliária"],["sem_resposta","Sem resposta"],["orcamento_incompativel","Fora do orçamento"],["sem_imovel_compativel","Não encontrou imóvel"],["datas_indisponiveis","Datas indisponíveis"],["outro","Outro"]];return <div className="lead-modal-backdrop" onClick={()=>setFinishPromptId(null)}><section className="lead-modal finish-reason-modal" role="dialog" aria-modal="true" aria-label="Desfecho do pedido" onClick={e=>e.stopPropagation()}><div className="lead-modal-drag-handle" aria-hidden="true"/><button className="lead-modal-close" type="button" aria-label="Fechar" onClick={()=>setFinishPromptId(null)}>×</button><span className="kicker">ENCERRAR ATENDIMENTO</span><h2>O que aconteceu com {tenant.name}?</h2><div className="finish-reason-list">{options.map(([value,label])=><button type="button" key={value} onClick={()=>{setFinishPromptId(null);toggleFinished(tenant,value);}}>{label}<span>›</span></button>)}</div><button type="button" className="btn ghost" onClick={()=>setFinishPromptId(null)}>Cancelar</button></section></div>;})()}

    {formKind&&<div className={`lead-modal-backdrop${formClosing?" closing":""}`} onClick={closeForm}>
      <section ref={formPanelRef} className={`lead-modal lead-form-modal${formClosing?" closing":""}`} role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
        <div className="lead-modal-drag-handle" aria-hidden="true"/>
        <button className="lead-modal-close" type="button" aria-label="Fechar" onClick={closeForm}>×</button>
        <h2>{formKind==="edit"?"Editar cadastro":"Adicionar/editar informações"}</h2>
        {error&&<div className="notice error" role="alert" key={error}>{error}</div>}
        {formKind==="edit"?<div className="lead-form-grid">
          <label>Nome<input autoComplete="name" value={String(form.name??"")} onChange={e=>setForm({...form,name:e.target.value})}/></label>
          <label>Telefone / WhatsApp<input type="tel" autoComplete="tel" inputMode="tel" value={String(form.phone??"")} onChange={e=>setForm({...form,phone:e.target.value})}/></label>
          <label>E-mail<input type="email" autoComplete="email" inputMode="email" value={String(form.email??"")} onChange={e=>setForm({...form,email:e.target.value})}/></label>
          <label className="wide">Observações<textarea rows={3} value={String(form.notes??"")} onChange={e=>setForm({...form,notes:e.target.value})}/></label>
          <div className="wide contratual-fold">
            <button type="button" className="contratual-fold-head" aria-expanded={contratualOpen}
              onClick={()=>setContratualOpen(!contratualOpen)}>
              <span>Dados contratuais</span>
              <span className="contratual-fold-status">{temDadosContratuais(normalizeDadosContratuais({
                nome:String(form.dc_nome??""),estadoCivil:String(form.dc_estadoCivil??""),profissao:String(form.dc_profissao??""),
                endereco:String(form.dc_endereco??""),rg:String(form.dc_rg??""),cpf:String(form.dc_cpf??""),
                bairro:String(form.dc_bairro??""),cep:String(form.dc_cep??""),email:String(form.dc_email??""),
              }))?"preenchido ✓":""}</span>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
                style={{transform:contratualOpen?"rotate(180deg)":"none",transition:"transform .2s"}}><path d="m6 9 6 6 6-6"/></svg>
            </button>
            {contratualOpen&&<div className="lead-form-grid contratual-grid">
              {DADOS_CONTRATUAIS_CAMPOS.map(({key,label})=>{
                const formKey="dc_"+key;
                const value=String(form[formKey]??"");
                const aviso=key==="cpf"&&value.trim()&&!cpfValido(value)
                  ?"CPF inválido — a Clicksign recusa. Confira antes de gerar o contrato."
                  :key==="email"&&value.trim()&&!emailValido(value)
                    ?"E-mail inválido — confira antes de gerar o contrato.":null;
                return <label key={key} className={key==="nome"||key==="endereco"||key==="email"?"wide":""}>{label}
                  <input value={value}
                    autoComplete={key==="nome"?"name":key==="email"?"email":key==="cep"?"postal-code":undefined}
                    inputMode={key==="cpf"||key==="cep"?"numeric":key==="email"?"email":undefined}
                    type={key==="email"?"email":"text"}
                    onChange={e=>setForm({...form,[formKey]:e.target.value})}/>
                  {aviso&&<span className="contratual-aviso" role="alert">{aviso}</span>}
                </label>;
              })}
            </div>}
          </div>
        </div>:<div className="lead-form-grid">
          <label className="wide">Praias / localização (separadas por vírgula)<input value={String(form.locations??"")} onChange={e=>setForm({...form,locations:e.target.value})} placeholder="Juquehy, Barra do Una"/></label>
          <div className="wide people-field"><span className="field-label">Quantidade de pessoas</span>
            <PeoplePicker adultos={Number(form.adultos??1)||1} criancas={Number(form.criancas??0)||0}
              onChange={(adultos,criancas)=>setForm({...form,adultos,criancas,guests:String(adultos+criancas)})}/>
          </div>
          <label>Orçamento total<BudgetInput value={String(form.budget??"")} onChange={v=>setForm({...form,budget:v})}/></label>
          <label>Check-in<input type="date" value={String(form.checkin??"")} onChange={e=>setForm({...form,checkin:e.target.value})}/></label>
          <label>Check-out<input type="date" value={String(form.checkout??"")} onChange={e=>setForm({...form,checkout:e.target.value})}/></label>
          <label>Dormitórios (mín.)<input inputMode="numeric" value={String(form.bedrooms??"")} onChange={e=>setForm({...form,bedrooms:e.target.value})}/></label>
          <label>Suítes (mín.)<input inputMode="numeric" value={String(form.suites??"")} onChange={e=>setForm({...form,suites:e.target.value})}/></label>
          <label>Distância da praia (m)<input inputMode="numeric" value={String(form.beachDistance??"")} onChange={e=>setForm({...form,beachDistance:e.target.value})}/></label>
          <div className="lead-form-checks wide">
            {([["piscina","Piscina"],["churrasqueira","Churrasqueira"],["areaGourmet","Área gourmet"],["servicoPraia","Serviço de praia"]] as const).map(([key,label])=>
              <label key={key}><input type="checkbox" checked={!!form[key]} onChange={e=>setForm({...form,[key]:e.target.checked})}/> {label}</label>)}
          </div>
          <label className="wide">Preferências / observações<textarea rows={3} value={String(form.preferences??"")} onChange={e=>setForm({...form,preferences:e.target.value})}/></label>
        </div>}
        <div className="lead-form-actions">
          <button className="btn ghost" type="button" disabled={busy} onClick={closeForm}>Cancelar</button>
          <button className="btn wa-main" type="button" disabled={busy} aria-busy={busy||undefined} onClick={saveForm}>{busy?<><span className="btn-spinner" aria-hidden="true"/>Salvando…</>:"Salvar"}</button>
        </div>
      </section>
    </div>}
  </div>;
}
