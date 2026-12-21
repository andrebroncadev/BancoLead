export function celebrate() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || !document.body) return;
  const layer = document.createElement('div');
  layer.className = 'success-confetti';
  layer.setAttribute('aria-hidden','true');
  const colors = ['#b49350','#2e8d75','#498bd1','#df7890'];
  for (let i=0;i<22;i++) {
    const piece = document.createElement('i');
    piece.style.setProperty('--x', (Math.random()*2-1)*150+'px');
    piece.style.setProperty('--y', -(45+Math.random()*125)+'px');
    piece.style.setProperty('--r', (Math.random()*540-270)+'deg');
    piece.style.setProperty('--color',colors[i%colors.length]);
    piece.style.animationDelay = Math.random()*90+'ms';
    layer.append(piece);
  }
  document.body.append(layer);
  setTimeout(()=>layer.remove(),1100);
}
