/**
 * Match automático lead × catálogo do BancoImob (determinístico, sem IA).
 *
 * Roda na hora, a cada abertura/atualização da tela, sobre os dados
 * atuais: perfil do lead, imóveis ativos, preços e calendário
 * (mare_reservas). Nada fica gravado esperando alguém pedir para
 * atualizar — mudou o perfil, o preço ou um bloqueio, o próximo
 * carregamento já reflete. Reserva antiga que já passou não bloqueia
 * período futuro: conforme o tempo anda, o calendário só fica mais
 * certo.
 *
 * Honestidade: disponibilidade só é "disponível" quando há período no
 * perfil, o calendário foi lido e não há bloqueio/reserva sobreposta.
 * Sem período ou sem leitura do calendário, é "a confirmar". Preço só
 * compara na mesma unidade e cobrindo o período, e só conta como
 * "dentro do orçamento" se foi atualizado há até 30 dias.
 */

export type MatchProfile = {
  id: string;
  localizacoes?: string[] | null;
  hospedes?: number | null;
  data_checkin?: string | null;
  data_checkout?: string | null;
  orcamento_min?: number | null;
  orcamento_max?: number | null;
  dormitorios_min?: number | null;
  suites_min?: number | null;
  distancia_praia_max_m?: number | null;
  comodidades?: Record<string, unknown> | null;
  regras?: unknown;
};

export type MatchProperty = {
  id: string; codigo: string | null; titulo: string; bairro: string | null;
  cidade: string; capacidade: number; dormitorios: number; suites: number;
  piscina: boolean; churrasqueira: boolean; area_gourmet: boolean; servico_praia: boolean;
  distancia_praia: number | null; url_origem: string | null;
  detalhes?: Record<string, unknown> | null;
  precos_datas_atualizado_em?: string | null;
};

export type MatchPrice = {
  imovel_id: string; tipo: string; nome_periodo?: string | null;
  data_inicio: string | null; data_fim: string | null; valor: number;
  noites_minimas?: number | null;
};

export type MatchReservation = {
  imovel_id: string; data_inicio: string | null; data_fim: string | null; status: string;
};

export type Availability = "disponivel" | "a_confirmar" | "indisponivel";
export type BudgetStatus = "dentro" | "acima" | "a_confirmar";

export type MatchResult = {
  property: MatchProperty;
  percent: number;
  matched: string[];
  unmatched: string[];
  budgetStatus: BudgetStatus;
  price: MatchPrice | null;
  reasoning: string;
  availability: Availability;
};

const BLOCKING = new Set(["bloqueado", "reservado", "confirmado"]);
const PRICE_FRESH_DAYS = 30;

const normalize = (value: string) =>
  value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const fmtDate = (value: string | null | undefined) => {
  const m = value ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
};
const asNumber = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : null;
const brl = (value: number) =>
  value.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const priceLabel = (price: MatchPrice) => {
  const periodo = price.data_inicio && price.data_fim
    ? ` (${fmtDate(price.data_inicio)?.slice(0, 5)} a ${fmtDate(price.data_fim)?.slice(0, 5)})` : "";
  if (price.tipo === "diaria") return `${brl(price.valor)} / diária`;
  if (price.tipo === "pacote") return `${brl(price.valor)} pacote${periodo}`;
  if (price.tipo === "total") return `${brl(price.valor)} total${periodo}`;
  return `${brl(price.valor)} (${price.tipo})`;
};

export function matchProfile(
  profile: MatchProfile,
  properties: MatchProperty[],
  prices: MatchPrice[],
  reservations: MatchReservation[] | null,
  options: { decidedPropertyIds?: ReadonlySet<string>; now?: number } = {},
): MatchResult[] {
  const now = options.now ?? Date.now();
  const decided = options.decidedPropertyIds ?? new Set<string>();
  const regras = (profile.regras && typeof profile.regras === "object" && !Array.isArray(profile.regras)
    ? profile.regras : {}) as Record<string, unknown>;

  const adultos = asNumber(regras.adultos);
  const criancas = asNumber(regras.criancas);
  const guests = profile.hospedes
    ?? (adultos != null ? adultos + (criancas || 0) : null);
  const orcamentoTipo = typeof regras.orcamento_tipo === "string" ? regras.orcamento_tipo : null;
  const budgetTipo = orcamentoTipo ?? (profile.orcamento_max != null ? "total" : null);
  const budgetValor = asNumber(regras.orcamento_valor) ?? profile.orcamento_max ?? null;
  const budgetTexto = budgetValor != null
    ? budgetTipo === "diaria" ? `${brl(budgetValor)} por diária`
      : budgetTipo === "pacote" ? `${brl(budgetValor)} no pacote`
      : `${brl(budgetValor)} no total`
    : null;
  const locations = (profile.localizacoes || []).map(normalize).filter(Boolean);
  const amenities = profile.comodidades && typeof profile.comodidades === "object"
    ? profile.comodidades : {};
  const wantsPet = amenities.pet === true || regras.pet === true;
  const wantsAccess = amenities.acessibilidade === true || regras.acessibilidade === true;
  const checkin = profile.data_checkin || null;
  const checkout = profile.data_checkout || null;
  const nights = checkin && checkout
    ? Math.round((Date.parse(checkout) - Date.parse(checkin)) / 86400000)
    : null;

  const pricesByProperty = new Map<string, MatchPrice[]>();
  prices.forEach((price) => {
    const list = pricesByProperty.get(price.imovel_id) || [];
    list.push(price);
    pricesByProperty.set(price.imovel_id, list);
  });
  const reservationsByProperty = new Map<string, MatchReservation[]>();
  (reservations || []).forEach((reservation) => {
    const list = reservationsByProperty.get(reservation.imovel_id) || [];
    list.push(reservation);
    reservationsByProperty.set(reservation.imovel_id, list);
  });

  const coversPeriod = (price: MatchPrice) => {
    if (!checkin && !checkout) return true;
    if (!price.data_inicio || !price.data_fim) return false;
    if (checkin && price.data_inicio > checkin) return false;
    if (checkout && price.data_fim < checkout) return false;
    return true;
  };
  const priceFresh = (property: MatchProperty) => {
    const stamp = property.precos_datas_atualizado_em;
    if (!stamp) return false;
    const ms = Date.parse(stamp);
    return Number.isFinite(ms) && now - ms <= PRICE_FRESH_DAYS * 86400000;
  };

  const results: MatchResult[] = [];
  for (const property of properties) {
    if (!property?.id || decided.has(property.id)) continue;
    // Não cabe o grupo: não recomenda (capacidade 0 = não cadastrada,
    // aí é "a confirmar", não exclusão).
    if (guests != null && property.capacidade > 0 && property.capacidade < guests) continue;

    let score = 0;
    let possible = 0;
    const matched: string[] = [];
    const unmatched: string[] = [];
    const add = (points: number, max: number) => { score += points; possible += max; };

    // Disponibilidade no período, pelo calendário do BancoImob.
    let availability: Availability = "a_confirmar";
    if (checkin && checkout) {
      if (reservations === null) {
        unmatched.push("Calendário não lido agora — disponibilidade a confirmar");
      } else {
        const conflict = (reservationsByProperty.get(property.id) || []).find((r) =>
          BLOCKING.has(normalize(r.status || "")) &&
          r.data_inicio && r.data_inicio < checkout &&
          (r.data_fim ? r.data_fim > checkin : r.data_inicio >= checkin));
        if (conflict) {
          availability = "indisponivel";
          const label = normalize(conflict.status) === "bloqueado" ? "Bloqueado" : "Reservado";
          unmatched.push(`${label} no calendário de ${fmtDate(conflict.data_inicio)} a ${fmtDate(conflict.data_fim) || "—"}`);
        } else {
          availability = "disponivel";
          add(20, 20);
          matched.push(`Livre no calendário de ${fmtDate(checkin)} a ${fmtDate(checkout)}${nights ? ` (${nights} noites)` : ""}`);
        }
      }
    } else {
      unmatched.push("Sem período no perfil — disponibilidade a confirmar");
    }

    if (locations.length) {
      const place = normalize([property.bairro, property.cidade].filter(Boolean).join(" "));
      const neighborhood = normalize(property.bairro || "");
      const hit = locations.some((loc) => place.includes(loc) || (neighborhood.length > 0 && loc.includes(neighborhood)));
      if (hit) { add(20, 20); matched.push(`Localização: ${property.bairro || property.cidade}`); }
      else { add(0, 20); unmatched.push(`Fora das localizações pedidas (${property.bairro || property.cidade})`); }
    }

    if (guests != null) {
      if (property.capacidade >= guests) {
        add(20, 20);
        matched.push(`Cabe ${property.capacidade} pessoas (pedido: ${guests})`);
      } else {
        add(4, 20);
        unmatched.push("Capacidade não cadastrada — confirmar acomodação");
      }
    }

    if (profile.dormitorios_min != null) {
      if (property.dormitorios >= profile.dormitorios_min) { add(10, 10); matched.push(`${property.dormitorios} dormitórios`); }
      else { add(0, 10); unmatched.push(`${property.dormitorios} dormitórios (pedido: a partir de ${profile.dormitorios_min})`); }
    }
    if (profile.suites_min != null) {
      if (property.suites >= profile.suites_min) { add(8, 8); matched.push(`${property.suites} suítes`); }
      else { add(0, 8); unmatched.push(`${property.suites} suítes (pedido: a partir de ${profile.suites_min})`); }
    }

    const amenityLabels: Record<string, string> = {
      piscina: "Piscina", churrasqueira: "Churrasqueira",
      area_gourmet: "Área gourmet", servico_praia: "Serviço de praia",
    };
    Object.entries(amenityLabels).forEach(([key, label]) => {
      if (amenities[key] !== true) return;
      if (Boolean(property[key as keyof MatchProperty])) { add(5, 5); matched.push(label); }
      else { add(0, 5); unmatched.push(`Sem ${label.toLowerCase()} cadastrada`); }
    });
    if (wantsPet) {
      const petFriendly = property.detalhes && typeof property.detalhes === "object"
        ? property.detalhes.pet_friendly : undefined;
      if (petFriendly === true) { add(5, 5); matched.push("Aceita pet"); }
      else if (petFriendly === false) { add(0, 5); unmatched.push("Não aceita pet"); }
      else { add(2, 5); unmatched.push("Pet a confirmar"); }
    }
    if (wantsAccess) {
      add(2, 5);
      unmatched.push("Acessibilidade a confirmar");
    }

    if (property.distancia_praia != null) {
      const label = property.distancia_praia === 0 ? "Pé na areia" : `${property.distancia_praia} m do mar`;
      if (profile.distancia_praia_max_m != null) {
        if (property.distancia_praia <= profile.distancia_praia_max_m) { add(10, 10); matched.push(label); }
        else { add(0, 10); unmatched.push(`${label} (pedido: até ${profile.distancia_praia_max_m} m)`); }
      } else if (property.distancia_praia <= 300) {
        add(6, 6); matched.push(label);
      }
    } else if (profile.distancia_praia_max_m != null) {
      add(2, 10); unmatched.push("Distância da praia não cadastrada");
    }

    // Orçamento: só preço comparável (unidade + período) e fresco.
    const ownPrices = pricesByProperty.get(property.id) || [];
    const comparable = budgetTipo
      ? ownPrices
          .filter((price) => (budgetTipo === "diaria" ? price.tipo === "diaria" : price.tipo === "pacote" || price.tipo === "total"))
          .filter(coversPeriod)
          .filter((price) => Number.isFinite(price.valor))
          .sort((a, b) => a.valor - b.valor)
      : [];
    const bestComparable = comparable[0] || null;
    let budgetStatus: BudgetStatus = "a_confirmar";
    if (budgetValor != null && budgetTexto) {
      if (bestComparable && priceFresh(property)) {
        const label = priceLabel(bestComparable) || brl(bestComparable.valor);
        if (bestComparable.valor <= budgetValor) {
          add(25, 25); budgetStatus = "dentro";
          matched.push(`Dentro do orçamento: ${label} (teto ${budgetTexto})`);
        } else {
          add(0, 25); budgetStatus = "acima";
          unmatched.push(`Acima do orçamento: ${label} (teto ${budgetTexto})`);
        }
      } else if (bestComparable) {
        add(8, 25);
        unmatched.push("Preço sem atualização recente — confirmar valor");
      } else {
        add(8, 25);
        unmatched.push(ownPrices.length
          ? "Preço cadastrado não é comparável ao orçamento/período — confirmar valor"
          : "Sem preço cadastrado — confirmar valor");
      }
    }
    if (nights && bestComparable?.noites_minimas && bestComparable.noites_minimas > nights) {
      unmatched.push(`Estadia mínima de ${bestComparable.noites_minimas} noites neste preço (pedido: ${nights})`);
    }

    const percent = possible > 0 ? Math.round((score / possible) * 100) : 50;
    const fallbackPrice = [...ownPrices].sort((a, b) => {
      const rank = (price: MatchPrice) => (price.tipo === "diaria" ? 0 : 1);
      return rank(a) - rank(b) || a.valor - b.valor;
    })[0] || null;
    const reasoning = [
      matched.length ? `Atende: ${matched.slice(0, 4).join("; ")}.` : "Poucos critérios do perfil batem com o cadastro deste imóvel.",
      unmatched.length ? `A confirmar: ${unmatched[0].charAt(0).toLowerCase()}${unmatched[0].slice(1)}.` : "",
    ].filter(Boolean).join(" ");

    results.push({
      property, percent, matched, unmatched, budgetStatus,
      price: bestComparable || fallbackPrice, reasoning, availability,
    });
  }

  const availabilityRank = (a: Availability) => (a === "disponivel" ? 0 : a === "a_confirmar" ? 1 : 2);
  const budgetRank = (s: BudgetStatus) => (s === "dentro" ? 0 : s === "acima" ? 2 : 1);
  return results.sort((a, b) =>
    availabilityRank(a.availability) - availabilityRank(b.availability) ||
    budgetRank(a.budgetStatus) - budgetRank(b.budgetStatus) ||
    b.percent - a.percent ||
    (a.property.distancia_praia ?? 99999) - (b.property.distancia_praia ?? 99999) ||
    (a.price?.valor ?? Number.MAX_SAFE_INTEGER) - (b.price?.valor ?? Number.MAX_SAFE_INTEGER));
}

/** Recorte para a tela: recomendados primeiro, indisponíveis no fim
 * (poucos, só para ele ver o que ficou de fora e por quê). */
export function topMatches(results: MatchResult[], recommended = 8, unavailable = 4): MatchResult[] {
  const ok = results.filter((r) => r.availability !== "indisponivel").slice(0, recommended);
  const blocked = results.filter((r) => r.availability === "indisponivel").slice(0, unavailable);
  return [...ok, ...blocked];
}
