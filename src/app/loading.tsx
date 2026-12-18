/** Esqueleto espelhado da tela real de Leads: mesma topbar, mesmo
 * cabeçalho, mesmo painel e a fileira toda de cartões usando as
 * classes reais (.tenant-list/.tenant-item) — no celular é lista,
 * no desktop a grade larga, sem pulo quando o conteúdo entra.
 * Shimmer sutil no CSS; prefers-reduced-motion desliga. */
export default function Loading() {
  return (
    <main className="layout"><section className="main">
      <div className="content" aria-busy="true" aria-label="Carregando">
        <div className="topbar">
          <span className="logo"><span className="logo-mark" aria-hidden="true">≈</span><span><b>BancoLead</b><small>LOCAÇÃO DE TEMPORADA</small></span></span>
        </div>
        <div className="heading"><div><small className="kicker">CONSULTA</small><h1>Leads</h1></div></div>
        <div className="tenant-workspace">
          <section className="tenant-list-panel">
            <div className="section-title">
              <div><h2>Leads</h2></div>
              <span className="bot-global-control" aria-hidden="true">
                <span className="bot-global-label">Bot (todas)</span>
                <span className="skeleton skel-switch-large" />
              </span>
            </div>
            <div className="toolbar tenant-search" aria-hidden="true">
              <div className="skeleton skel-search" />
            </div>
            <div className="tenant-list" aria-hidden="true">
              {Array.from({ length: 12 }).map((_, i) => (
                <div className="swipe-wrap" key={i}>
                  <article className="tenant-item skel-tenant-item">
                    <span className="tenant-select">
                      <span className="tenant-avatar skeleton skel-avatar" />
                      <span className="tenant-summary skel-summary">
                        <span className="skeleton skel-line skel-w-name" />
                        <span className="skeleton skel-line skel-w-sub" />
                      </span>
                    </span>
                    <span className="tenant-bot-control">
                      <span className="skeleton skel-switch" />
                      <span className="skeleton skel-line skel-w-bot-label" />
                    </span>
                    <span className="tenant-menu-wrap"><span className="skeleton skel-menu-btn" /></span>
                  </article>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
      <div className="skeleton skeleton-island" aria-hidden="true" />
    </section></main>
  );
}
