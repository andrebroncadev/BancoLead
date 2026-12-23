"use client";

import { useMemo, useState } from "react";

type RecordItem = { id: string; createdAt: string | null; finalizedAt: string | null; finished: boolean; reason: string | null };
type Period = "7d" | "30d" | "all";
const LABELS: Record<string,string> = {
  negocio_fechado:"Fechou negócio", desistiu_viagem:"Desistiu da viagem",
  fechou_outro_imovel:"Alugou outro imóvel", fechou_com_outro:"Fechou com outro corretor",
  sem_resposta:"Sem resposta", orcamento_incompativel:"Fora do orçamento",
  sem_imovel_compativel:"Não encontrou imóvel", datas_indisponiveis:"Datas indisponíveis",
  outro:"Outro", nao_informado:"Sem motivo registrado",
};
function within(value:string|null,period:Period,now:number) {
  if(period==="all")return true;
  if(!value)return false;
  const at=new Date(value).getTime();
  return Number.isFinite(at)&&at>=now-(period==="7d"?7:30)*86400000&&at<=now+86400000;
}
function pct(value:number,total:number){return total?Math.round(value/total*100):0;}
function Bar({label,value,max,tone=""}:{label:string;value:number;max:number;tone?:string}) {
  return <div className="dash-stat-row"><span>{label}</span><div><i className={tone} style={{width:`${max?value/max*100:0}%`}}/></div><b>{value}</b></div>;
}
export function DashboardComercial({records}:{records:RecordItem[]}) {
  const [period,setPeriod]=useState<Period>("all");
  const now=Date.now();
  const stats=useMemo(()=>{
    const received=records.filter(r=>within(r.createdAt,period,now));
    const closed=records.filter(r=>r.finished&&r.reason==="negocio_fechado"&&within(r.finalizedAt,period,now));
    const lost=records.filter(r=>r.finished&&r.reason!=="negocio_fechado"&&within(r.finalizedAt,period,now));
    const reasons=Object.entries(lost.reduce((acc,r)=>{const key=r.reason||"nao_informado";acc[key]=(acc[key]||0)+1;return acc;},{} as Record<string,number>)).sort((a,b)=>b[1]-a[1]);
    return {received:received.length,closed:closed.length,lost:lost.length,reasons};
  },[records,period,now]);
  const maxReason=Math.max(1,...stats.reasons.map(([,v])=>v));
  return <div className="dash">
    <div className="dash-period" role="group" aria-label="Período das estatísticas">
      {([{value:"7d",label:"Últimos 7 dias"},{value:"30d",label:"Último mês"},{value:"all",label:"Todo o período"}] as const).map(o=><button key={o.value} type="button" className={period===o.value?"active":""} aria-pressed={period===o.value} onClick={()=>setPeriod(o.value)}>{o.label}</button>)}
    </div>
    <div className="dash-cards">
      <article><strong>{stats.received}</strong><span>Leads recebidos</span></article>
      <article><strong className="dash-green">{stats.closed}</strong><span>Fecharam negócio</span></article>
      <article><strong className="dash-red">{stats.lost}</strong><span>Encerrados sem fechar</span></article>
      <article><strong>{pct(stats.closed,stats.closed+stats.lost)}%</strong><span>Conversão dos finalizados</span></article>
    </div>
    <section className="dash-panel">
      <h2>Fechamento</h2>
      <div className="dash-versus">
        <div className="dash-versus-fechou"><strong>{stats.closed}</strong><span>Fecharam</span></div>
        <div className="dash-versus-nao"><strong>{stats.lost}</strong><span>Não fecharam</span></div>
      </div>
      <p className="dash-sub">{stats.closed+stats.lost} pedidos finalizados no período · {pct(stats.closed,stats.closed+stats.lost)}% de conversão.</p>
    </section>
    <section className="dash-panel">
      <h2>Por que não fecharam</h2>
      {stats.reasons.length?stats.reasons.map(([key,value])=><Bar key={key} label={LABELS[key]||key} value={value} max={maxReason} tone="dash-fill-red"/>):<p className="dash-sub">Nenhum pedido encerrado sem fechar neste período.</p>}
    </section>
    <p className="dash-footnote">Os leads recebidos são contados pela data de cadastro. Fechamentos e perdas, pela data em que o pedido foi finalizado. Os registros continuam no histórico; o filtro só muda o recorte.</p>
  </div>;
}
