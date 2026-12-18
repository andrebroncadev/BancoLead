import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/equipe";
import { brl, priceLabel } from "@/lib/consulta";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Match por FILTROS determinísticos (sem IA): datas, pessoas, orçamento e
 * características do perfil declarado/editado contra o catálogo do
 * BancoImob. Ranking explicável — cada imóvel carrega os motivos que
 * atenderam e os pontos a confirmar. Nada é inventado: preço só o
 * cadastrado e comparável (unidade + período), disponibilidade nunca é
 * afirmada (sempre "confirmar com o proprietário") e capacidade abaixo
 * do pedido não exclui sozinha, só pontua menos e avisa.
 */
type Property = {
  id: string; codigo: string | null; titulo: string; bairro: string | null;
  cidade: string; uf: string; capacidade: number; dormitorios: number; suites: number;
  piscina: boolean; churrasqueira: boolean; area_gourmet: boolean; servico_praia: boolean;
  distancia_praia: number | null; url_origem: string | null;
  disponibilidade_status: string;
};
type Price = { imovel_id: string; tipo: string; nome_periodo: string | null; data_inicio: string | null; data_fim: string | null; valor: number; noites_minimas: number };
type Photo = { imovel_id: string; url: string; capa: boolean; ordem: number };

const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const fmtDate = (value: string | null) => {
  const m = value ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
};

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sessão expirada. Entre novamente." }, { status: 401 });

  const { data: profile, error: profileError } = await supabase
    .from("lead_search_profiles").select("*").eq("id", id).single();
  if (profileError || !profile) return NextResponse.json({ error: "Perfil não encontrado ou sem acesso." }, { status: 404 });
  // Só o dono do perfil ou do lead (ou o admin) roda o match.
  if (!isAdminEmail(user.email) && profile.created_by !== user.id) {
    const { data: lead } = await supabase
      .from("bancolead_leads").select("id,created_by").eq("id", profile.lead_id).maybeSingle();
    if (!lead || lead.created_by !== user.id) {
      return NextResponse.json({ error: "Perfil não encontrado ou sem acesso." }, { status: 404 });
    }
  }

  const { data: rawProperties, error: propertyError } = await supabase
    .from("mare_imoveis")
    .select("id,codigo,titulo,bairro,cidade,uf,capacidade,dormitorios,suites,piscina,churrasqueira,area_gourmet,servico_praia,distancia_praia,url_origem,disponibilidade_status")
    .eq("ativo", true)
    .limit(300);
  if (propertyError) return NextResponse.json({ error: "Não foi possível consultar o catálogo agora. Tente de novo em instantes." }, { status: 502 });
  const properties = (rawProperties || []) as Property[];
  if (!properties.length) {
    await supabase.from("property_recommendations").delete().eq("profile_id", id).eq("status", "sugerido");
    return NextResponse.json({ success: true, count: 0, technical_count: 0, message: "Nenhum imóvel ativo no catálogo agora.", recommendations: [] });
  }

  const ids = properties.map((property) => property.id);
  const [{ data: prices }, { data: photos }] = await Promise.all([
    supabase.from("mare_precos_imovel").select("imovel_id,tipo,nome_periodo,data_inicio,data_fim,valor,noites_minimas").in("imovel_id", ids),
    supabase.from("mare_fotos_imovel").select("imovel_id,url,capa,ordem").in("imovel_id", ids).order("capa", { ascending: false }).order("ordem").limit(600),
  ]);
  const priceRows = (prices || []) as Price[];
  const photoRows = (photos || []) as Photo[];
  const pricesByProperty = new Map<string, Price[]>();
  priceRows.forEach((price) => {
    const list = pricesByProperty.get(price.imovel_id) || [];
    list.push(price);
    pricesByProperty.set(price.imovel_id, list);
  });

  // Perfil declarado/editado (cadastro de origem não é fonte confiável:
  // vale o que está no perfil, que o corretor/qualificação mantém).
  const regras = (profile.regras && typeof profile.regras === "object" ? profile.regras : {}) as Record<string, unknown>;
  const orcamentoTipo = typeof regras.orcamento_tipo === "string" ? regras.orcamento_tipo : null;
  const orcamentoValor = typeof regras.orcamento_valor === "number" ? regras.orcamento_valor : null;
  const budgetTipo = orcamentoTipo ?? (profile.orcamento_max != null ? "total" : null);
  const budgetValor = orcamentoValor ?? profile.orcamento_max;
  const budgetTexto = budgetValor != null
    ? budgetTipo === "diaria" ? `${brl(budgetValor)} por diária`
      : budgetTipo === "pacote" ? `${brl(budgetValor)} no pacote`
      : `${brl(budgetValor)} no total`
    : null;
  const requestedLocations = ((profile.localizacoes || []) as string[]).map(normalize).filter(Boolean);
  const amenities = profile.comodidades && typeof profile.comodidades === "object"
    ? profile.comodidades as Record<string, unknown> : {};
  const amenityLabels: Record<string, string> = {
    piscina: "Piscina", churrasqueira: "Churrasqueira",
    area_gourmet: "Área gourmet", servico_praia: "Serviço de praia",
  };
  const nights = profile.data_checkin && profile.data_checkout
    ? Math.round((Date.parse(profile.data_checkout) - Date.parse(profile.data_checkin)) / 86400000)
    : null;

  const coversPeriod = (price: Price) => {
    if (!profile.data_checkin && !profile.data_checkout) return true;
    if (!price.data_inicio || !price.data_fim) return false;
    if (profile.data_checkin && price.data_inicio > profile.data_checkin) return false;
    if (profile.data_checkout && price.data_fim < profile.data_checkout) return false;
    return true;
  };

  const scored = properties.map((property) => {
    let score = 0;
    let possible = 0;
    const matched: string[] = [];
    const unmatched: string[] = [];
    const add = (points: number, max: number) => { score += points; possible += max; };

    // Localização
    if (requestedLocations.length) {
      const place = normalize([property.bairro, property.cidade].filter(Boolean).join(" "));
      const neighborhood = normalize(property.bairro || "");
      const hit = requestedLocations.some((loc) => place.includes(loc) || (neighborhood.length > 0 && loc.includes(neighborhood)));
      if (hit) { add(20, 20); matched.push(`Localização: ${property.bairro || property.cidade}`); }
      else { add(0, 20); unmatched.push(`Fora das localizações pedidas (${property.bairro || property.cidade})`); }
    }
    // Pessoas (capacidade cadastrada não trava: abaixo pontua menos e avisa)
    if (profile.hospedes != null) {
      if (property.capacidade >= profile.hospedes) {
        add(20, 20);
        matched.push(`Cabe ${property.capacidade} pessoas (pedido: ${profile.hospedes})`);
      } else if (property.capacidade >= profile.hospedes - 2) {
        add(9, 20);
        unmatched.push(`Capacidade cadastrada ${property.capacidade}, perto dos ${profile.hospedes} hóspedes — confirmar acomodação`);
      } else {
        add(0, 20);
        unmatched.push(`Capacidade cadastrada ${property.capacidade}, abaixo dos ${profile.hospedes} hóspedes`);
      }
    }
    // Quartos e suítes
    if (profile.dormitorios_min != null) {
      if (property.dormitorios >= profile.dormitorios_min) { add(10, 10); matched.push(`${property.dormitorios} dormitórios`); }
      else { add(0, 10); unmatched.push(`${property.dormitorios} dormitórios (pedido: a partir de ${profile.dormitorios_min})`); }
    }
    if (profile.suites_min != null) {
      if (property.suites >= profile.suites_min) { add(8, 8); matched.push(`${property.suites} suítes`); }
      else { add(0, 8); unmatched.push(`${property.suites} suítes (pedido: a partir de ${profile.suites_min})`); }
    }
    // Características pedidas
    (Object.keys(amenityLabels) as (keyof typeof amenityLabels)[]).forEach((key) => {
      if (amenities[key] !== true) return;
      const has = Boolean(property[key as keyof Property]);
      if (has) { add(5, 5); matched.push(amenityLabels[key]); }
      else { add(0, 5); unmatched.push(`Sem ${amenityLabels[key].toLowerCase()} cadastrada`); }
    });
    // Praia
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
    // Orçamento: só preço comparável em unidade e período. Sem ele,
    // "a confirmar" — nunca "acima" sem base, nunca total calculado.
    const ownPrices = pricesByProperty.get(property.id) || [];
    const comparable = budgetTipo
      ? ownPrices
          .filter((price) => (budgetTipo === "diaria" ? price.tipo === "diaria" : price.tipo === "pacote" || price.tipo === "total"))
          .filter(coversPeriod)
          .sort((a, b) => a.valor - b.valor)
      : [];
    const bestComparable = comparable[0] || null;
    let budgetStatus: "dentro" | "acima" | "a_confirmar" = "a_confirmar";
    if (budgetValor != null && budgetTexto) {
      if (bestComparable) {
        const label = priceLabel(bestComparable) || brl(bestComparable.valor);
        if (bestComparable.valor <= budgetValor) {
          add(25, 25); budgetStatus = "dentro";
          matched.push(`Dentro do orçamento: ${label} (teto ${budgetTexto})`);
        } else {
          add(0, 25); budgetStatus = "acima";
          unmatched.push(`Acima do orçamento: ${label} (teto ${budgetTexto})`);
        }
      } else {
        add(8, 25);
        unmatched.push(ownPrices.length
          ? "Preço cadastrado não é comparável ao orçamento/período — confirmar valor"
          : "Sem preço cadastrado — confirmar valor");
      }
    }
    // Datas: preço que cobre o período é fato cadastrado; agenda, nunca.
    if (profile.data_checkin && profile.data_checkout) {
      const covering = ownPrices.filter(coversPeriod);
      if (covering.length) matched.push(`Preço cadastrado cobre ${fmtDate(profile.data_checkin)} a ${fmtDate(profile.data_checkout)}${nights ? ` (${nights} noites)` : ""}`);
      unmatched.push("Disponibilidade no período a confirmar com o proprietário");
    } else {
      unmatched.push("Disponibilidade a confirmar com o proprietário");
    }

    const percent = possible > 0 ? Math.round((score / possible) * 100) : 50;
    const fallbackPrice = [...ownPrices].sort((a, b) => {
      const rank = (price: Price) => (price.tipo === "diaria" ? 0 : 1);
      return rank(a) - rank(b) || a.valor - b.valor;
    })[0] || null;
    const reasoning = [
      matched.length ? `Atende: ${matched.slice(0, 4).join("; ")}.` : "Poucos critérios do perfil batem com o cadastro deste imóvel.",
      unmatched.length ? `A confirmar: ${unmatched[0].charAt(0).toLowerCase()}${unmatched[0].slice(1)}.` : "",
    ].filter(Boolean).join(" ");
    return { property, percent, matched, unmatched, budgetStatus, price: bestComparable || fallbackPrice, reasoning };
  });

  // Dentro do orçamento primeiro, depois maior compatibilidade; desempate
  // por praia mais perto e menor preço comparável.
  const budgetRank = (s: string) => (s === "dentro" ? 0 : s === "acima" ? 2 : 1);
  const top = scored
    .sort((a, b) =>
      budgetRank(a.budgetStatus) - budgetRank(b.budgetStatus) ||
      b.percent - a.percent ||
      (a.property.distancia_praia ?? 99999) - (b.property.distancia_praia ?? 99999) ||
      (a.price?.valor ?? Number.MAX_SAFE_INTEGER) - (b.price?.valor ?? Number.MAX_SAFE_INTEGER))
    .slice(0, 10);

  const suggestions = top.map((item) => ({
    profile_id: id,
    property_id: item.property.id,
    compatibility_score: Math.max(0, Math.min(100, item.percent)),
    reasoning: item.reasoning.slice(0, 3000),
    matched_criteria: item.matched.slice(0, 20),
    unmatched_criteria: item.unmatched.slice(0, 20),
    model_name: "filtros",
    status: "sugerido",
    generated_at: new Date().toISOString(),
  }));

  try {
    const { error: deleteError } = await supabase.from("property_recommendations").delete().eq("profile_id", id).eq("status", "sugerido");
    if (deleteError) throw new Error("delete");
    const { data: saved, error: saveError } = await supabase.from("property_recommendations").insert(suggestions)
      .select("id,profile_id,property_id,compatibility_score,reasoning,matched_criteria,unmatched_criteria,model_name,status,generated_at");
    if (saveError) throw new Error("save");
    const byId = new Map(top.map((item) => [item.property.id, item]));
    const recommendations = (saved || []).map((item) => {
      const scoredItem = byId.get(item.property_id);
      const property = scoredItem?.property;
      return {
        ...item,
        budgetStatus: scoredItem?.budgetStatus ?? "a_confirmar",
        priceLabel: priceLabel(scoredItem?.price || null),
        property: property ? {
          codigo: property.codigo, titulo: property.titulo, bairro: property.bairro,
          cidade: property.cidade, dormitorios: property.dormitorios, suites: property.suites,
          capacidade: property.capacidade, distancia_praia: property.distancia_praia,
          piscina: property.piscina, churrasqueira: property.churrasqueira,
          area_gourmet: property.area_gourmet, servico_praia: property.servico_praia,
          url_origem: property.url_origem,
          cover: photoRows.find((photo) => photo.imovel_id === property.id && photo.capa)?.url
            || photoRows.find((photo) => photo.imovel_id === property.id)?.url || null,
        } : undefined,
      };
    });
    return NextResponse.json({ success: true, count: recommendations.length, technical_count: properties.length, recommendations });
  } catch (error) {
    console.error("BancoLead match por filtros falhou:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Não foi possível atualizar as recomendações agora. Tente de novo em instantes." }, { status: 502 });
  }
}
