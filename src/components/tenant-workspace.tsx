"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { getBotActive, renameLead, setBotActive } from "@/app/actions";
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
  preferences: string | null; whatsapp?: WhatsappInfo; updatedAt: string | null;
  lastActivityAt: string | null; qualifiedFields: number;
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

export function TenantWorkspace({ tenants, initialRecommendations }: { tenants: Tenant[]; initialRecommendations: Recommendation[] }) {
  const [selectedId,setSelectedId]=useState(tenants[0]?.id||"");
  const firstId=tenants[0]?.id||"";
  useEffect(()=>{if(firstId)setSelectedId(firstId)},[firstId]);
  const detailRef=useRef<HTMLElement|null>(null);
  const selectTenant=(id:string)=>{
    setSelectedId(id);setError("");setNotice("");
    // No celular a lista fica acima do detalhe: rola até o resumo do lead.
    if(window.innerWidth<1050) requestAnimationFrame(()=>detailRef.current?.scrollIntoView({behavior:"smooth",block:"start"}));
  };
  const [recommendations,setRecommendations]=useState(initialRecommendations);
  const [query,setQuery]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [fullMessages,setFullMessages]=useState<WhatsappMessage[] | null>(null);
  const [botState,setBotState]=useState<Record<string,boolean>>({});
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

  if(!tenants.length) return <div className="empty"><strong>Nenhum lead ainda.</strong><span>Quando um cliente conversar no WhatsApp, o robô cadastra e qualifica aqui sozinho.</span></div>;

  return <div className="tenant-workspace">
    <section className="tenant-list-panel">
      <div className="section-title"><div><h2>Leads</h2><small>{tenants.length} · mais recentes primeiro</small></div></div>
      <div className="toolbar tenant-search"><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar lead, telefone ou praia…"/></div>
      <div className="tenant-list">
        {visible.map(tenant=>{
          const wa=whatsappUrl(tenant.phone||tenant.whatsapp?.phone);
          const activity=relativeActivity(tenant.lastActivityAt);
          return <article className={selectedId===tenant.id?"tenant-item active":"tenant-item"} key={tenant.id}>
          <button className="tenant-select" type="button" onClick={()=>selectTenant(tenant.id)}>
            <span className="tenant-avatar">{tenant.name.trim().slice(0,1).toUpperCase()}</span>
            <span className="tenant-summary"><strong>{tenant.name}{tenant.whatsapp && tenant.whatsapp.nomeConfirmado === false ? " · nome não confirmado" : ""}{activity?` · ${activity}`:""}</strong><small>{tenantSummaryLine(tenant)}</small></span>
          </button>
          {wa&&<a className="wa-btn" href={wa} target="_blank" rel="noreferrer" aria-label={`Conversar com ${tenant.name} no WhatsApp`}>WhatsApp</a>}
        </article>;})}
        {!visible.length&&<p className="empty compact">Nenhum lead encontrado.</p>}
      </div>
    </section>

    <section className="tenant-detail-panel" ref={detailRef}>
      {selected?<>
        <div className="tenant-detail-head">
          <div><span className="kicker">RESUMO DO LEAD</span><h2>{selected.name}</h2><p>{[selected.title,selected.phone,selected.email].filter(Boolean).join(" · ")||"Dados de contato não informados"}</p>
            <p className="detail-badges">
              {isWhatsapp&&<span className="badge whatsapp">Veio do WhatsApp</span>}
              {isWhatsapp&&whatsapp?.nomeConfirmado===false&&<span className="badge warn">Nome não confirmado</span>}
            </p>
          </div>
          <div className="detail-actions">
            <button className="btn ghost" type="button" disabled={busy} onClick={async()=>{
              const name=window.prompt("Nome do lead",selected.name)?.trim();
              if(!name||name===selected.name)return;
              setBusy(true);setError("");
              const r=await renameLead(selected.id,name);
              setBusy(false);
              if(r.error){setError(r.error);return;}
              window.location.reload();
            }}>Editar nome</button>
            {whatsappUrl(selected.phone||whatsapp?.phone)&&<a className="btn wa-main" href={whatsappUrl(selected.phone||whatsapp?.phone)||"#"} target="_blank" rel="noreferrer">Conversar no WhatsApp</a>}
            {selected.profileId&&<button className="btn ghost" type="button" disabled={busy} onClick={()=>match(selected.profileId)}>{busy?"Atualizando…":"Atualizar recomendações"}</button>}
            {(selected.phone||whatsapp?.phone)&&<button className="btn ghost" type="button" disabled={busy} onClick={async()=>{
              const phone=selected.phone||whatsapp?.phone||"";
              const next=!(botState[selected.id]??false);
              setBusy(true);setError("");
              const r=await setBotActive(phone,next);
              setBusy(false);
              if(r.error){setError(r.error);return;}
              setBotState(prev=>({...prev,[selected.id]:next}));
              setNotice(next?"IA ativada para este lead: as próximas mensagens dele no WhatsApp serão respondidas automaticamente.":"IA pausada para este lead: você assume a conversa.");
            }}>{botState[selected.id]?"Pausar IA no WhatsApp":"Ativar IA no WhatsApp"}</button>}
          </div>
        </div>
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
        <div className="criteria-summary">
          {selected.locations.length>0&&<div><small>LOCALIZAÇÃO</small><strong>{selected.locations.join(", ")}</strong></div>}
          {selected.guests!=null&&<div><small>HÓSPEDES</small><strong>{selected.guests} pessoas</strong></div>}
          {(selected.checkin||selected.checkout)&&<div><small>PERÍODO</small><strong>{formatDateBR(selected.checkin)||"—"} até {formatDateBR(selected.checkout)||"—"}</strong></div>}
          {tenantBudget(selected)&&<div><small>ORÇAMENTO</small><strong>{tenantBudget(selected)}</strong></div>}
          {selected.bedrooms!=null&&<div><small>DORMITÓRIOS</small><strong>A partir de {selected.bedrooms}</strong></div>}
          {selected.suites!=null&&<div><small>SUÍTES</small><strong>A partir de {selected.suites}</strong></div>}
          {selected.beachDistance!=null&&<div><small>PRAIA</small><strong>{selected.beachDistance===0?"Pé na areia":`Até ${selected.beachDistance} m`}</strong></div>}
        </div>
        {Object.entries(selected.amenities||{}).filter(([,v])=>v).length>0&&<div className="tenant-amenities">{Object.entries(selected.amenities).filter(([,v])=>v).map(([k])=><span key={k}>{({piscina:"Piscina",churrasqueira:"Churrasqueira",area_gourmet:"Área gourmet",servico_praia:"Serviço de praia"} as Record<string,string>)[k]||k}</span>)}</div>}
        {selected.preferences&&<div className="tenant-notes"><small>OBSERVAÇÕES DA DEMANDA</small><p>{selected.preferences}</p></div>}
        {selected.notes&&<div className="tenant-notes"><small>OBSERVAÇÕES DO CONTATO</small><p>{selected.notes}</p></div>}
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
      </>:<div className="empty">Toque num lead para ver o resumo.</div>}
    </section>
  </div>;
}
