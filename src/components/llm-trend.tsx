/* Tendência da LLM (Andre 28/12/2026): semana atual x anterior, só
 * com o que o banco já guarda — retorno do lead depois do bot,
 * promessas cumpridas e finalizados sem resposta. Sem precisão
 * inventada: os números base aparecem do lado. */
export type LlmMetric = { label: string; atual: number; anterior: number; invert?: boolean; detail?: string };

export function LlmTrend({ metrics }: { metrics: LlmMetric[] }) {
  let pontos = 0;
  for (const m of metrics) {
    if (m.atual === m.anterior) continue;
    const subiu = m.atual > m.anterior;
    pontos += (m.invert ? !subiu : subiu) ? 1 : -1;
  }
  const semBase = metrics.every((m) => !m.atual && !m.anterior);
  const veredito = semBase ? "Sem base ainda" : pontos > 0 ? "Melhorou" : pontos < 0 ? "Piorou" : "Estável";
  const seta = semBase || pontos === 0 ? "→" : pontos > 0 ? "↗" : "↘";
  return <section className="llm-trend" aria-label="Tendência da LLM na semana">
    <div className="llm-trend-head">
      <h2>Semana</h2>
      <strong className={`llm-verdict${pontos > 0 ? " up" : pontos < 0 ? " down" : ""}`}>{seta} {veredito}</strong>
    </div>
    {metrics.map((m) => {
      const subiu = m.atual > m.anterior, caiu = m.atual < m.anterior;
      const bom = m.invert ? caiu : subiu, ruim = m.invert ? subiu : caiu;
      return <div className="llm-row" key={m.label}>
        <span className="llm-row-main"><strong>{m.label}</strong>{m.detail ? <small>{m.detail}</small> : null}</span>
        <span className="llm-row-nums">
          <b>{m.atual}</b><small>antes {m.anterior}</small>
          <span className={`llm-arrow${bom ? " up" : ruim ? " down" : ""}`} aria-hidden="true">{subiu ? "↑" : caiu ? "↓" : "→"}</span>
        </span>
      </div>;
    })}
  </section>;
}
