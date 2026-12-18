/** Esqueleto leve (CSS puro) enquanto a página de leads carrega. */
export default function Loading() {
  return (
    <main className="layout"><section className="main"><div className="content" aria-busy="true" aria-label="Carregando">
      <div className="skeleton skeleton-title" />
      <div className="skeleton-list">
        {Array.from({ length: 6 }).map((_, i) => <div className="skeleton skeleton-row" key={i} />)}
      </div>
    </div></section></main>
  );
}
