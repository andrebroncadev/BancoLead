"use client";
import { useState } from "react";

/* Dashboard = estado atual dos atendimentos (Andre 28/12/2026):
 * o que precisa dele hoje, sem numero/grafico historico. */
type LeadItem = {
  id: string; name: string; finished: boolean; source: string | null;
  atribuido: boolean; missingInfo: string[];
  promessas: { texto: string; em: string | null }[];
  lastActivityAt: string | null; lastMessageSentAt: string | null;
  createdAt: string | null; ownerLabel: string | null;
};
type Manual = { id: string; texto: string; leadId: string | null; leadName: string | null; em: string };

const DAY = 86400000;
const time = (v: string | null) => {
  if (!v) return 0;
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? t : 0;
};
function haQuanto(v: string | null, now: number) {
  const t = time(v);
  if (!t) return "";
  const diff = Math.max(0, now - t);
  const min = Math.floor(diff / 60000);
  if (min < 60) return min <= 1 ? "agora" : `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h}h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "há 1 dia" : `há ${d} dias`;
}

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return <section className="dash-panel">
    <h2>{title}{count ? ` · ${count}` : ""}</h2>
    {count ? <div className="dash-list">{children}</div> : <p className="dash-sub">Nada aqui.</p>}
  </section>;
}
function Row({ href, name, detail, when }: { href: string; name: string; detail?: string; when?: string }) {
  return <a className="dash-row" href={href}>
    <span className="dash-row-main"><strong>{name}</strong>{detail ? <small>{detail}</small> : null}</span>
    {when ? <span className="dash-row-when">{when}</span> : null}
  </a>;
}

function Bars({ title, rows }: { title: string; rows: [string, number][] }) {
  const max = Math.max(1, ...rows.map(([, n]) => n));
  return <section className="dash-panel"><h2>{title}</h2>
    {rows.map(([label, n]) => <div className="dash-bar-row" key={label}>
      <span>{label}</span>
      <span className="dash-bar-track"><i style={{ width: `${Math.round((n / max) * 100)}%` }} /></span>
      <b>{n}</b>
    </div>)}
  </section>;
}

export function DashboardComercial({ leads, manuais }: { leads: LeadItem[]; manuais: Manual[] }) {
  const [charts, setCharts] = useState(false);
  const now = Date.now();
  const ativos = leads.filter((l) => !l.finished);
  const promessas = [
    ...ativos.flatMap((l) => l.promessas.map((p) => ({ key: l.id + p.texto, name: l.name, texto: p.texto, em: p.em, href: `/?lead=${l.id}` }))),
    ...manuais.map((m) => ({ key: m.id, name: m.leadName || "Pendência", texto: m.texto, em: m.em, href: m.leadId ? `/?lead=${m.leadId}` : "/?view=dashboard" })),
  ].sort((a, b) => time(a.em) - time(b.em));
  const esperando = ativos
    .filter((l) => time(l.lastActivityAt) > time(l.lastMessageSentAt))
    .sort((a, b) => time(a.lastActivityAt) - time(b.lastActivityAt));
  const esperandoIds = new Set(esperando.map((l) => l.id));
  const parados = ativos
    .filter((l) => !esperandoIds.has(l.id) && time(l.lastActivityAt) > 0 && now - time(l.lastActivityAt) >= 3 * DAY)
    .sort((a, b) => time(a.lastActivityAt) - time(b.lastActivityAt));
  const atribuicao = ativos
    .filter((l) => l.source === "temporadalivre_email" && !l.atribuido)
    .sort((a, b) => time(b.createdAt) - time(a.createdAt));
  const qualificar = ativos
    .filter((l) => l.missingInfo.length > 0)
    .sort((a, b) => time(b.createdAt) - time(a.createdAt));

  const etapa: [string, number][] = [
    ["Qualificados", ativos.filter((l) => !l.missingInfo.length).length],
    ["A qualificar", qualificar.length],
    ["Finalizados", leads.filter((l) => l.finished).length],
  ];
  const donos = [...new Set(ativos.map((l) => l.ownerLabel || "sem dono"))]
    .map((d): [string, number] => [d === "sem dono" ? d : `Cliente ${d}`, ativos.filter((l) => (l.ownerLabel || "sem dono") === d).length]);
  const faixa = (min: number, max: number) => parados.filter((l) => {
    const d = (now - time(l.lastActivityAt)) / DAY; return d >= min && d < max;
  }).length;
  const paradosFaixa: [string, number][] = [["3 a 6 dias", faixa(3, 7)], ["7 a 13 dias", faixa(7, 14)], ["14+ dias", faixa(14, 1e9)]];

  return <div className="dash">
    <div className="dash-charts-toggle">
      <button type="button" className="btn secondary" aria-expanded={charts} onClick={() => setCharts((v) => !v)}>
        Gráficos {charts ? "∧" : "∨"}
      </button>
    </div>
    {charts && <>
      <Bars title="Leads por etapa" rows={etapa} />
      {donos.length > 1 && <Bars title="Leads ativos por dono" rows={donos} />}
      <Bars title="Parados por faixa" rows={paradosFaixa} />
      <Bars title="Promessas e pendências" rows={[["Do bot", promessas.length - manuais.length], ["Manuais", manuais.length]]} />
    </>}
    <Section title="Esperando resposta" count={esperando.length}>
      {esperando.slice(0, 8).map((l) => <Row key={l.id} href={`/?lead=${l.id}`} name={l.name} detail={l.ownerLabel ? `Cliente ${l.ownerLabel}` : undefined} when={haQuanto(l.lastActivityAt, now)} />)}
    </Section>
    {atribuicao.length > 0 && <Section title="Esperando atribuição" count={atribuicao.length}>
      {atribuicao.slice(0, 8).map((l) => <Row key={l.id} href="/?view=atribuir" name={l.name} when={haQuanto(l.createdAt, now)} />)}
    </Section>}
    <Section title="A qualificar" count={qualificar.length}>
      {qualificar.slice(0, 8).map((l) => <Row key={l.id} href={`/?lead=${l.id}`} name={l.name} detail={`Falta: ${l.missingInfo.join(", ")}`} when={haQuanto(l.createdAt, now)} />)}
    </Section>
    <Section title="Parados" count={parados.length}>
      {parados.slice(0, 8).map((l) => <Row key={l.id} href={`/?lead=${l.id}`} name={l.name} detail={l.ownerLabel ? `Cliente ${l.ownerLabel}` : undefined} when={haQuanto(l.lastActivityAt, now)} />)}
    </Section>
  </div>;
}
