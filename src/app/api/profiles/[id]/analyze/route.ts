import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/equipe";
import { priceLabel } from "@/lib/consulta";
import { matchProfile, topMatches, type MatchPrice, type MatchProperty, type MatchReservation } from "@/lib/match";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Match automático de um perfil (mesmo motor da tela, src/lib/match):
 * filtros determinísticos + calendário do BancoImob, sem IA. A tela já
 * calcula sozinha a cada abertura; esta rota existe para gravar as
 * sugestões em property_recommendations (quem lê a tabela continua
 * vendo o resultado atual). Indisponível no período não é gravado como
 * sugestão; aprovado/descartado são preservados e ficam fora.
 */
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
    .select("id,codigo,titulo,bairro,cidade,capacidade,dormitorios,suites,piscina,churrasqueira,area_gourmet,servico_praia,distancia_praia,url_origem,detalhes,precos_datas_atualizado_em")
    .eq("ativo", true)
    .limit(300);
  if (propertyError) return NextResponse.json({ error: "Não foi possível consultar o catálogo agora. Tente de novo em instantes." }, { status: 502 });
  const properties = (rawProperties || []) as MatchProperty[];
  if (!properties.length) {
    await supabase.from("property_recommendations").delete().eq("profile_id", id).eq("status", "sugerido");
    return NextResponse.json({ success: true, count: 0, technical_count: 0, message: "Nenhum imóvel ativo no catálogo agora.", recommendations: [] });
  }

  const ids = properties.map((property) => property.id);
  const [pricesRes, photosRes, reservationsRes, existingRes] = await Promise.all([
    supabase.from("mare_precos_imovel").select("imovel_id,tipo,nome_periodo,data_inicio,data_fim,valor,noites_minimas").in("imovel_id", ids),
    supabase.from("mare_fotos_imovel").select("imovel_id,url,capa,ordem").in("imovel_id", ids).order("capa", { ascending: false }).order("ordem").limit(600),
    profile.data_checkin && profile.data_checkout
      ? supabase.from("mare_reservas").select("imovel_id,data_inicio,data_fim,status")
          .in("imovel_id", ids).lt("data_inicio", profile.data_checkout).gt("data_fim", profile.data_checkin)
      : Promise.resolve({ data: [] as MatchReservation[], error: null }),
    supabase.from("property_recommendations").select("property_id,status").eq("profile_id", id),
  ]);
  const decided = new Set(((existingRes.data || []) as { property_id: string; status: string }[])
    .filter((row) => row.status === "aprovado" || row.status === "descartado")
    .map((row) => row.property_id));
  const photoRows = (photosRes.data || []) as { imovel_id: string; url: string; capa: boolean; ordem: number }[];

  const results = topMatches(matchProfile(
    profile, properties, (pricesRes.data || []) as MatchPrice[],
    reservationsRes.error ? null : (reservationsRes.data || []) as MatchReservation[],
    { decidedPropertyIds: decided },
  ));
  const suggestions = results
    .filter((result) => result.availability !== "indisponivel")
    .map((result) => ({
      profile_id: id,
      property_id: result.property.id,
      compatibility_score: Math.max(0, Math.min(100, result.percent)),
      reasoning: result.reasoning.slice(0, 3000),
      matched_criteria: result.matched.slice(0, 20),
      unmatched_criteria: result.unmatched.slice(0, 20),
      model_name: "automatico",
      status: "sugerido",
      generated_at: new Date().toISOString(),
    }));

  try {
    const { error: deleteError } = await supabase.from("property_recommendations").delete().eq("profile_id", id).eq("status", "sugerido");
    if (deleteError) throw new Error("delete");
    const { data: saved, error: saveError } = suggestions.length
      ? await supabase.from("property_recommendations").insert(suggestions)
          .select("id,profile_id,property_id,compatibility_score,reasoning,matched_criteria,unmatched_criteria,model_name,status,generated_at")
      : { data: [], error: null };
    if (saveError) throw new Error("save");
    const byId = new Map(results.map((result) => [result.property.id, result]));
    const recommendations = (saved || []).map((item) => {
      const result = byId.get(item.property_id);
      const property = result?.property;
      return {
        ...item,
        budgetStatus: result?.budgetStatus ?? "a_confirmar",
        availability: result?.availability ?? "a_confirmar",
        priceLabel: priceLabel(result?.price || null),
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
    console.error("BancoLead match automático falhou:", error instanceof Error ? error.message : "unknown");
    return NextResponse.json({ error: "Não foi possível atualizar as recomendações agora. Tente de novo em instantes." }, { status: 502 });
  }
}
