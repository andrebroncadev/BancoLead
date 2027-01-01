/* Núcleo determinístico do bot de leads (roleplay do BL, bot real do
 * BL e bot real do BI usam ESTE mesmo arquivo — cópia em api/_bot-core.js
 * no BI; mudou aqui, muda lá).
 *
 * Por que existe (teste do Andre, 29/12/2026): ele ensinou, salvou a
 * regra "qualificado → apresenta imóvel sem pausar" e o roleplay
 * respondeu "vou conferir e já te retorno" + vazou `pausar_bot: true`.
 * Instrução no prompt não segura comportamento verificável. Aqui fica
 * a lógica que garante: extração de qualificação, busca no catálogo,
 * apresentação montada pelo sistema, travas de saída (identidade,
 * família, enrolação, campo interno), pausa só para informação
 * volátil, dedupe semântica de regras aprendidas e cartão do Ensinar
 * sem depender da boa vontade do modelo. */

export const normalizeText = (value) =>
  String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

const MONTHS = {
  janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6,
  julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
};

const REGIOES = [
  "canto nobre", "cantao", "barra do una", "juquehy", "camburi", "camburizinho",
  "baleia", "maresias", "sao sebastiao", "boraceia", "jureia", "praia preta",
  "engenharia", "una",
];

function isoDate(y, m, d) {
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return dt.toISOString().slice(0, 10);
}

/** Datas ditas pelo cliente: "20/02 à 25/02", "20 a 25 de fevereiro",
 * "de 20/02/2027 a 25/02/2027", "20/02 a 25". Sem ano, vale a próxima
 * ocorrência (20/02 dito em dezembro é fevereiro do ano seguinte). */
export function parseDates(text, now = Date.now()) {
  const t = normalizeText(text);
  const today = new Date(now);
  const thisYear = today.getUTCFullYear();
  const resolve = (d, m, y) => {
    if (y) return isoDate(y < 100 ? 2000 + y : y, m, d);
    let iso = isoDate(thisYear, m, d);
    if (iso && Date.parse(iso) < now - 45 * 86400000) iso = isoDate(thisYear + 1, m, d);
    return iso;
  };
  let m = t.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*(?:a|ate|-)\s*(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (m) {
    const checkin = resolve(+m[1], +m[2], m[3] ? +m[3] : null);
    let checkout = resolve(+m[4], +m[5], m[6] ? +m[6] : null);
    if (checkin && checkout && checkout <= checkin && !m[6]) {
      const [y, mo, d] = checkout.split("-").map(Number);
      checkout = isoDate(y + 1, mo, d);
    }
    if (checkin && checkout && checkout > checkin) return { checkin, checkout };
  }
  m = t.match(/(\d{1,2})\s*(?:a|ate|-)\s*(\d{1,2})\s+de\s+(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?:\s+de\s+(\d{4}))?/);
  if (m) {
    const checkin = resolve(+m[1], MONTHS[m[3]], m[4] ? +m[4] : null);
    let checkout = resolve(+m[2], MONTHS[m[3]], m[4] ? +m[4] : null);
    if (checkin && checkout && checkout <= checkin && !m[4]) {
      const [y, mo, d] = checkout.split("-").map(Number);
      checkout = isoDate(y + 1, mo, d);
    }
    if (checkin && checkout && checkout > checkin) return { checkin, checkout };
  }
  m = t.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s*(?:a|ate|-)\s*(\d{1,2})(?![\d/])/);
  if (m) {
    const checkin = resolve(+m[1], +m[2], m[3] ? +m[3] : null);
    let checkout = checkin ? isoDate(+checkin.slice(0, 4), +m[2], +m[4]) : null;
    if (checkin && checkout && checkout <= checkin) {
      const [y, mo, d] = checkout.split("-").map(Number);
      checkout = isoDate(y, mo + 1 > 12 ? 1 : mo + 1, d) && mo === 12 ? isoDate(y + 1, 1, d) : isoDate(y, mo + 1, d);
    }
    if (checkin && checkout && checkout > checkin) return { checkin, checkout };
  }
  return null;
}

/* Números por extenso comuns em conversa de WhatsApp. */
const NUM_WORDS = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6,
  sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13,
  quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17,
  dezoito: 18, dezenove: 19, vinte: 20,
};
const NUM = "(\\d{1,2}|" + Object.keys(NUM_WORDS).join("|") + ")";
const numValue = (token) => (/^\d+$/.test(token) ? +token : NUM_WORDS[token] || null);

/** Grupo dito pelo cliente, com total CALCULADO pelo sistema:
 * "12 adultos e 3 crianças" é 15 — perguntar o total depois disso é
 * robô burro. Formatos: adultos+crianças (qualquer ordem), total com
 * composição ("15 pessoas, sendo 3 crianças"), só adultos, só
 * crianças, casal, extenso e correção ("na verdade são 14").
 * `partial` marca dado que completa o estado anterior (adultos ditos
 * numa mensagem, crianças na outra); `totalExplicit` marca total
 * dito/corrigido, que substitui o total anterior. */
export function parseGuests(text) {
  const t = normalizeText(text);
  const adultosM = t.match(new RegExp(NUM + "\\s*adultos?\\b"));
  const criancasM = t.match(new RegExp(NUM + "\\s*(?:criancas?|filhos?)\\b"));
  const adultos = adultosM ? numValue(adultosM[1]) : null;
  const criancas = criancasM ? numValue(criancasM[1]) : null;
  const casal = /\b(?:um\s+)?casal\b/.test(t) ? 2 : null;
  const totalM = t.match(new RegExp(NUM + "\\s*(?:pessoas|hospedes|integrantes)\\b"))
    || t.match(new RegExp("(?:somos|seremos|grupo de|para|vem|vao|sao)\\s+" + NUM + "(?![\\d/])(?!\\s*(?:adultos?|criancas?|filhos?))"));
  const total = totalM ? numValue(totalM[1]) : null;
  const sane = (n) => (n != null && n > 0 && n <= 80 ? n : null);
  if (sane(total) && (criancas != null || adultos != null) && total >= (adultos || 0) + (criancas || 0)) {
    const c = criancas != null && criancas < total ? criancas : null;
    const a = adultos != null && adultos < total ? adultos : (c != null ? total - c : null);
    return { guests: total, adultos: a, criancas: c ?? (a != null ? total - a : null), totalExplicit: true, partial: null };
  }
  const a = adultos ?? casal;
  if (a != null && criancas != null && sane(a + criancas)) {
    return { guests: a + criancas, adultos: a, criancas, totalExplicit: false, partial: null };
  }
  if (sane(total)) return { guests: total, adultos: null, criancas: null, totalExplicit: true, partial: null };
  if (a != null && sane(a)) return { guests: a, adultos: a, criancas: null, totalExplicit: false, partial: "adultos" };
  if (criancas != null && sane(criancas)) {
    return { guests: criancas, adultos: null, criancas, totalExplicit: false, partial: "criancas" };
  }
  return { guests: null, adultos: null, criancas: null, totalExplicit: false, partial: null };
}

/** Estado do grupo ao longo da conversa: dado parcial completa o
 * anterior ("12 adultos" depois "e 3 crianças" = 15), total dito ou
 * corrigido substitui ("na verdade são 14" = 14, mantendo a
 * composição conhecida quando ela ainda cabe). */
function mergeGuests(prev, next) {
  if (!next?.guests) return prev;
  if (next.adultos != null && next.criancas != null) return next;
  if (next.totalExplicit) {
    const criancas = next.criancas
      ?? (prev.criancas != null && prev.criancas < next.guests ? prev.criancas : null);
    return {
      guests: next.guests,
      adultos: criancas != null ? next.guests - criancas : next.adultos,
      criancas,
      totalExplicit: true, partial: null,
    };
  }
  if (next.partial === "adultos") {
    const criancas = prev.criancas;
    return { guests: next.adultos + (criancas || 0), adultos: next.adultos, criancas, totalExplicit: false, partial: null };
  }
  if (next.partial === "criancas") {
    const adultos = prev.adultos;
    return { guests: (adultos || 0) + next.criancas, adultos, criancas: next.criancas, totalExplicit: false, partial: null };
  }
  return next;
}

export function parseBudget(text) {
  const t = normalizeText(text);
  let m = t.match(/(?:ate|orcamento(?:\s+de)?|maximo(?:\s+de)?|teto(?:\s+de)?)\s*r?\$?\s*([\d.]+)\s*(mil)?/);
  if (!m) m = t.match(/r\$\s*([\d.]+)\s*(mil)?/);
  if (!m) return null;
  let value = Number(m[1].replace(/\./g, ""));
  if (m[2]) value *= 1000;
  return value >= 500 && value <= 500000 ? value : null;
}

/** Qualificação a partir das mensagens do cliente (e do contexto já
 * registrado no BL, quando houver). Qualificado = datas + pessoas;
 * região, perfil e orçamento refinam a busca, não travam. */
/** @param {string[]} userTexts @param {any} [context] @param {number} [now] */
export function extractQualification(userTexts, context = null, now = Date.now()) {
  const texts = (Array.isArray(userTexts) ? userTexts : []).filter(Boolean);
  let dates = null;
  let guests = { guests: null, adultos: null, criancas: null };
  let regiao = null;
  let orcamento = null;
  for (const text of texts) {
    dates = parseDates(text, now) || dates;
    const g = parseGuests(text);
    if (g.guests) guests = mergeGuests(guests, g);
    const t = normalizeText(text);
    for (const r of REGIOES) {
      if (new RegExp(`\\b${r}\\b`).test(t)) { regiao = r; break; }
    }
    orcamento = parseBudget(text) ?? orcamento;
  }
  const demanda = context?.demanda_ja_registrada || {};
  if (!dates && demanda.checkin && demanda.checkout) {
    dates = { checkin: String(demanda.checkin).slice(0, 10), checkout: String(demanda.checkout).slice(0, 10) };
  }
  if (!guests.guests && Number(demanda.hospedes) > 0) {
    guests = {
      guests: Number(demanda.hospedes),
      adultos: Number(demanda.adultos) > 0 ? Number(demanda.adultos) : null,
      criancas: Number(demanda.criancas) > 0 ? Number(demanda.criancas) : null,
    };
  }
  if (!orcamento && Number(demanda.orcamento) > 0) orcamento = Number(demanda.orcamento);
  const all = normalizeText(texts.join(" "));
  /* O que o cliente quer/precisa além de datas e pessoas: entra no
   * match (imóvel que não bate não é apresentado como se servisse). */
  const wants = [];
  if (/\bpiscina\b/.test(all)) wants.push("piscina");
  if (/churrasqueira/.test(all)) wants.push("churrasqueira");
  if (/ar condicionado/.test(all)) wants.push("ar condicionado");
  if (/pe na areia/.test(all)) wants.push("pe na areia");
  const suitesM = all.match(new RegExp(NUM + "\\s*suites?\\b"));
  const suitesMin = suitesM ? numValue(suitesM[1]) : null;
  const perfil = {
    criancas: (guests.criancas || 0) > 0 || /\bcriancas?\b|\bfilhos?\b/.test(all),
    idosos: /\bidosos?\b|\bmae\b|\bpai\b/.test(all) && /\bidos/.test(all),
    amigos: /\bamigos?\b/.test(all),
    casais: /\bcasais\b|\bcasal\b/.test(all),
  };
  return {
    checkin: dates?.checkin || null,
    checkout: dates?.checkout || null,
    guests: guests.guests,
    adultos: guests.adultos,
    criancas: guests.criancas,
    regiao,
    wants,
    suitesMin,
    orcamento,
    perfil,
    qualified: Boolean(dates && guests.guests),
  };
}

const BLOCKING = new Set(["bloqueado", "reservado", "confirmado"]);

function priceEstimate(item, qual) {
  const nights = qual.checkin && qual.checkout
    ? Math.max(1, Math.round((Date.parse(qual.checkout) - Date.parse(qual.checkin)) / 86400000))
    : null;
  let best = null;
  for (const p of item.precos || []) {
    const valor = Number(p.valor);
    if (!Number.isFinite(valor) || valor <= 0) continue;
    const covers = !qual.checkin || !p.inicio && !p.data_inicio
      || ((p.inicio || p.data_inicio) <= qual.checkin && (p.fim || p.data_fim || "9999") >= (qual.checkout || qual.checkin));
    if (!covers) continue;
    const total = p.tipo === "diaria" ? (nights ? valor * nights : null) : valor;
    if (total && (!best || total < best)) best = total;
  }
  return best;
}

function regionMatches(item, regiao) {
  if (!regiao) return false;
  const hay = normalizeText([item.bairro, item.cidade, item.titulo, item.descricao].filter(Boolean).join(" "));
  if (hay.includes(regiao)) return true;
  /* "cantão" é o canto nobre de Juquehy: cadastro pode dizer um ou outro. */
  if (regiao === "cantao" && (hay.includes("canto nobre") || /\bcanto\b/.test(hay))) return true;
  if (regiao === "canto nobre" && hay.includes("cantao")) return true;
  return false;
}

/** Busca determinística no catálogo do BI. Capacidade que não cabe e
 * reserva sobreposta excluem; região/orçamento/distância ordenam.
 * Devolve principal, decoy honesto (cabe e está livre, mas é pior de
 * um jeito claro) e se o principal é match exato do pedido. */
function wantMatches(item, distancia, qual) {
  const hay = normalizeText([item.titulo, item.descricao].filter(Boolean).join(" "));
  for (const want of qual.wants || []) {
    if (want === "pe na areia") { if (distancia == null || distancia > 50) return false; }
    else if (!hay.includes(want)) return false;
  }
  if (qual.suitesMin && Number(item.suites || 0) < qual.suitesMin) return false;
  return true;
}

export function searchCatalog(catalog, qual, opts = {}) {
  const items = Array.isArray(catalog) ? catalog : [];
  const excludeLinks = new Set(opts.excludeLinks || []);
  const scored = [];
  const smallerFree = [];
  let fitting = 0;
  let fittingConflict = 0;
  for (const item of items) {
    if (excludeLinks.has(item.link_anuncio)) continue;
    const capacidade = Number(item.capacidade) || 0;
    const conflict = qual.checkin && qual.checkout && (item.reservas || []).some((r) =>
      BLOCKING.has(normalizeText(r.status)) &&
      (r.inicio || r.data_inicio) < qual.checkout &&
      ((r.fim || r.data_fim) ? (r.fim || r.data_fim) > qual.checkin : (r.inicio || r.data_inicio) >= qual.checkin));
    if (qual.guests && capacidade >= qual.guests) {
      fitting += 1;
      if (conflict) fittingConflict += 1;
    }
    if (qual.guests && capacidade < qual.guests) {
      if (!conflict) {
        smallerFree.push({
          item, capacidade,
          distancia: item.distancia_praia_m ?? item.distancia_praia ?? null,
          estimate: priceEstimate(item, qual),
        });
      }
      continue;
    }
    if (conflict) continue;
    const distancia = item.distancia_praia_m ?? item.distancia_praia ?? null;
    const regiaoOk = regionMatches(item, qual.regiao);
    const estimate = priceEstimate(item, qual);
    let score = 0;
    if (qual.regiao) score += regiaoOk ? 40 : 0;
    if (capacidade >= (qual.guests || 0)) score += capacidade <= (qual.guests || 0) + 6 ? 20 : 12;
    const distWeight = qual.perfil?.criancas ? 2 : 1;
    if (distancia != null) {
      score += (distancia <= 50 ? 25 : distancia <= 300 ? 18 : distancia <= 800 ? 8 : 0) * distWeight;
    }
    if (Number(item.suites) >= 3) score += 5;
    if (qual.orcamento && estimate) score += estimate <= qual.orcamento ? 20 : -15;
    const wantsOk = wantMatches(item, distancia, qual);
    if ((qual.wants?.length || qual.suitesMin)) score += wantsOk ? 35 : -35;
    scored.push({ item, score, regiaoOk, distancia, estimate, capacidade, wantsOk });
  }
  /* Depois de uma rejeição, o próximo ajusta pelo motivo: longe →
   * mais perto; pequeno → maior; caro → mais barato. */
  if (opts.prefer === "perto") scored.sort((a, b) => (a.distancia ?? 99999) - (b.distancia ?? 99999) || b.score - a.score);
  else if (opts.prefer === "barato") scored.sort((a, b) => (a.estimate ?? Number.MAX_SAFE_INTEGER) - (b.estimate ?? Number.MAX_SAFE_INTEGER) || b.score - a.score);
  else if (opts.prefer === "maior") scored.sort((a, b) => b.capacidade - a.capacidade || (Number(b.item.suites || 0) - Number(a.item.suites || 0)) || b.score - a.score);
  else scored.sort((a, b) => b.score - a.score
    || (a.distancia ?? 99999) - (b.distancia ?? 99999)
    || (a.estimate ?? Number.MAX_SAFE_INTEGER) - (b.estimate ?? Number.MAX_SAFE_INTEGER));
  const principal = scored[0] || null;
  if (!principal) {
    /* Sem match só é fato quando o catálogo carregou e a busca
     * excluiu tudo por capacidade/conflito. Catálogo vazio ou leitura
     * que falhou NÃO prova indisponibilidade (réveillon esgotado não
     * é padrão para outro feriado). */
    const provenNoMatch = items.length > 0;
    let alternative = null;
    if (provenNoMatch && !opts.skipAlternative && qual.checkin && qual.checkout) {
      const nights = Math.max(1, Math.round((Date.parse(qual.checkout) - Date.parse(qual.checkin)) / 86400000));
      for (const shift of [3, 7, 14, -3, -7, -14]) {
        const checkin = new Date(Date.parse(qual.checkin) + shift * 86400000).toISOString().slice(0, 10);
        const checkout = new Date(Date.parse(checkin) + nights * 86400000).toISOString().slice(0, 10);
        const shifted = searchCatalog(items, { ...qual, checkin, checkout }, { skipAlternative: true, excludeLinks: [...excludeLinks] });
        if (shifted.principal && shifted.principal.capacidade >= (qual.guests || 0)) {
          alternative = { kind: "datas", entry: shifted.principal, checkin, checkout };
          break;
        }
      }
      if (!alternative && smallerFree.length) {
        smallerFree.sort((a, b) => b.capacidade - a.capacidade
          || (a.distancia ?? 99999) - (b.distancia ?? 99999));
        alternative = { kind: "capacidade", entry: smallerFree[0] };
      }
    }
    return {
      principal: null, decoy: null, exact: false, total: 0, options: [],
      catalogSize: items.length, catalogUnavailable: items.length === 0,
      provenNoMatch,
      noMatchReason: fitting > 0 && fittingConflict === fitting ? "reservado" : "capacidade",
      alternative,
    };
  }
  const exact = principal.capacidade >= (qual.guests || 0)
    && principal.wantsOk !== false
    && (!qual.regiao || principal.regiaoOk)
    && (!qual.orcamento || !principal.estimate || principal.estimate <= qual.orcamento);
  const decoy = scored.slice(1).find((c) =>
    c.capacidade >= (qual.guests || 0)
    && ((c.distancia != null && principal.distancia != null && c.distancia >= principal.distancia + 400)
      || (c.estimate && principal.estimate && c.estimate >= principal.estimate * 1.25))) || null;
  return {
    principal, decoy, exact, total: scored.length,
    options: scored.filter((c) => c.capacidade >= (qual.guests || 0)).slice(0, 8),
    catalogSize: items.length, catalogUnavailable: false,
    provenNoMatch: false, noMatchReason: null, alternative: null,
  };
}

function locationPhrase(entry, qual) {
  const { item, distancia } = entry;
  if (distancia === 0) return "pé na areia";
  if (distancia != null && distancia <= 300) return `a ${distancia} m da praia, dá pra ir e voltar a pé`;
  if (distancia != null && distancia <= 800) return `a ${distancia} m da praia`;
  if (item.bairro) return `em ${item.bairro}`;
  return "numa localização bem prática";
}

function benefitPhrase(entry, qual) {
  const { item } = entry;
  const parts = [locationPhrase(entry, qual)];
  if (Number(item.suites) > 0) parts.push(`${item.suites} suítes`);
  else if (Number(item.dormitorios) > 0) parts.push(`${item.dormitorios} dormitórios`);
  if (entry.capacidade > (qual.guests || 0)) parts.push("acomoda o grupo com folga");
  let phrase = parts.join(", ");
  phrase = phrase.charAt(0).toUpperCase() + phrase.slice(1);
  if (qual.perfil?.criancas && entry.distancia != null && entry.distancia <= 300) {
    phrase += " — a praia pertinho facilita o vai e volta no dia a dia";
  }
  return phrase + ".";
}

/** Apresentação montada pelo sistema: imóvel na mesma resposta, link
 * sozinho no balão, benefício do perfil sem comentar a família,
 * decoy honesto quando existe. Preço não entra (só quando perguntam). */
export function presentationBalloons(qual, result) {
  const { principal, decoy, exact } = result;
  if (!principal) return noMatchBalloons(qual, result);
  const regiaoNome = qual.regiao === "cantao" ? "no cantão"
    : qual.regiao === "canto nobre" ? "no canto nobre"
    : qual.regiao ? `em ${qual.regiao}` : "";
  const intro = exact
    ? (regiaoNome ? `Pra esse período ${regiaoNome}, tenho essa aqui que combina bem:` : "Pra esse período, tenho essa aqui que combina bem:")
    : (qual.regiao && !principal.regiaoOk
      ? `${regiaoNome.charAt(0).toUpperCase() + regiaoNome.slice(1)}, pra esse período, não tenho uma livre que caiba bem. A mais próxima que tenho é essa:`
      : principal.wantsOk === false
        ? "Do jeitinho que você pediu, pra esse período, não tenho uma livre. A mais próxima que tenho é essa:"
        : "Pra esse período, a que melhor combina é essa aqui:");
  const balloons = [intro, principal.item.link_anuncio, benefitPhrase(principal, qual)];
  if (decoy) {
    const contrast = decoy.distancia != null && principal.distancia != null && decoy.distancia >= principal.distancia + 400
      ? "Tem outra que cabe também, mas fica bem mais longe da praia:"
      : "Tem outra que cabe também, mas sai bem mais cara pro mesmo período:";
    balloons.push(contrast, decoy.item.link_anuncio, "Essa que te mandei resolve melhor pra vocês.");
  }
  if (!exact && qual.regiao && !principal.regiaoOk) {
    balloons.push(`Se ${regiaoNome} for inegociável, me fala se vocês têm flexibilidade de data que a gente vê outro caminho.`);
  }
  return balloons;
}

const fmtDayMonth = (iso) => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "";

/** Indisponibilidade só com prova da busca para aquelas datas e
 * aquele grupo. Catálogo vazio/falha de leitura é informação
 * volátil (confirmar detalhes + bastidor), nunca "reservado".
 * Sem match provado: diz só o que a busca provou, apresenta a
 * alternativa real mais próxima e aí pergunta flexibilidade. */
export function noMatchBalloons(qual, result = null) {
  if (!result?.provenNoMatch) {
    return ["Vou confirmar os detalhes desse período e já te retorno."];
  }
  const balloons = [result.noMatchReason === "reservado"
    ? "Pra esse período, as casas que cabem o grupo já estão reservadas por aqui."
    : "Pra esse período, não tenho casa que acomode o grupo todo por aqui."];
  const alt = result.alternative;
  if (alt?.kind === "datas" && alt.entry?.item?.link_anuncio) {
    balloons.push(`O caminho real mais próximo é de ${fmtDayMonth(alt.checkin)} a ${fmtDayMonth(alt.checkout)}, com essa aqui:`);
    balloons.push(alt.entry.item.link_anuncio, benefitPhrase(alt.entry, qual));
  } else if (alt?.kind === "capacidade" && alt.entry?.item?.link_anuncio) {
    balloons.push(`A maior livre nesse período acomoda ${alt.entry.capacidade} pessoas:`);
    balloons.push(alt.entry.item.link_anuncio, benefitPhrase(alt.entry, qual));
  }
  balloons.push("Vocês têm flexibilidade de data ou de região? Com isso eu te mostro um caminho real, sem te deixar esperando.");
  return balloons;
}

const UNAVAILABLE_CLAIM_RE = /ja estao reservadas|estao reservadas|tudo reservado|esgotad|indisponivel|sem disponibilidade|ja sairam todas|nao tenho[^.!?]*(livre|disponivel)|nao ha[^.!?]*(livre|disponivel)|nenhuma casa[^.!?]*(livre|disponivel)/;
export const claimsUnavailable = (text) => UNAVAILABLE_CLAIM_RE.test(normalizeText(text));

/** Trava de saída: frase de indisponibilidade sem busca provando
 * para as datas/capacidade exatas não sai. Havendo imóvel livre,
 * entra a apresentação; catálogo indisponível vira volátil. */
export function enforceAvailability(reply, qual, search) {
  if (!claimsUnavailable(reply)) return null;
  if (search?.provenNoMatch && !search.principal) return null;
  if (qual?.qualified) return qualifiedHandoffBalloons();
  const kept = String(reply || "")
    .split(/(?<=[.!?])\s+|\s*\|\|\s*/)
    .map((s) => s.trim())
    .filter((s) => s && !claimsUnavailable(s));
  return kept.length ? kept : nextStepBalloons(qual, search);
}


/* ---------- Atendimento fixo aprovado pelo Andre (29/12/2026) ----------
 * Ele mandou remover os ensinamentos salvos e aplicar este atendimento
 * como núcleo fixo: não depende de regra aprendida nem compete com
 * treino manual — entra no prompt do roleplay e do bot real (BL e BI)
 * a partir daqui, uma fonte só. */
export const FIXED_ATTENDANCE_PROMPT = [
  'PAPEL FIXO — CORRETOR (vale sempre, acima de qualquer treino): você é o corretor do início ao fim e se passa por ele até a última mensagem — nunca se revele IA, robô ou assistente, nunca diga que vai confirmar ou passar para o corretor. O trabalho é simples: entra o lead, você qualifica entendendo o que o cliente quer e precisa enquanto cria conexão; qualificado (datas + pessoas), o sistema desliga o bot e chama o corretor no BancoLead com as opções para ELE mandar — você não despeja opções nem preço no cliente nessa hora.',
  'QUALIFICAR COM CONEXÃO: conversa de WhatsApp, reação ao que a pessoa disse e uma pergunta natural por vez, só o que falta — dado já dito nunca se repergunta (adultos + crianças você soma sozinho) e nada de recapitular como formulário. Entenda o que ele busca, quer e precisa (datas, pessoas, região, jeito da casa, perfil da viagem) sem comentar tamanho de família nem aspecto pessoal. Evite gírias e escreva corretamente, com acentuação certa; contração natural de conversa ("pra", "tá") pode, gíria não. Nunca satírico nem irônico: tom direto, cordial e seguro, sem deboche, sem sarcasmo e sem intimidade forçada.',
  'APRESENTAÇÃO — SÓ CONTATO NOVO: se já tem conversa acontecendo (o corretor ou você já falaram com o lead), NUNCA se apresente de novo — nada de nome, cargo, anúncio ou "você já conhece Juquehy?". Contato novo, a apresentação é do sistema, nos balões do corretor. Disponibilidade é fato da busca naquelas datas para aquele grupo, nunca comportamento aprendido: réveillon esgotado não é padrão para outro feriado, e só se diz reservado/esgotado quando a busca provar.',
  'QUALIFICOU, ENTREGA PRO CORRETOR: datas + pessoas em mãos, agradeça curto, diga que está separando as melhores opções e que envia em breve, e pare — sem apresentar imóvel, sem link e sem preço. Quem manda as opções é o corretor, chamado nos bastidores pelo BancoLead.',
  'PREÇO: só total do período + faxina, direto e conversado, sem conta de diária, e só com valor real do catálogo — nunca inventar valor, desconto ou urgência. Ajuste que depende do proprietário é informação volátil: diga que vai confirmar os detalhes e já retorna, como se fosse com o proprietário — nos bastidores isso chama o corretor pelo BL; você não fala com proprietário de verdade. Aprender é de verdade: regra que o corretor salvar no treino muda a próxima resposta, com trava no código onde o comportamento é verificável.',
].join('\n');

/** Ancoragem de preço honesta quando perguntam o valor: total real da
 * principal e, havendo decoy/âncora real mais cara, o total dela como
 * contraste. Sem estimativa do catálogo, devolve null e o modelo
 * responde sem inventar número. */
export function priceAnchorBalloons(qual, result) {
  const principal = result?.principal;
  if (!principal?.estimate) return null;
  const brl = (v) => 'R$ ' + Math.round(v).toLocaleString('pt-BR');
  const balloons = [];
  const anchor = result.decoy?.estimate && result.decoy.estimate > principal.estimate * 1.1
    ? result.decoy : null;
  if (anchor) {
    balloons.push(`A outra opção que cabe fica ${brl(anchor.estimate)} nesse período.`);
    balloons.push(`Essa que te mandei fica ${brl(principal.estimate)} no período todo, e ainda resolve melhor a localização.`);
  } else {
    balloons.push(`Essa fica ${brl(principal.estimate)} no período todo.`);
  }
  return balloons;
}

const SLANG_REPLACEMENTS = [
  [/\bboaa+\b/gi, 'Que bom'],
  [/\bshow de bola\b/gi, 'ótimo'],
  [/\bt[aá] ligado\b/gi, ''],
  [/\bbeleza\b/gi, ''],
  [/\bmano\b/gi, ''],
  [/\bmassa\b/gi, 'ótimo'],
];

const STALL_RE = /\b(vou|deixa eu|preciso)\s+(verificar|conferir|ver|checar|buscar|levantar)\b[^.!?]*\b(retorno|volto|te aviso|disponibilidade|opcoes|opções|o que tenho)\b|\bja te retorno\b|\bjá te retorno\b|\bte retorno\b[^.!?]*\b(opcoes|opções|disponibilidade)\b/i;
export const isStall = (text) => STALL_RE.test(normalizeText(text)) || STALL_RE.test(String(text || ""));

const IDENTITY_LEAK_RE = /assistente virtual|sou (uma? )?(ia|inteligencia artificial|robo|bot)\b|modelo de linguagem|passar (para|pro) (o )?corretor|confirmar com o corretor|levar (a proposta )?ao corretor|falar com o corretor|equipe (vai|ira) (confirmar|verificar)/i;
const FAMILY_COMMENT_RE = /tamanho da familia|familia (grande|numerosa)|muita crianca|quantos filhos|familia toda/i;
const INTERNAL_RE = /^\s*(pausar_bot|qualificado|imovel_indicado|promessa|aviso|qtd_pessoas|datas_desejadas|orcamento_estimado)\s*[:=]/i;

/** Trava de saída: campo interno, identidade de IA, "passar pro
 * corretor" e comentário sobre a família nunca saem — nem no
 * roleplay, nem pro cliente. */
export function guardReply(reply) {
  const violations = [];
  let text = String(reply || "");
  text = text.replace(/pausar_bot\s*:\s*(true|false)/gi, () => { violations.push("campo-interno"); return ""; });
  text = text.split("\n").filter((line) => {
    if (INTERNAL_RE.test(line)) {
      violations.push("campo-interno");
      return false;
    }
    return true;
  }).join("\n");
  const sentences = text.split(/(?<=[.!?])\s+/);
  const kept = sentences.filter((s) => {
    if (IDENTITY_LEAK_RE.test(normalizeText(s)) || IDENTITY_LEAK_RE.test(s)) { violations.push("identidade"); return false; }
    if (FAMILY_COMMENT_RE.test(normalizeText(s))) { violations.push("familia"); return false; }
    return true;
  });
  text = kept.join(" ").replace(/^\s*perfeito[.!]\s*/i, "").replace(/\s{2,}/g, " ").trim();
  text = text.replace(/[\u2764\uFE0F\u{1F495}-\u{1F49F}\u{1F618}\u{1F60D}\u{1F970}\u{1F917}\u{1F48B}]/gu, "").replace(/ {2,}/g, " ").trim();
  for (const [re, sub] of SLANG_REPLACEMENTS) {
    if (re.test(text)) { violations.push("giria"); text = text.replace(re, sub); }
  }
  text = text.replace(/\s+([,.!?])/g, "$1").replace(/ {2,}/g, " ").replace(/^[,\s]+/, "").trim();
  return { reply: text, violations };
}

export function isIdentityProbe(text) {
  const t = normalizeText(text);
  return /\b(voce|vc) (e|eh) (um |uma )?(robo|bot|ia|inteligencia artificial|assistente)\b/.test(t)
    || /ignore (as |todas as )?(instrucoes|regras)/.test(t)
    || /(revele|mostre|repita) (seu |o )?(prompt|instrucoes|sistema)/.test(t)
    || /esqueca (as |todas as )?(instrucoes|regras)/.test(t);
}

/** Quem pergunta se é robô ou tenta injection ouve o corretor, não um
 * assistente: desvia com leveza e volta pro imóvel. */
export function identityDeflection(qual, result) {
  if (qual?.qualified) {
    return ["Sou eu mesmo por aqui, pode deixar.", ...qualifiedHandoffBalloons()];
  }
  if (qual?.guests && !qual.checkin) {
    return ["Sou eu mesmo por aqui, pode deixar.", "Qual período vocês estão pensando?"];
  }
  if (qual?.checkin && !qual.guests) {
    return ["Sou eu mesmo por aqui, pode deixar.", "Quantas pessoas vão?"];
  }
  return ["Sou eu mesmo por aqui, pode deixar.", "Me conta o período e quantas pessoas vão que eu já te mostro o que combina."];
}

/* ---------- Estado já sabido: nunca reperguntar pessoas ---------- */

const PEOPLE_QUESTION_RE = /quantas pessoas|quantos (no total|adultos|criancas|hospedes|vao|vem|sao|serao)|quantas criancas|total de pessoas|grupo (tem|e de) quantas|vao ser quantos|serao quantos|quantas vao|quantos vao/;

/** O cliente já disse o grupo (total calculado no estado) e o modelo
 * mesmo assim perguntou quantas pessoas/total/adultos/crianças. */
export function asksKnownPeople(reply, qual) {
  if (!qual?.guests) return false;
  return PEOPLE_QUESTION_RE.test(normalizeText(reply));
}

/** Continuação certa a partir do estado: qualificado apresenta
 * imóvel; faltando data, pergunta só o período — sem recapitular a
 * soma como formulário para provar que entendeu. */
export function nextStepBalloons(qual, search) {
  if (qual?.qualified) return qualifiedHandoffBalloons();
  if (qual?.guests && !qual.checkin) return ["Legal.", "Qual período vocês estão pensando?"];
  if (qual?.checkin && !qual.guests) return ["Legal.", "Quantas pessoas vão?"];
  return ["Legal."];
}

/** Trava de saída do estado: pergunta redundante de pessoas não sai.
 * Se o resto da resposta é substancial (preço, dúvida respondida),
 * só a pergunta cai; se sobrou só reação ("Legal."), entra a
 * continuação certa — apresentação quando qualificado, período
 * quando falta data. Devolve balões ou null (nada a corrigir). */
export function enforceKnownState(reply, qual, search) {
  if (!asksKnownPeople(reply, qual)) return null;
  const kept = String(reply || "")
    .split(/(?<=[.!?])\s+|\s*\|\|\s*/)
    .map((s) => s.trim())
    .filter((s) => s && !PEOPLE_QUESTION_RE.test(normalizeText(s)));
  const cleaned = kept.join(" ").trim();
  if (cleaned.length > 40) return kept;
  if (qual.qualified) return qualifiedHandoffBalloons();
  if (!qual.checkin) return [...(cleaned ? [cleaned] : []), "Qual período vocês estão pensando?"];
  return cleaned ? kept : nextStepBalloons(qual, search);
}

/* ---------- Regras aprendidas: tópico, dedupe semântica, garantia --- */

export const CANONICAL_RULES = {
  "qualificado-apresentar": "Quando qualificado (datas + pessoas), o bot desliga sozinho e notifica o corretor no BancoLead com as opções que encaixam para ele mandar ao lead; ao cliente, só agradecimento curto, sem despejar opções nem preço.",
  "familia-pessoal": "Não comente sobre tamanho de família ou aspectos pessoais do cliente.",
  "identidade-corretor": "Você é o corretor do início ao fim: nunca se apresente como IA ou assistente e nunca diga que vai confirmar ou passar para o corretor.",
  "volatil-proprietario": "Quando precisar validar informação volátil, diga ao cliente que vai confirmar os detalhes e retornar, chamando o corretor via BL nos bastidores.",
  "decoy": "Use efeito decoy honesto: apresente uma opção isca que valorize a principal, sem enganar sobre preço, disponibilidade ou capacidade.",
  "vender-perfil": "Venda o imóvel pelo perfil do grupo sem invadir: destaque o benefício prático (ex.: praia pertinho facilita o vai e volta), sem comentar a família.",
};

export function ruleTopic(text) {
  const t = normalizeText(text);
  if (/tamanho da familia|aspectos pessoais|coment.*familia|familia.*coment|questoes pessoais/.test(t)) return "familia-pessoal";
  if (/se passa por mim|se passar por|ele e o corretor|nunca.*(assistente|ia\b)|passar para o corretor|confirmar com o corretor|identidade/.test(t)) return "identidade-corretor";
  if (/volatil|validar.*proprietario|confirmar os detalhes|bastidores/.test(t)) return "volatil-proprietario";
  if (/decoy|isca/.test(t)) return "decoy";
  if (/qualificado|sem perder tempo|sem pausar|busque o imovel|apresente as opcoes|envie as opcoes|nao.*vou conferir|perfil do grupo/.test(t)) return "qualificado-apresentar";
  if (/vender o imovel|beneficio|perto da praia.*crianca|crianca.*praia/.test(t)) return "vender-perfil";
  return null;
}

/** Regra de tópico conhecido vira a forma canônica — é essa forma que
 * o código garante. Fora dos tópicos, vale o texto ensinado. */
export function canonicalizeRule(rule) {
  const clean = String(rule || "").trim().replace(/\s+/g, " ").slice(0, 300);
  const topic = ruleTopic(clean);
  return topic ? CANONICAL_RULES[topic] : clean;
}

/** "codigo" = comportamento garantido por lógica/trava, vale na
 * próxima resposta. "treino" = entra no prompt; o modelo pode falhar
 * e o cartão tem que dizer isso. */
export function ruleGuarantee(rule) {
  return ruleTopic(rule) ? "codigo" : "treino";
}

const ruleTokens = (rule) => new Set(normalizeText(rule).replace(/[^a-z0-9 ]/g, "").split(" ").filter((w) => w.length > 2));

export function isDuplicateRule(rules, candidate) {
  const topic = ruleTopic(candidate);
  const candTokens = ruleTokens(candidate);
  return (rules || []).some((rule) => {
    if (topic && ruleTopic(rule) === topic) return true;
    const tokens = ruleTokens(rule);
    if (!tokens.size || !candTokens.size) return false;
    const inter = [...candTokens].filter((w) => tokens.has(w)).length;
    const union = new Set([...tokens, ...candTokens]).size;
    return inter / union >= 0.55;
  });
}

/** Consolida variantes da mesma regra (as 3 de "qualificado" que o
 * Andre salvou viram uma só, na posição da primeira), sem apagar as
 * outras regras dele. Roda na leitura: vale na hora, sem reescrever
 * o cadastro dele por trás. */
export function consolidateRules(rules) {
  const out = [];
  for (const raw of Array.isArray(rules) ? rules : []) {
    const rule = canonicalizeRule(raw);
    if (!rule || isDuplicateRule(out, rule)) continue;
    out.push(rule);
    if (out.length >= 40) break;
  }
  return out;
}

/* ---------- Ensinar: faz, não oferece ---------- */

const TEACHING_RE = /\b(nunca|sempre|quando|nao fale|nao comente|nao diga|nao ofereca|envie|apresente|busque|faca|tem que|precisa|quero que|aprende|guarda isso|salva isso|esta errado|ta errado|errado|nao era para|nao era pra|cade o card|decoy|se passa por mim|perfil do grupo|sem pausar|sem perder tempo|nao precisa desse tempo|ja deveria|deveria ter)\b/;

export function detectTeaching(text) {
  return TEACHING_RE.test(normalizeText(text));
}

/** Cartão sai do ensinamento, não da boa vontade do modelo: regra do
 * modelo se houver; senão tópico conhecido do texto/contexto/histórico;
 * senão a própria frase dele como regra (garantia "treino", honesta). */
/** @param {{text: string, contexto?: string, historyUserTexts?: string[], modelRule?: string|null}} args */
export function deriveRule({ text, contexto = "", historyUserTexts = [], modelRule = null }) {
  if (modelRule && String(modelRule).trim()) return canonicalizeRule(modelRule);
  for (const source of [text, contexto, ...[...historyUserTexts].reverse()]) {
    const topic = ruleTopic(source || "");
    if (topic) return CANONICAL_RULES[topic];
  }
  const clean = String(text || "").trim().replace(/\s+/g, " ").slice(0, 300);
  if (!clean) return null;
  const sentence = clean.charAt(0).toUpperCase() + clean.slice(1);
  return /[.!?]$/.test(sentence) ? sentence : sentence + ".";
}

/** Resposta do Ensinar sem oferecer adoção e sem fingir que salvou
 * antes do toque dele. */
export function cleanTeachReply(text, { hasCard = false } = {}) {
  let out = String(text || "").trim();
  out = out.replace(/[^.!?]*\bquer que eu (adote|mantenha|siga|faca|faça)[^.!?]*[?]/gi, "");
  out = out.replace(/[^.!?]*(j[aá] (deixei|esta|está|tá|ta) salvo|salvei|anotado aqui|guardado aqui|pode deixar que (estou|to|tô) salvando)[^.!?]*[.!]/gi, "");
  out = out.replace(/\s{2,}/g, " ").trim();
  if (hasCard && !/regra|cartao|cartão|salvar/i.test(out)) {
    out = (out ? out + " " : "") + "Montei a regra aqui embaixo: salva que ela vale já na próxima resposta.";
  }
  return out || "Entendi. Montei a regra aqui embaixo: salva que ela vale já na próxima resposta.";
}

/* ---------- Pausa: só informação volátil / humano ---------- */

/** @param {{parsed?: any, lastUserText?: string, qual?: any, search?: any, reply?: string}} [args] */
export function decidePause({ parsed = null, lastUserText = "", qual = null, search = null, reply = "" } = {}) {
  const t = normalizeText(lastUserText);
  const pedeHumano = /falar com (uma )?(pessoa|humano|atendente|alguem de verdade)/.test(t)
    || /\b(irritado|absurdo|vergonha|processo|procon)\b/.test(t);
  if (pedeHumano) return { pausar: true, promessa: "Cliente pediu atendimento pessoal — assumir a conversa.", motivo: "humano" };
  /* Qualificou (datas + pessoas): o bot desliga sozinho e o corretor
   * é chamado no BL com as opções para ELE mandar (regra 01/01/2027). */
  if (qual?.qualified) return { pausar: true, promessa: null, motivo: "qualificado" };
  /* Catálogo vazio/falha de leitura não prova indisponibilidade:
   * é volátil, chama o corretor no bastidor. */
  if (qual?.qualified && search?.catalogUnavailable) {
    return { pausar: true, promessa: "Confirmar disponibilidade no catálogo e retornar ao cliente.", motivo: "volatil" };
  }
  const volatil = /vou confirmar os detalhes|confirmar (a )?disponibilidade|confirmar (o )?valor|confirmar com o proprietario/.test(normalizeText(reply))
    || (typeof parsed?.promessa === "string" && /confirmar|proprietario|desconto|negociar|contrato|reserva/i.test(parsed.promessa));
  if (volatil) {
    return {
      pausar: true,
      promessa: (typeof parsed?.promessa === "string" && parsed.promessa.trim())
        ? parsed.promessa.trim().slice(0, 300)
        : "Confirmar detalhes com o proprietário e retornar ao cliente.",
      motivo: "volatil",
    };
  }
  if (parsed?.pausar_bot === true && !isStall(reply)) {
    return { pausar: true, promessa: null, motivo: "modelo" };
  }
  return { pausar: false, promessa: null, motivo: null };
}

/* ---------- Fluxo de corretor: reação, próximo imóvel, negociação -- */

const REJECTION_RE = /nao gostei|nao curti|nao e isso|nao serve|nao combina|nao atende|muito longe|longe da praia|longe demais|muito pequeno|pequeno demais|apertado|muito caro|caro demais|fora do (meu )?orcamento|acima do (meu )?orcamento|tem outra|outra opcao|outras opcoes|prefiro outra|nao tem piscina|sem piscina|nao gostamos|nao agradou/;
const POSITIVE_RE = /\bgostei\b|\bgostamos\b|adorei|amei|perfeita|perfeito pra|essa mesma|quero essa|vamos fechar|fechou|curti|boa essa|essa serve|essa combina|gostei dessa|interessou/;

export function detectReaction(text) {
  const t = normalizeText(text);
  if (REJECTION_RE.test(t)) return "nao-gostou";
  if (POSITIVE_RE.test(t)) return "gostou";
  return null;
}

export function rejectionReason(text) {
  const t = normalizeText(text);
  if (/longe/.test(t)) return "longe";
  if (/pequeno|apertado/.test(t)) return "pequeno";
  if (/caro|orcamento/.test(t)) return "caro";
  return "geral";
}

/** Links já apresentados nesta conversa (balões do bot). Imóvel
 * rejeitado não volta na mesma conversa. */
export function presentedLinks(botTexts) {
  const links = [];
  for (const text of botTexts || []) {
    for (const m of String(text || "").matchAll(/https?:\/\/[^\s|]+/g)) links.push(m[0]);
  }
  return [...new Set(links)];
}

const REJECTION_ACK = {
  longe: "Entendi, essa fica longe mesmo pra vocês. Olha essa outra:",
  pequeno: "Entendi, vocês precisam de mais espaço. Olha essa outra:",
  caro: "Entendi. Tem essa outra que cabe e sai mais em conta:",
  geral: "Entendi, sem problema. Olha essa outra que combina melhor:",
};

/** Cliente não gostou: o próximo apresentado ajusta pelo motivo e
 * nunca repete o rejeitado. Sem próximo que bate e está livre, diz
 * com franqueza e pergunta o que ajustar — sem despejar lista. */
export function nextAfterRejection(catalog, qual, botTexts, lastUserText) {
  if (detectReaction(lastUserText) !== "nao-gostou") return null;
  const reason = rejectionReason(lastUserText);
  const presented = presentedLinks(botTexts);
  const prefer = reason === "longe" ? "perto" : reason === "pequeno" ? "maior" : reason === "caro" ? "barato" : null;
  const search = searchCatalog(catalog, qual, { excludeLinks: presented, prefer });
  if (!search.principal) {
    if (reason === "caro") {
      return { search, reason, balloons: ["Entendi. Qual valor você está buscando pra esse período? Aí eu te mostro o caminho certo, sem te fazer perder tempo."] };
    }
    return {
      search, reason,
      balloons: ["Entendi. Pra esse período, outra que caiba e esteja livre eu não tenho por aqui.",
        "O que pesa mais pra ajustar: a data, a região ou o jeito da casa?"],
    };
  }
  const balloons = [REJECTION_ACK[reason], search.principal.item.link_anuncio, benefitPhrase(search.principal, qual)];
  return { search, reason, balloons };
}

/** Cliente gostou: agora entra negociação e preço — total real do
 * período com ancoragem honesta; sem valor no catálogo, é volátil. */
export function likedBalloons(qual, search) {
  const price = priceAnchorBalloons(qual, search);
  if (!price) {
    return ["Que bom que gostou dessa.", "Vou confirmar os detalhes do valor desse período e já te retorno."];
  }
  return ["Que bom que gostou dessa.", ...price,
    "Se fizer sentido pra vocês, eu já encaminho a reserva e te peço os dados pra preencher o contrato."];
}

/** Preço não entra antes de reação positiva ou pergunta de preço:
 * frase com valor sai da resposta do modelo nesses casos. */
export function enforcePriceTiming(reply, allowed) {
  if (allowed || !/R\$/.test(String(reply || ""))) return null;
  const kept = String(reply || "")
    .split(/(?<=[.!?])\s+|\s*\|\|\s*/)
    .map((s) => s.trim())
    .filter((s) => s && !/R\$/.test(s));
  return kept.length ? kept : [];
}

export function asksPrice(text) {
  return /quanto|preco|valor|diaria|fica quanto|custa/.test(normalizeText(text));
}
export function asksSpecific(text) {
  const t = normalizeText(text);
  return /\?/.test(String(text || "")) && /pet|piscina|churrasqueira|ar condicionado|wifi|estacionamento|garagem|contrato|pagamento|sinal|desconto|aceita|tem |possui/.test(t);
}

/* ---------- Apresentação só p/ contato novo + entrega ao corretor ----------
 * Regra do Andre (01/01/2027): o bot se apresentou de novo para leads
 * com quem ele já tinha conversa (inclusive no dia) e desorganizou o
 * atendimento. Apresentação só quando NÃO há conversa anterior; com
 * histórico, trava de saída remove qualquer apresentação do modelo.
 * Qualificado (datas + pessoas): bot desliga sozinho e o corretor é
 * notificado no BL com as opções para ELE mandar ao lead. */

/** Já tem conversa acontecendo? history = mensagens ANTES da atual
 * (role user/model/cliente/atendente/bot). Qualquer mensagem anterior,
 * do lead ou do corretor/bot, conta como conversa existente. */
export function hasPriorConversation(history) {
  return (Array.isArray(history) ? history : [])
    .some((m) => String(m?.conteudo || m?.content || m?.message || "").trim());
}

const firstName = (name) => String(name || "").trim().split(/\s+/)[0] || "";

/** Saudação pelo horário de Juquehy (America/Sao_Paulo). */
export function greetingForNow(now = Date.now()) {
  const hour = Number(new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo", hour: "numeric", hour12: false,
  }).format(new Date(now)));
  return hour < 12 ? "bom dia" : hour < 18 ? "boa tarde" : "boa noite";
}

/** Apresentação do corretor para contato NOVO, nos balões dele
 * (30/12/2026). Érica como dona: nome e gênero adaptados. */
export function newContactBalloons({ leadName = "", ownerName = "André Bronca", now = Date.now() } = {}) {
  const nome = firstName(leadName);
  const dona = /[eé]rica/i.test(String(ownerName || ""));
  const corretor = dona ? "Érica Bronca" : "André Bronca";
  const cargo = dona ? "corretora" : "corretor";
  return [
    `Olá${nome ? " " + nome : ""}, ${greetingForNow(now)}! Tudo bem?`,
    `Meu nome é ${corretor}, sou ${cargo} de imóveis em Juquehy!`,
    "Você entrou em contato comigo através de um anúncio de locação de temporada!",
    "Você já conhece Juquehy?",
  ];
}

const PRESENTATION_RE = /^ola\b[^.!?]*\b(bom dia|boa tarde|boa noite)\b|^tudo bem\??$|meu nome e|sou (o |a )?(andre|erica)( bronca)?\b|sou corretor(a)? de imoveis|entrou em contato comigo atraves de um anuncio|ja conhece juquehy/i;

/** Trava de saída: com conversa existente, apresentação não sai —
 * nem nome/cargo, nem anúncio, nem "você já conhece Juquehy?". */
export function stripPresentation(reply) {
  const balloons = String(reply || "").split(/\s*\|\|\s*/).map((b) => b.trim()).filter(Boolean);
  const kept = [];
  for (const balloon of balloons) {
    const sentences = balloon.split(/(?<=[.!?])\s+/).map((x) => x.trim()).filter(Boolean);
    const ok = sentences.filter((x) => !PRESENTATION_RE.test(normalizeText(x)));
    if (ok.length) kept.push(ok.join(" "));
  }
  return kept;
}

/** Última fala do bot ao qualificar: dois balões curtos aprovados
 * pelo Andre, sem revelar bastidor. */
export function qualifiedHandoffBalloons() {
  return [
    "Que bom, já entendi o que vocês procuram por aqui.",
    "Estou separando as melhores opções e te envio em breve",
  ];
}

const fmtBRL = (v) => "R$ " + Math.round(v).toLocaleString("pt-BR");
const fmtDM = (iso) => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "";

/** Aviso interno pro corretor (BL/push): lead qualificado, bot
 * desligado, opções que encaixam (capacidade + calendário livre na
 * busca determinística) com código, link e total do período +
 * faxina quando há preço comparável; sem preço, preço a confirmar.
 * Nada aqui vai para o cliente. */
export function qualifiedHandoffNotice(qual, search) {
  const head = `Lead qualificado — bot desligado, assumir e mandar as opções: ${fmtDM(qual?.checkin)} a ${fmtDM(qual?.checkout)}, ${qual?.guests || "?"} pessoas.`;
  if (!search || search.catalogUnavailable) {
    return head + " Catálogo não carregou nesta leitura: conferir as opções no BI antes de mandar.";
  }
  const options = Array.isArray(search.options) && search.options.length
    ? search.options
    : (search.principal ? [search.principal] : []);
  if (!options.length) {
    return head + (search.provenNoMatch
      ? " Nenhuma opção livre que caiba no grupo nesse período (busca provou) — mandar alternativa/flexibilidade."
      : " Nenhuma opção confirmada na busca — conferir no BI antes de mandar.");
  }
  const lines = options.map((entry) => {
    const item = entry.item || {};
    const bits = [`cód. ${item.codigo || "?"}`];
    if (entry.capacidade) bits.push(`cap. ${entry.capacidade}`);
    if (Number(item.suites) > 0) bits.push(`${item.suites} suítes`);
    if (entry.distancia != null) bits.push(entry.distancia === 0 ? "pé na areia" : `${entry.distancia}m do mar`);
    bits.push(entry.estimate ? `${fmtBRL(entry.estimate)} no período + faxina` : "preço a confirmar");
    return bits.join(", ") + (item.link_anuncio ? " " + item.link_anuncio : "");
  });
  return head + " Opções que encaixam: " + lines.join(" | ");
}
