"use client";

import { useEffect, useMemo, useState } from "react";
import { getBotActive, getBotGlobal, getBotStates, setBotActive, setBotGlobal, setLeadFinished, updateLead, updateLeadCharacteristics } from "@/app/actions";
import { anuncioUrl, budgetLabel, formatDateBR, formatPeriodBR, relativeActivity, stripAnnouncementLink, whatsappUrl } from "@/lib/consulta";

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
  preferences: string | null; whatsapp?: WhatsappInfo;
  aviso?: { texto: string; imovel: string | null; em: string | null };
  acessoVinculo?: { acessos: number; imoveis: number };
  updatedAt: string | null;
  lastActivityAt: string | null; qualifiedFields: number; finished: boolean;
  ownerLabel?: string | null;
};
type Recommendation = {
  id: string; profile_id: string; property_id: string; compatibility_score: number;
  reasoning: string; matched_criteria: string[]; unmatched_criteria: string[];
  model_name: string; status: string; generated_at: string; budgetStatus?: BudgetStatus; priceLabel?: string | null;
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
const IconPencil = () => ico(<><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></>);
const IconSparkles = () => ico(<><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/><circle cx="12" cy="12" r="3"/></>);
const IconSliders = () => ico(<><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h13M21 18h-1"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="19" cy="18" r="2"/></>);
const IconBot = () => ico(<><rect x="4" y="8" width="16" height="12" rx="2"/><path d="M12 8V4M8 4h8"/><circle cx="9" cy="14" r="1" fill="currentColor"/><circle cx="15" cy="14" r="1" fill="currentColor"/></>);
const IconCheck = () => ico(<><circle cx="12" cy="12" r="9"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/></>);
const IconReopen = () => ico(<><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></>);

const formatDateTime = (value: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

function tenantBudget(tenant: Tenant): string | null {
  return budgetLabel(tenant.whatsapp?.orcamentoValor, tenant.whatsapp?.orcamentoTipo ?? null, tenant.budget);
}

/** Resumo enxuto da qualificação para a lista: datas · hóspedes · orçamento · praia. */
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

export function TenantWorkspace({ tenants, initialRecommendations, view = "leads", isAdmin = false }: { tenants: Tenant[]; initialRecommendations: Recommendation[]; view?: "leads" | "finalizados"; isAdmin?: boolean }) {
  const [selectedId,setSelectedId]=useState("");
  const [detailOpen,setDetailOpen]=useState(false);
  const [menuId,setMenuId]=useState("");
  const [formKind,setFormKind]=useState<"edit"|"features"|null>(null);
  const [formTenantId,setFormTenantId]=useState("");
  const [form,setForm]=useState<Record<string,string|boolean>>({});
  const selectTenant=(id:string)=>{
    setSelectedId(id);setError("");setNotice("");setMenuId("");setDetailOpen(true);
  };
  const [recommendations,setRecommendations]=useState(initialRecommendations);
  const [query,setQuery]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [fullMessages,setFullMessages]=useState<WhatsappMessage[] | null>(null);
  const [botState,setBotState]=useState<Record<string,boolean>>({});
  const [botGlobal,setBotGlobalState]=useState<boolean|null>(null);
  const [botGlobalBusy,setBotGlobalBusy]=useState(false);
  useEffect(()=>{ if(!isAdmin) return; let c=false; getBotGlobal().then(r=>{ if(!c){ setBotGlobalState(r.active); if(r.error) setError(r.error); } }).catch(()=>{ if(!c){ setBotGlobalState(false); setError("Não consegui ler o estado do bot. Recarregue a página."); } }); return ()=>{c=true;}; },[isAdmin]);
  async function toggleBotGlobal(){
    if(botGlobalBusy||botGlobal===null) return;
    const next=!botGlobal;
    if(!next && !window.confirm("Desativar o bot em TODAS as conversas? Nenhum lead recebe resposta automática até você ativar de novo aqui.")) return;
    setBotGlobalBusy(true);setError("");setNotice("");
    try{
      const r=await setBotGlobal(next);
      if(r.error){setError(r.error);return;}
      // Relê do banco: o selo mostra o estado gravado, não o clique.
      const check=await getBotGlobal();
      if(check.error){setError(check.error);return;}
      setBotGlobalState(check.active);
      if(check.active!==next){setError("O estado do bot não mudou no banco. Tente de novo; se repetir, me manda esta mensagem.");return;}
      setNotice(check.active?"Bot ativado para as conversas liberadas.":"Bot desativado em todas as conversas.");
    }catch{
      setError("Não consegui mudar o estado do bot agora. Recarregue a página e tente de novo.");
    }finally{setBotGlobalBusy(false);}
  }
  const selected=tenants.find(t=>t.id===selectedId);
  const selectedProfileId=selected?.profileId||"";
  const current=useMemo(()=>recommendations
    .filter(r=>selectedProfileId && r.profile_id===selectedProfileId)
    .sort((a,b)=>{
      const rank=(r:Recommendation)=>r.budgetStatus==="dentro"?0:r.budgetStatus==="acima"?2:1;
      return rank(a)-rank(b) || b.compatibility_score-a.compatibility_score;
    }),[recommendations,selectedProfileId]);
  const visible=tenants.filter(t=>[t.name,t.phone,t.email,t.title,...t.locations].join(" ").toLocaleLowerCase("pt-BR").includes(query.toLocaleLowerCase("pt-BR")));
  const isWhatsapp = selected?.source === "whatsapp" || selected?.whatsapp != null;
  const whatsapp = selected?.whatsapp;
  const conversationKey = whatsapp?.conversationKey || null;

  // Histórico completo (opcional): só chama a rota quando há conversationKey.
  // Sem SUPABASE_SERVICE_ROLE_KEY no servidor a rota responde available:false e
  // a UI segue usando só as últimas mensagens sincronizadas em regras.
  useEffect(()=>{
    setFullMessages(null);
    if(!conversationKey || !selectedProfileId) return;
    let cancelled=false;
    fetch(`/api/whatsapp-history?profileId=${encodeURIComponent(selectedProfileId)}`)
      .then((response)=>response.json())
      .then((payload)=>{
        if(cancelled) return;
        if(payload?.available && Array.isArray(payload.messages) && payload.messages.length) {
          setFullMessages(payload.messages.filter((item: { message?: unknown })=>typeof item?.message === "string" && item.message.length > 0));
        }
      })
      .catch(()=>{ /* rota indisponível: segue com o resumo sincronizado */ });
    return ()=>{cancelled=true;};
  },[conversationKey, selectedProfileId]);

  // Botão Ativar/Pausar IA já abre no estado real gravado no banco.
  const selectedPhone = selected?.phone || whatsapp?.phone || "";
  const selectedIdForBot = selected?.id || "";
  useEffect(()=>{
    if(!selectedPhone || !selectedIdForBot) return;
    let cancelled=false;
    getBotActive(selectedPhone)
      .then((r)=>{ if(!cancelled) setBotState(prev=>({...prev,[selectedIdForBot]:r.active})); })
      .catch(()=>{ /* sem estado: botão fica em Ativar */ });
    return ()=>{cancelled=true;};
  },[selectedPhone, selectedIdForBot]);

  // Identificador visual: estado do bot de todos os leads da lista.
  const tenantPhonesKey = tenants.map(t=>t.phone||t.whatsapp?.phone||"").join(",");
  useEffect(()=>{
    const phones=tenantPhonesKey.split(",").filter(Boolean);
    if(!phones.length)return;
    let cancelled=false;
    getBotStates(phones).then(states=>{
      if(cancelled)return;
      setBotState(prev=>{
        const next={...prev};
        tenants.forEach(t=>{
          let phone=String(t.phone||t.whatsapp?.phone||"").replace(/\D/g,"");
          if(phone.length===10||phone.length===11)phone="55"+phone;
          if(phone in states)next[t.id]=!!states[phone];
          else if(next[t.id]===undefined)next[t.id]=false;
        });
        return next;
      });
    }).catch(()=>undefined);
    return ()=>{cancelled=true;};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[tenantPhonesKey]);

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
    const phone=tenant.phone||tenant.whatsapp?.phone||"";
    if(!phone){setError("Este lead não tem telefone de WhatsApp cadastrado.");return;}
    const next=!(botState[tenant.id]??false);
    setBusy(true);setError("");
    const r=await setBotActive(phone,next);
    setBusy(false);setMenuId("");
    if(r.error){setError(r.error);return;}
    setBotState(prev=>({...prev,[tenant.id]:next}));
    setNotice(next?`Bot ativado para ${tenant.name}: as próximas mensagens dele no WhatsApp serão respondidas automaticamente.`:`Bot pausado para ${tenant.name}: você assume a conversa.`);
  }

  function openMenu(tenant:Tenant) {
    const opening=menuId!==tenant.id;
    setMenuId(opening?tenant.id:"");
    const phone=tenant.phone||tenant.whatsapp?.phone||"";
    if(opening&&phone&&botState[tenant.id]===undefined){
      getBotActive(phone).then(r=>setBotState(prev=>({...prev,[tenant.id]:r.active}))).catch(()=>undefined);
    }
  }

  function openForm(kind:"edit"|"features",tenant:Tenant) {
    setMenuId("");setFormKind(kind);setFormTenantId(tenant.id);setError("");
    setForm(kind==="edit"?{
      name:tenant.name,phone:tenant.phone||"",email:tenant.email||"",notes:tenant.notes||"",
    }:{
      locations:tenant.locations.join(", "),guests:tenant.guests?.toString()||"",
      checkin:tenant.checkin||"",checkout:tenant.checkout||"",
      budget:tenant.budget?.toString()||"",bedrooms:tenant.bedrooms?.toString()||"",
      suites:tenant.suites?.toString()||"",beachDistance:tenant.beachDistance?.toString()||"",
      piscina:!!tenant.amenities?.piscina,churrasqueira:!!tenant.amenities?.churrasqueira,
      areaGourmet:!!tenant.amenities?.area_gourmet,servicoPraia:!!tenant.amenities?.servico_praia,
      preferences:tenant.preferences||"",
    });
  }

  async function saveForm() {
    const tenant=tenants.find(t=>t.id===formTenantId);
    if(!tenant||!formKind)return;
    setBusy(true);setError("");
    const text=(key:string)=>String(form[key]??"");
    const r=formKind==="edit"
      ? await updateLead(tenant.id,{name:text("name"),phone:text("phone"),email:text("email"),notes:text("notes")})
      : await updateLeadCharacteristics(tenant.profileId,{
          locations:text("locations"),guests:text("guests"),checkin:text("checkin"),checkout:text("checkout"),
          budget:text("budget"),bedrooms:text("bedrooms"),suites:text("suites"),beachDistance:text("beachDistance"),
          piscina:!!form.piscina,churrasqueira:!!form.churrasqueira,areaGourmet:!!form.areaGourmet,
          servicoPraia:!!form.servicoPraia,preferences:text("preferences"),
        });
    setBusy(false);
    if(r.error){setError(r.error);return;}
    window.location.reload();
  }

  async function toggleFinished(tenant:Tenant) {
    setBusy(true);setError("");setMenuId("");
    const r=await setLeadFinished(tenant.id,tenant.phone||tenant.whatsapp?.phone||"",!tenant.finished);
    setBusy(false);
    if(r.error){setError(r.error);return;}
    window.location.reload();
  }

  async function match(profileId:string) {
    if(!profileId) return;
    setBusy(true);setError("");setNotice("");
    try {
      const response=await fetch(`/api/profiles/${profileId}/analyze`,{method:"POST"});
      const payload=await response.json();
      if(!response.ok)throw new Error(payload.error||"Não foi possível fazer o match.");
      setRecommendations(previous=>[...previous.filter(item=>item.profile_id!==profileId||item.status!=="sugerido"),...(payload.recommendations||[])]);
      setNotice(payload.count? `${payload.count} imóveis recomendados entre ${payload.technical_count} opções que passaram pelos critérios.` : payload.message||"Nenhum imóvel compatível encontrado.");
    } catch(e) {
      setError(e instanceof Error?e.message:"Erro inesperado ao analisar.");
    } finally {setBusy(false);}
  }

  if(!tenants.length) return <div className="empty"><strong>{view==="finalizados"?"Nenhum pedido finalizado ainda.":"Nenhum lead ainda."}</strong><span>{view==="finalizados"?"Quando você marcar um pedido como finalizado no menu ⋯ do lead, ele vem para cá.":"Quando um cliente conversar no WhatsApp, o robô cadastra e qualifica aqui sozinho."}</span></div>;

  return <div className="tenant-workspace">
    <section className="tenant-list-panel">
      <div className="section-title"><div><h2>{view==="finalizados"?"Pedidos finalizados":"Leads"}</h2></div>{isAdmin&&view!=="finalizados"&&<button type="button" className={botGlobal?"btn bot-global-btn on":"btn bot-global-btn off"} disabled={botGlobalBusy||botGlobal===null} onClick={toggleBotGlobal}>{botGlobal===null?"Bot: …":botGlobalBusy?"Salvando…":botGlobal?"Desativar bot (todas)":"Ativar bot (todas)"}</button>}</div>
      {isAdmin&&view!=="finalizados"&&botGlobal!==null&&<p className="bot-global-state">{botGlobal?"● Bot ativo nas conversas liberadas":"○ Bot desativado em todas as conversas"}</p>}
      {error&&!detailOpen&&!formKind&&<div className="notice error" role="alert">{error}</div>}
      {notice&&!detailOpen&&<div className="notice" role="status">{notice}</div>}
      <div className="toolbar tenant-search"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar lead, telefone ou praia…"/></div>
      <div className="tenant-list">
        {visible.map(tenant=>{
          const wa=whatsappUrl(tenant.phone||tenant.whatsapp?.phone);
          const activity=relativeActivity(tenant.lastActivityAt);
          return <article className={selectedId===tenant.id?"tenant-item active":"tenant-item"} key={tenant.id}>
          <button className="tenant-select" type="button" onClick={()=>selectTenant(tenant.id)}>
            <span className="tenant-avatar">{tenant.name.trim().slice(0,1).toUpperCase()}</span>
            <span className="tenant-summary"><strong>{tenant.name}{tenant.whatsapp && tenant.whatsapp.nomeConfirmado === false ? " · nome não confirmado" : ""}{activity?` · ${activity}`:""}</strong><small>{tenantSummaryLine(tenant)}</small><span className="tenant-badges">{tenant.ownerLabel&&<span className="owner-badge">Cliente de {tenant.ownerLabel}</span>}<span className={botState[tenant.id]?"bot-badge active":"bot-badge inactive"}>{botState[tenant.id]?"● Bot ativo":"○ Bot inativo"}</span>{tenant.aviso&&<span className="aviso-badge">⚑ Qualificado{tenant.aviso.imovel?` · ${tenant.aviso.imovel}`:""}</span>}</span></span>
          </button>
          <span className="tenant-menu-wrap">
            <button className="tenant-menu-btn" type="button" aria-label={`Opções de ${tenant.name}`} aria-expanded={menuId===tenant.id} onClick={()=>openMenu(tenant)}>⋯</button>
            {menuId===tenant.id&&<span className="tenant-menu" role="menu">
              <button type="button" onClick={()=>openForm("edit",tenant)}><IconPencil/>Editar o lead</button>
              {wa&&<a href={wa} target="_blank" rel="noreferrer" role="menuitem"><IconWhatsApp/>Conversar no WhatsApp</a>}
              {tenant.profileId&&<button type="button" disabled={busy} onClick={()=>{setMenuId("");match(tenant.profileId);}}><IconSparkles/>Atualizar recomendações</button>}
              <button type="button" onClick={()=>openForm("features",tenant)}><IconSliders/>Adicionar características</button>
              <button type="button" disabled={busy} onClick={()=>toggleBot(tenant)}><IconBot/>{botState[tenant.id]?"Pausar bot":"Ativar bot"}</button>
              <button type="button" disabled={busy} onClick={()=>toggleFinished(tenant)}>{tenant.finished?<><IconReopen/>Reabrir pedido</>:<><IconCheck/>Pedido finalizado</>}</button>
            </span>}
          </span>
        </article>;})}
        {!visible.length&&<p className="empty compact">Nenhum lead encontrado.</p>}
      </div>
    </section>

    {detailOpen&&selected&&<div className="lead-modal-backdrop" onClick={()=>setDetailOpen(false)}>
    <section className="tenant-detail-panel lead-modal" role="dialog" aria-modal="true" aria-label={`Resumo de ${selected.name}`} onClick={e=>e.stopPropagation()}>
      <button className="lead-modal-close" type="button" aria-label="Fechar resumo" onClick={()=>setDetailOpen(false)}>×</button>
      <>
        <div className="tenant-detail-head">
          <div><span className="kicker">RESUMO DO LEAD</span><h2>{selected.name}</h2><p>{[selected.title,selected.phone,selected.email].filter(Boolean).join(" · ")||"Dados de contato não informados"}</p>
            <p className="detail-badges">
              {selected.ownerLabel&&<span className="owner-badge">Cliente de {selected.ownerLabel}</span>}
              {isWhatsapp&&<span className="badge whatsapp">Veio do WhatsApp</span>}
              {isWhatsapp&&whatsapp?.nomeConfirmado===false&&<span className="badge warn">Nome não confirmado</span>}
              <span className={botState[selected.id]?"bot-badge active":"bot-badge inactive"}>{botState[selected.id]?"● Bot ativo":"○ Bot inativo"}</span>
            </p>
          </div>
          <div className="detail-actions">
            {(selected.phone||whatsapp?.phone)&&<button className="btn ghost" type="button" disabled={busy} onClick={()=>toggleBot(selected)}>{botState[selected.id]?"Pausar IA no WhatsApp":"Ativar IA no WhatsApp"}</button>}
          </div>
        </div>
        {selected.aviso&&<div className="notice aviso-qualificado" role="status">⚑ <strong>Cliente qualificado.</strong> {selected.aviso.texto}</div>}
        {selected.acessoVinculo&&<div className="notice" role="status">◉ <strong>Vinculado a acessos no BancoImob.</strong> {selected.acessoVinculo.acessos} {selected.acessoVinculo.acessos===1?"acesso":"acessos"} · {selected.acessoVinculo.imoveis} {selected.acessoVinculo.imoveis===1?"imóvel visto":"imóveis vistos"}.</div>}
        {isWhatsapp&&<>
          <div className="qual-panel">
            <small>QUALIFICAÇÃO — WHATSAPP</small>
            {qualification.confirmed.length>0&&<ul className="qual-confirmed">{qualification.confirmed.map((item)=><li key={item}>✓ {item}</li>)}</ul>}
            {qualification.missing.length>0&&<p className="qual-missing">Ainda não informado: {qualification.missing.join(", ")}.</p>}
            {whatsapp?.atualizadoEm&&<p className="qual-updated">Última atualização da conversa: {formatDateTime(whatsapp.atualizadoEm) || whatsapp.atualizadoEm}</p>}
          </div>
          {messages.length>0&&<div className="wa-messages">
            <small>ÚLTIMAS MENSAGENS DA CONVERSA</small>
            <ul>{messages.map((item,i)=><li key={i} className={item.role==="cliente"?"msg-client":"msg-agent"}><span>{item.role==="cliente"?"Cliente":"Atendente"}</span><p>{item.message}</p></li>)}</ul>
          </div>}
        </>}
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
          <div className="section-title"><div><h2>Imóveis recomendados pelo robô</h2><small>Do catálogo do BancoImob, dentro do orçamento primeiro</small></div><span className="result-count">{current.length}</span></div>
          {error&&<div className="notice error" role="alert">{error}</div>}
          {notice&&<div className="notice" role="status">{notice}</div>}
          {current.map(item=><article className="match-card" key={item.id}>
            <div className="match-cover">{item.property?.cover?<img src={item.property.cover} alt=""/>:<span>≈ BancoImob</span>}<b>{item.compatibility_score}%</b></div>
            <div className="match-card-body">
              <div className="match-card-title"><div><small>{item.property?.codigo||"IMÓVEL"} · {item.property?.bairro||item.property?.cidade||"Litoral Norte"}</small><h3>{item.property?.titulo||"Imóvel do catálogo"}</h3></div><a href={anuncioUrl(item.property_id)} target="_blank" rel="noreferrer">Ver anúncio ↗</a></div>
              <p className="match-price">{item.priceLabel?<strong>{item.priceLabel}</strong>:<strong>Preço a confirmar</strong>}{item.budgetStatus&&<span className={`budget-badge ${item.budgetStatus}`}>{item.budgetStatus==="dentro"?"Dentro do orçamento":item.budgetStatus==="acima"?"Acima do orçamento":"Preço a confirmar"}</span>}</p>
              <p>{stripAnnouncementLink(item.reasoning)}</p>
              <div className="match-facts"><span>{item.property?.dormitorios??"—"} dorm.</span><span>{item.property?.suites??"—"} suítes</span><span>{item.property?.capacidade??"—"} pessoas</span><span>{item.property?.distancia_praia==null?"Distância n/d":item.property.distancia_praia===0?"Pé na areia":`${item.property.distancia_praia} m do mar`}</span></div>
              {item.matched_criteria?.length>0&&<div className="match-tags"><small>ATENDE</small>{item.matched_criteria.map((v,i)=><span className="good" key={i}>✓ {v}</span>)}</div>}
              {item.unmatched_criteria?.length>0&&<div className="match-tags"><small>A CONFIRMAR</small>{item.unmatched_criteria.map((v,i)=><span className="warn" key={i}>! {v}</span>)}</div>}
              <footer>Analisado por {item.model_name} · {new Date(item.generated_at).toLocaleString("pt-BR")}</footer>
            </div>
          </article>)}
          {!current.length&&!error&&<div className="empty compact">O robô ainda não recomendou imóveis para este lead — assim que a qualificação avançar no WhatsApp, eles aparecem aqui.</div>}
        </div>
      </>
    </section>
    </div>}

    {formKind&&<div className="lead-modal-backdrop" onClick={()=>setFormKind(null)}>
      <section className="lead-modal lead-form-modal" role="dialog" aria-modal="true" onClick={e=>e.stopPropagation()}>
        <button className="lead-modal-close" type="button" aria-label="Fechar" onClick={()=>setFormKind(null)}>×</button>
        <h2>{formKind==="edit"?"Editar o lead":"Adicionar características"}</h2>
        {error&&<div className="notice error" role="alert">{error}</div>}
        {formKind==="edit"?<div className="lead-form-grid">
          <label>Nome<input value={String(form.name??"")} onChange={e=>setForm({...form,name:e.target.value})}/></label>
          <label>Telefone / WhatsApp<input inputMode="tel" value={String(form.phone??"")} onChange={e=>setForm({...form,phone:e.target.value})}/></label>
          <label>E-mail<input type="email" value={String(form.email??"")} onChange={e=>setForm({...form,email:e.target.value})}/></label>
          <label className="wide">Observações<textarea rows={3} value={String(form.notes??"")} onChange={e=>setForm({...form,notes:e.target.value})}/></label>
        </div>:<div className="lead-form-grid">
          <label className="wide">Praias / localização (separadas por vírgula)<input value={String(form.locations??"")} onChange={e=>setForm({...form,locations:e.target.value})} placeholder="Juquehy, Barra do Una"/></label>
          <label>Hóspedes<input inputMode="numeric" value={String(form.guests??"")} onChange={e=>setForm({...form,guests:e.target.value})}/></label>
          <label>Orçamento total (R$)<input inputMode="decimal" value={String(form.budget??"")} onChange={e=>setForm({...form,budget:e.target.value})}/></label>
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
          <button className="btn ghost" type="button" onClick={()=>setFormKind(null)}>Cancelar</button>
          <button className="btn wa-main" type="button" disabled={busy} onClick={saveForm}>{busy?"Salvando…":"Salvar"}</button>
        </div>
      </section>
    </div>}
  </div>;
}
