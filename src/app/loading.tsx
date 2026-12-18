/** Esqueleto no formato da tela real (logo, título, busca, cartões com
 * avatar/linhas/chavinha e ilha de navegação) enquanto a página carrega:
 * sem pulo de layout quando o conteúdo entra. Shimmer sutil no CSS;
 * prefers-reduced-motion desliga o shimmer. */
export default function Loading() {
  return (
    <main className="layout"><section className="main"><div className="content" aria-busy="true" aria-label="Carregando">
      <div className="skeleton-topbar"><div className="skeleton skeleton-logo" /><div className="skeleton skeleton-brand" /></div>
      <div className="skeleton skeleton-kicker" />
      <div className="skeleton skeleton-title" />
      <div className="skeleton skeleton-search" />
      <div className="skeleton-list">
        {Array.from({ length: 6 }).map((_, i) => (
          <div className="skeleton-card" key={i} aria-hidden="true">
            <div className="skeleton skeleton-avatar" />
            <div className="skeleton-lines"><div className="skeleton skeleton-line" /><div className="skeleton skeleton-line short" /></div>
            <div className="skeleton skeleton-switch" />
            <div className="skeleton skeleton-dots" />
          </div>
        ))}
      </div>
      <div className="skeleton skeleton-island" aria-hidden="true" />
    </div></section></main>
  );
}
