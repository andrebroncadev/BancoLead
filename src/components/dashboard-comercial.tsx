import dados from "@/lib/dashboard-dados.json";

/**
 * Dashboard da atividade comercial: funil de venda, fechei × não fechei,
 * onde perde cliente e o que está aguardando o corretor. Dados do scan
 * WhatsApp + TemporadaLivre (dataset versionado, sem telefones) somados
 * aos contadores vivos dos leads cadastrados no BancoLead.
 */
const ESTAGIO_LABEL: Record<string, string> = {
  novo: "Novo",
  qualificando: "Qualificando",
  qualificado: "Qualificado",
  aguardando_grupo: "Aguardando grupo",
  sem_resposta: "Sem resposta",
};

function pct(parte: number, total: number) {
  return total ? Math.round((parte / total) * 100) : 0;
}

function Barra({ label, valor, max, tom = "" }: { label: string; valor: number; max: number; tom?: string }) {
  return (
    <div className="dash-bar-item">
      <b className="dash-bar-value">{valor}</b>
      <span className="dash-bar-track-vertical"><i className={tom} style={{ height: `${max ? Math.max(3, (valor / max) * 100) : 0}%` }} /></span>
      <span className="dash-bar-label">{label}</span>
    </div>
  );
}

export function DashboardComercial({ live }: { live: { total: number; ativos: number; finalizados: number; desfechos: Record<string, number> } }) {
  const encerrados = dados.fechou + dados.naoFechou;
  const funil = [
    { etapa: "Consultas no TemporadaLivre", valor: dados.temporadalivreConsultas, nota: "323 conversas na conta" },
    { etapa: "Conversas de lead no WhatsApp", valor: dados.whatsappConversasLead, nota: `${pct(dados.whatsappConversasLead, dados.temporadalivreConsultas)}% das consultas viraram conversa conhecida` },
    { etapa: "Ativos agora (menos de 14 dias)", valor: dados.ativos, nota: "16 em qualificação/proposta, 5 novos ou sem resposta" },
    { etapa: "Fechou", valor: dados.fechou, nota: `${dados.fechadoDetalhe.nome}, ${dados.fechadoDetalhe.valor}` },
  ];
  const maxMotivo = Math.max(...dados.motivosPerda.map(([, v]) => v as number));
  const maxEstagio = Math.max(...dados.estagios.map(([, v]) => v as number));
  const maxMes = Math.max(...dados.porMes.map(([, v]) => v as number));
  const ultimoTotal = dados.ultimoAFalar.andre + dados.ultimoAFalar.cliente;
  const desfechoLabels: Record<string,string> = { negocio_fechado: "Negócio fechado", desistiu_viagem: "Desistiu da viagem", fechou_outro_imovel: "Fechou outro imóvel", fechou_com_outro: "Fechou com outro corretor/imobiliária", sem_resposta: "Não respondeu mais", orcamento_incompativel: "Orçamento incompatível", sem_imovel_compativel: "Não encontrou imóvel adequado", datas_indisponiveis: "Datas indisponíveis", outro: "Outro motivo", nao_informado: "Sem desfecho registrado" };

  return (
    <div className="dash">
      <p className="dash-selo">Atualizado em {dados.atualizadoEm} — {dados.fonte} · {dados.whatsappLidas} conversas de lead lidas, {dados.mensagensArquivadas.toLocaleString("pt-BR")} mensagens arquivadas</p>

      <div className="dash-cards">
        <article><strong>{dados.ativos}</strong><span>leads ativos</span></article>
        <article><strong className="dash-green">{dados.fechou}</strong><span>fechou · R$ 18.000</span></article>
        <article><strong className="dash-red">{dados.naoFechou}</strong><span>encerraram sem fechar</span></article>
        <article><strong>{live.total}</strong><span>cadastrados no BancoLead ({live.ativos} ativos, {live.finalizados} finalizados)</span></article>
      </div>

      <section className="dash-panel">
        <h2>Desfecho dos pedidos finalizados no BancoLead</h2>
        <p className="dash-sub">Resultados registrados no atendimento, atualizados conforme os pedidos são encerrados.</p>
        {Object.entries(live.desfechos).length ? <ul className="dash-lista">{Object.entries(live.desfechos).sort((a,b)=>b[1]-a[1]).map(([key,value])=><li key={key}><b>{desfechoLabels[key] || key}</b> — {value} ({pct(value,live.finalizados)}%)</li>)}</ul> : <p className="dash-sub">Ainda não há pedidos finalizados com desfecho registrado.</p>}
      </section>

      <section className="dash-panel">
        <h2>Funil de venda</h2>
        <p className="dash-sub">Até onde o lead chega. O vazamento maior está entre a conversa e o fechamento: de {encerrados} pedidos encerrados, {dados.fechou} fechou ({pct(dados.fechou, encerrados)}%).</p>
        <div className="dash-funil">
          {funil.map((f, i) => (
            <div className="dash-funil-etapa" key={f.etapa}>
              <div className="dash-funil-bar" style={{ width: `${Math.max(14, (f.valor / funil[0].valor) * 100)}%` }}>
                <b>{f.valor}</b><span>{f.etapa}</span>
              </div>
              <small>{f.nota}{i > 0 ? ` · ${pct(f.valor, funil[i - 1].valor)}% da etapa anterior` : ""}</small>
            </div>
          ))}
        </div>
        <h3>Em que estágio os 113 leads lidos estão</h3>
        <div className="dash-bar-chart">{dados.estagios.map(([label, valor]) => (
          <Barra key={label as string} label={label as string} valor={valor as number} max={maxEstagio} tom={label === "Fechou" ? "dash-fill-green" : label === "Finalizado sem fechar" ? "dash-fill-red" : ""} />
        ))}</div>
      </section>

      <section className="dash-panel">
        <h2>Fechei × não fechei</h2>
        <div className="dash-versus">
          <div className="dash-versus-fechou"><strong>{dados.fechou}</strong><span>fechou</span><small>{dados.fechadoDetalhe.nome} — {dados.fechadoDetalhe.valor} ({dados.fechadoDetalhe.detalhe})</small></div>
          <div className="dash-versus-nao"><strong>{dados.naoFechou}</strong><span>não fechou</span><small>pedidos encerrados sem reserva</small></div>
        </div>
        <h3>Onde você perde mais cliente</h3>
        <div className="dash-bar-chart">{dados.motivosPerda.map(([label, valor]) => (
          <Barra key={label as string} label={label as string} valor={valor as number} max={maxMotivo} tom={label === "Sem resposta" ? "dash-fill-red" : ""} />
        ))}</div>
        <p className="dash-sub">Sem resposta é metade das perdas: {dados.motivosPerda[0][1]} de {dados.naoFechou} ({pct(dados.motivosPerda[0][1] as number, dados.naoFechou)}%). Preço derrubou {dados.motivosPerda[2][1]}.</p>
      </section>

      <section className="dash-panel">
        <h2>O que você fez / deixou de fazer</h2>
        <div className="dash-ultimo">
          <div><strong>{dados.ultimoAFalar.andre}</strong><span>vezes você foi o último a falar ({pct(dados.ultimoAFalar.andre, ultimoTotal)}%)</span></div>
          <div><strong>{dados.ultimoAFalar.cliente}</strong><span>vezes o cliente foi o último ({pct(dados.ultimoAFalar.cliente, ultimoTotal)}%)</span></div>
        </div>
        <p className="dash-sub">Na maioria das conversas você respondeu e ficou esperando o cliente. O que falta não é responder — é o cliente voltar.</p>
        <h3>Aguardando você agora</h3>
        <ul className="dash-lista">
          {dados.aguardandoVoce.map((a) => <li key={a.nome}><b>{a.nome}</b> — {a.situacao}</li>)}
        </ul>
        <h3>Propostas aguardando o grupo</h3>
        <ul className="dash-lista">
          {dados.propostasAguardandoGrupo.map((p) => <li key={p}>{p}</li>)}
        </ul>
        <h3>No limite dos 14 dias</h3>
        <p className="dash-sub">{dados.limite14Dias.join(", ")} — última interação em 04/12. Pela regra, viram pedido finalizado se ninguém falar.</p>
      </section>

      <section className="dash-panel">
        <h2>Atividade e origem</h2>
        <h3>Última interação por mês</h3>
        <div className="dash-bar-chart">{dados.porMes.map(([label, valor]) => (
          <Barra key={label as string} label={label as string} valor={valor as number} max={maxMes} />
        ))}</div>
        <h3>De onde veio o lead</h3>
        <div className="dash-bar-chart">
          <Barra label="TemporadaLivre + WhatsApp" valor={dados.origem.ambos} max={dados.origem.ambos} />
          <Barra label="Só WhatsApp" valor={dados.origem.soWhatsapp} max={dados.origem.ambos} />
        </div>
        <p className="dash-sub">Quase todo lead nasce no TemporadaLivre e continua no WhatsApp: {dados.origem.ambos} de {dados.whatsappLidas} ({pct(dados.origem.ambos, dados.whatsappLidas)}%).</p>
      </section>

      <section className="dash-panel">
        <h2>Leads ativos agora ({dados.ativosLista.length})</h2>
        <ul className="dash-ativos">
          {dados.ativosLista.map((a) => (
            <li key={a.nome}>
              <div className="dash-ativo-top"><b>{a.nome}</b><span className="dash-tag">{ESTAGIO_LABEL[a.estagio] || a.estagio}</span><small>{a.ultima.slice(8, 10)}/{a.ultima.slice(5, 7)}</small></div>
              <p>{a.situacao}</p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
