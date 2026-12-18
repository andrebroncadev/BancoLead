/**
 * Lógica pura do "elástico abençoado" (rubber-band tipo iOS).
 *
 * Sem DOM aqui de propósito: resistência progressiva, mola de retorno e
 * decisão de direção do gesto são funções/classes testáveis simulando
 * gestos (ver teste em /tmp durante o desenvolvimento). Quem liga isso
 * nos toques reais é src/components/elastic.tsx.
 *
 * Modelo: o navegador continua rolando nativamente (toque passivo, sem
 * preventDefault). A gente só observa o dedo: se a rolagem "sem trava"
 * passaria do começo/fim, o excedente vira deslocamento visual com
 * resistência progressiva (fórmula do iOS). Ao soltar, uma mola traz de
 * volta a zero — interrompível: pegar no meio da mola continua de onde
 * o conteúdo está, sem salto.
 */

/** Constante de resistência do iOS (UIScrollView rubber-band). */
export const RUBBER_C = 0.55;

/**
 * Resistência progressiva: quanto mais puxa além da borda, menos o
 * conteúdo acompanha o dedo. `raw` é o excedente em px (com sinal:
 * positivo = puxando para baixo no topo, negativo = empurrando para
 * cima no fim). `dimension` é a altura visível da área rolável.
 * Resultado sempre menor que `dimension` e crescente, mas cada vez
 * mais "duro" — é isso que faz sentir elástico, não arrasto 1:1.
 */
export function resistOvershoot(raw: number, dimension: number): number {
  if (!raw || dimension <= 0) return 0;
  const sign = Math.sign(raw);
  const x = Math.abs(raw);
  return sign * (1 - 1 / ((x * RUBBER_C) / dimension + 1)) * dimension;
}

/**
 * Excedente bruto (sem resistência) dado o estado no início do gesto.
 * `dy` = quanto o dedo andou desde o toque (positivo = para baixo).
 * A rolagem sem trava seria `startScroll - dy`; fora de [0, maxScroll]
 * o que sobra é excedente. Dentro da faixa, 0 (rolagem normal, sem
 * deslocamento — é o que preserva rolar a página sobre os cartões).
 */
export function rawOvershoot(startScroll: number, maxScroll: number, dy: number): number {
  const unconstrained = startScroll - dy;
  if (unconstrained < 0) return -unconstrained;
  if (unconstrained > maxScroll) return -(unconstrained - maxScroll);
  return 0;
}

/**
 * Versão contínua do excedente, usada só quando o gesto começa com o
 * conteúdo já deslocado (pegou no meio da mola de retorno): dentro da
 * faixa ela fica negativa na proporção da distância até a borda, para
 * o deslocamento ir "desfazendo" conforme o dedo volta, sem salto.
 */
export function rawOvershootContinuous(startScroll: number, maxScroll: number, dy: number): number {
  const unconstrained = startScroll - dy;
  if (unconstrained < 0) return -unconstrained;
  if (unconstrained > maxScroll) return -(unconstrained - maxScroll);
  return -Math.min(unconstrained, maxScroll - unconstrained);
}

export type GestureDirection = "pending" | "vertical" | "horizontal";

/**
 * Direção do gesto: só trava como horizontal (slide options do lead)
 * com dominância clara; vertical/diagonal é rolagem. Mesmos limiares
 * do swipe dos cartões (14px e |dx| > 1,6×|dy|) para os dois gestos
 * nunca brigarem pelo mesmo toque.
 */
export function decideDirection(dx: number, dy: number): GestureDirection {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ay >= 10 && ay >= ax) return "vertical";
  if (ax >= 14 && ax > ay * 1.6) return "horizontal";
  if (ay >= 14 && ay > ax) return "vertical";
  return "pending";
}

/**
 * Acompanha um gesto de toque numa área rolável e devolve o
 * deslocamento elástico atual. `baseOffset` é o deslocamento que já
 * existia ao pegar (mola interrompida); sem ele, gesto normal.
 */
export class ElasticGesture {
  private startY: number;
  private startX: number;
  private startScroll: number;
  private maxScroll: number;
  private dimension: number;
  private baseOffset: number;
  direction: GestureDirection = "pending";
  offset: number;
  maxAbsOffset: number;
  private samples: { t: number; offset: number }[] = [];

  constructor(opts: {
    x: number; y: number; t: number;
    startScroll: number; maxScroll: number; dimension: number;
    baseOffset?: number;
  }) {
    this.startX = opts.x;
    this.startY = opts.y;
    this.startScroll = opts.startScroll;
    this.maxScroll = Math.max(0, opts.maxScroll);
    this.dimension = Math.max(1, opts.dimension);
    this.baseOffset = opts.baseOffset ?? 0;
    this.offset = this.baseOffset;
    this.maxAbsOffset = Math.abs(this.baseOffset);
    this.samples.push({ t: opts.t, offset: this.offset });
  }

  /** Alimenta um movimento do dedo; devolve o deslocamento atual. */
  move(x: number, y: number, t: number): number {
    const dx = x - this.startX;
    const dy = y - this.startY;
    if (this.direction === "pending") {
      this.direction = decideDirection(dx, dy);
      // Gesto horizontal é do slide options: elástico desiste na hora.
      if (this.direction === "horizontal") {
        this.offset = this.baseOffset;
        return this.offset;
      }
    }
    if (this.direction === "horizontal") return this.offset;
    const raw = this.baseOffset !== 0
      ? rawOvershootContinuous(this.startScroll, this.maxScroll, dy)
      : rawOvershoot(this.startScroll, this.maxScroll, dy);
    let next = this.baseOffset + resistOvershoot(raw, this.dimension);
    // Pegou no meio da mola: o deslocamento só diminui até zero,
    // nunca atravessa para o outro lado dentro do mesmo gesto.
    if (this.baseOffset > 0) next = Math.max(0, next);
    if (this.baseOffset < 0) next = Math.min(0, next);
    this.offset = next;
    this.maxAbsOffset = Math.max(this.maxAbsOffset, Math.abs(next));
    this.samples.push({ t, offset: next });
    if (this.samples.length > 6) this.samples.shift();
    return this.offset;
  }

  /** Velocidade do deslocamento ao soltar (px/s), para a mola herdar. */
  releaseVelocity(t: number): number {
    const recent = this.samples.filter((s) => t - s.t <= 90);
    if (recent.length < 2) return 0;
    const first = recent[0];
    const last = recent[recent.length - 1];
    const dt = (last.t - first.t) / 1000;
    if (dt <= 0) return 0;
    const v = (last.offset - first.offset) / dt;
    return Math.max(-1400, Math.min(1400, v));
  }
}

/**
 * Mola de retorno do elástico: rigidez alta o bastante para assentar
 * rápido (~350ms) e amortecimento levemente abaixo do crítico, para
 * um assentamento macio sem quicar (bounce utilitário não; o "abençoado"
 * é a resistência + o retorno suave). Integração semi-implícita com
 * subpassos: estável mesmo com frame perdido no aparelho leve.
 */
export class ElasticSpring {
  x: number;
  v: number;
  target: number;
  private stiffness = 190;
  private damping = 25; // ζ ≈ 0,91

  constructor(x: number, v = 0, target = 0) {
    this.x = x;
    this.v = v;
    this.target = target;
  }

  /** Avança dt segundos; devolve true quando assentou no alvo. */
  step(dt: number): boolean {
    if (dt <= 0) return this.done();
    let remaining = Math.min(dt, 0.064);
    while (remaining > 0) {
      const h = Math.min(remaining, 1 / 240);
      const accel = -this.stiffness * (this.x - this.target) - this.damping * this.v;
      this.v += accel * h;
      this.x += this.v * h;
      remaining -= h;
    }
    if (this.done()) {
      this.x = this.target;
      this.v = 0;
      return true;
    }
    return false;
  }

  done(): boolean {
    return Math.abs(this.x - this.target) < 0.4 && Math.abs(this.v) < 12;
  }
}

/** Limiar (deslocamento já com resistência) do puxe-para-atualizar. */
export const PULL_REFRESH_THRESHOLD = 64;
/** Onde o conteúdo segura enquanto atualiza. */
export const PULL_REFRESH_HOLD = 54;

export function pullProgress(offset: number): number {
  if (offset <= 0) return 0;
  return Math.min(1, offset / PULL_REFRESH_THRESHOLD);
}

export function shouldRefresh(offset: number): boolean {
  return offset >= PULL_REFRESH_THRESHOLD;
}
