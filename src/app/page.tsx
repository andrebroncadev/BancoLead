import { redirect } from "next/navigation";
import Link from "next/link";
import dynamic from "next/dynamic";
/* Treino só carrega na aba Treino (lazy): fora do bundle inicial de Leads.
 * Enquanto o chunk vem, skeleton no formato do formulário. */
const AiTraining = dynamic(
  () => import("@/components/ai-training").then((m) => m.AiTraining),
  { loading: () => (
    /* Skeleton espelhado do formulário real: mesmos rótulos, alturas
     * de campo (input, textareas de 6/6/3 linhas), regras fixas,
     * botão e seção de teste — sem pulo quando o Treino entra. */
    <div className="ia-training" aria-busy="true" aria-label="Carregando treino">
      <div className="lead-form-grid ia-form" aria-hidden="true">
        <span className="wide skel-field-wrap"><span className="skeleton skel-line skel-w-label" /><span className="skeleton skel-input" /></span>
        <span className="wide skel-field-wrap"><span className="skeleton skel-line skel-w-label" /><span className="skeleton skel-textarea-6" /></span>
        <span className="wide skel-field-wrap"><span className="skeleton skel-line skel-w-label" /><span className="skeleton skel-textarea-6" /></span>
        <span className="wide skel-field-wrap"><span className="skeleton skel-line skel-w-label" /><span className="skeleton skel-textarea-3" /></span>
      </div>
      <div className="ia-fixed-rules skel-fixed-rules" aria-hidden="true">
        <span className="skeleton skel-line" /><span className="skeleton skel-line" /><span className="skeleton skel-line skel-w-sub" />
      </div>
      <div className="lead-form-actions" aria-hidden="true"><span className="skeleton skel-action-btn" /></div>
      <section className="ia-test" aria-hidden="true">
        <span className="skeleton skel-line skel-w-test-title" />
        <span className="skeleton skel-line skel-test-p" />
        <span className="skeleton skel-line skel-test-p skel-w-sub" />
        <span className="skel-field-wrap skel-test-field"><span className="skeleton skel-line skel-w-label" /><span className="skeleton skel-textarea-3" /></span>
        <div className="lead-form-actions"><span className="skeleton skel-action-btn" /></div>
      </section>
    </div>
  ) },
);
import { LeadForm } from "@/components/lead-form";
import { BotChat } from "@/components/bot-chat";
import { DashboardComercial } from "@/components/dashboard-comercial";
import { TenantWorkspace } from "@/components/tenant-workspace";
import { Atribuicao } from "@/components/atribuicao";
import { PedidosAcesso } from "@/components/pedidos-acesso";
import { signOut } from "@/app/actions";
import { Pendencias } from "@/components/pendencias";
import { Bell, type Notificacao } from "@/components/notificacoes";
import { LlmTrend, type LlmMetric } from "@/components/llm-trend";
import { BottomNav } from "@/components/bottom-nav";
import { AppearanceSettings } from "@/components/appearance-settings";
import { OfflineShell } from "@/components/offline-shell";
import { TermsGate } from "@/components/terms-gate";
import { termosAceitos } from "@/lib/termos";
import { ElasticRoot } from "@/components/elastic";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { countQualifiedFields, missingQualification, priceLabel, sortForConsultation } from "@/lib/consulta";
import { ANDRE_ADMIN_ID, isAdminEmail, isTeamEmail, ownerLabelFromEmail, parseIaTreino } from "@/lib/equipe";
import { ensureWorkspaceId } from "@/lib/workspace";
import { normalizeDadosContratuais } from "@/lib/dados-contratuais";
import { matchProfile, topMatches, type Availability, type MatchPrice, type MatchProperty, type MatchReservation } from "@/lib/match";

type Lead = { id: string; name: string; phone: string | null; email: string | null; title: string | null; notes: string | null; source: string | null; created_at: string | null; created_by: string | null; ultima_mensagem_enviada_em: string | null; ultima_mensagem_status: string | null; dados_contratuais: unknown };
type WhatsappMessage = { role: string; message: string };
type WhatsappInfo = {
  conversationKey: string | null; phone: string | null; atualizadoEm: string | null;
  nomeConfirmado: boolean | null; orcamentoTipo: "diaria" | "total" | "pacote" | null;
  orcamentoValor: number | null; adultos: number | null; criancas: number | null;
  pet: boolean | null; acessibilidade: boolean | null; ultimasMensagens: WhatsappMessage[];
};
type AvisoQualificado = { texto: string; imovel: string | null; em: string | null };
type Profile = {
  id: string; lead_id: string; modalidade: string; localizacoes: string[]; status: string;
  hospedes: number | null; data_checkin: string | null; data_checkout: string | null;
  orcamento_min: number | null; orcamento_max: number | null; dormitorios_min: number | null; suites_min: number | null;
  distancia_praia_max_m: number | null; comodidades: Record<string, boolean> | null; observacoes: string | null;
  regras: unknown; updated_at: string | null; resultado_finalizacao: string | null; resultado_finalizacao_at: string | null;
};
type Recommendation = {
  id: string; profile_id: string; property_id: string; compatibility_score: number;
  reasoning: string; matched_criteria: string[]; unmatched_criteria: string[];
  model_name: string; status: string; generated_at: string;
  budgetStatus?: BudgetStatus;
  availability?: Availability;
  priceLabel?: string | null;
  property?: {
    codigo: string | null; titulo: string; bairro: string | null; cidade: string;
    dormitorios: number; suites: number; capacidade: number; distancia_praia: number | null;
    piscina: boolean; churrasqueira: boolean; area_gourmet: boolean; servico_praia: boolean;
    url_origem: string | null; cover: string | null;
  };
};
type Property = {
  id: string; codigo: string | null; titulo: string; bairro: string | null; cidade: string;
  dormitorios: number; suites: number; capacidade: number; distancia_praia: number | null;
  piscina: boolean; churrasqueira: boolean; area_gourmet: boolean; servico_praia: boolean; url_origem: string | null;
};
type PriceRow = { imovel_id: string; tipo: string; valor: number; data_inicio: string | null; data_fim: string | null };
type BudgetStatus = "dentro" | "acima" | "a_confirmar";

const asString = (value: unknown) => typeof value === "string" && value.trim() ? value : null;
const asNumber = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;
const asBoolean = (value: unknown) => typeof value === "boolean" ? value : null;

/** Extrai a qualificação do WhatsApp de `lead_search_profiles.regras`. Tolerante a regras null/{} ou em formato inesperado. */
/** Aviso do bot quando o cliente qualifica para um imóvel (regras.aviso_qualificado). */
function parseAviso(regras: unknown): AvisoQualificado | undefined {
  if (!regras || typeof regras !== "object") return undefined;
  const aviso = (regras as Record<string, unknown>).aviso_qualificado;
  if (!aviso || typeof aviso !== "object") return undefined;
  const a = aviso as Record<string, unknown>;
  const texto = asString(a.texto);
  if (!texto) return undefined;
  return { texto, imovel: asString(a.imovel), em: asString(a.em) };
}


/** Promessas que o bot fez ao lead e o corretor precisa cumprir (regras.promessas). */
function parsePromessas(regras: unknown): { texto: string; em: string | null }[] | undefined {
  if (!regras || typeof regras !== "object") return undefined;
  const raw = (regras as Record<string, unknown>).promessas;
  if (!Array.isArray(raw)) return undefined;
  const list = raw.filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && x.feita !== true)
    .map((x) => ({ texto: asString(x.texto) || "", em: asString(x.em) })).filter((x) => x.texto);
  return list.length ? list : undefined;
}

/** "A qualificar" dispensado na mão (regras.qualificar_dispensado):
 * some da lista até faltar algo novo além do que foi dispensado. */
function parseQualifyDismissed(regras: unknown): string[] | null {
  if (!regras || typeof regras !== "object") return null;
  const raw = (regras as Record<string, unknown>).qualificar_dispensado;
  if (!raw || typeof raw !== "object") return null;
  const missing = (raw as Record<string, unknown>).missing;
  return Array.isArray(missing) ? missing.filter((x): x is string => typeof x === "string") : [];
}

/** Vínculo com a pessoa de Acessos do BancoImob (regras.acesso_vinculo). */
function parseAcessoVinculo(regras: unknown): { acessos: number; imoveis: number } | undefined {
  if (!regras || typeof regras !== "object") return undefined;
  const vinculo = (regras as Record<string, unknown>).acesso_vinculo;
  if (!vinculo || typeof vinculo !== "object") return undefined;
  const v = vinculo as Record<string, unknown>;
  return { acessos: asNumber(v.acessos) ?? 0, imoveis: asNumber(v.imoveis) ?? 0 };
}

function parseWhatsappRules(regras: unknown): WhatsappInfo | undefined {
  if (!regras || typeof regras !== "object") return undefined;
  const r = regras as Record<string, unknown>;
  const isWhatsapp = r.origem === "whatsapp" || asString(r.whatsapp_conversation_key) != null || asString(r.whatsapp_phone) != null;
  if (!isWhatsapp) return undefined;
  const tipoRaw = asString(r.orcamento_tipo);
  const orcamentoTipo: WhatsappInfo["orcamentoTipo"] = tipoRaw === "diaria" || tipoRaw === "total" || tipoRaw === "pacote" ? tipoRaw : null;
  const rawMessages = Array.isArray(r.whatsapp_ultimas_mensagens) ? r.whatsapp_ultimas_mensagens : [];
  const ultimasMensagens: WhatsappMessage[] = rawMessages
    .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
    .map((item) => ({ role: asString(item.role) || "cliente", message: asString(item.message) || "" }))
    .filter((item) => item.message.length > 0);
  return {
    conversationKey: asString(r.whatsapp_conversation_key),
    phone: asString(r.whatsapp_phone),
    atualizadoEm: asString(r.whatsapp_atualizado_em),
    nomeConfirmado: asBoolean(r.nome_confirmado),
    orcamentoTipo,
    orcamentoValor: asNumber(r.orcamento_valor),
    adultos: asNumber(r.adultos),
    criancas: asNumber(r.criancas),
    pet: asBoolean(r.pet),
    acessibilidade: asBoolean(r.acessibilidade),
    ultimasMensagens,
  };
}

/** O preço cobre o período do perfil? Sem datas no perfil, qualquer preço do tipo certo serve. Sem datas no preço, não dá para confirmar a cobertura. */
function coversPeriod(price: PriceRow, checkin: string | null, checkout: string | null): boolean {
  if (!checkin && !checkout) return true;
  if (!price.data_inicio || !price.data_fim) return false;
  if (checkin && price.data_inicio > checkin) return false;
  if (checkout && price.data_fim < checkout) return false;
  return true;
}

/**
 * Compara SOMENTE preço comparável ao período e à unidade do orçamento:
 * - orcamento_tipo='diaria' → compara a diária cadastrada com orcamento_valor.
 * - orcamento_tipo='total'/'pacote' → compara o preço tipo pacote/total que cobre o período com orcamento_valor.
 * - Sem tipo (lead manual/antigo) e com orcamento_max → trata orcamento_max como total.
 * Sem preço comparável ou sem orçamento, retorna 'a_confirmar' — nunca 'acima' sem base.
 */
function budgetAssessmentFor(
  profile: Profile,
  whatsapp: WhatsappInfo | undefined,
  prices: PriceRow[],
): { status: BudgetStatus; price: PriceRow | null } {
  const tipo = whatsapp?.orcamentoTipo ?? (profile.orcamento_max != null ? "total" : null);
  const valor = whatsapp?.orcamentoValor ?? profile.orcamento_max;
  const comparable = tipo
    ? prices
        .filter((price) => (tipo === "diaria" ? price.tipo === "diaria" : price.tipo === "pacote" || price.tipo === "total"))
        .filter((price) => coversPeriod(price, profile.data_checkin, profile.data_checkout))
        .sort((a, b) => a.valor - b.valor)
    : [];
  if (comparable.length && valor != null) {
    return { status: comparable[0].valor <= valor ? "dentro" : "acima", price: comparable[0] };
  }
  // Sem preço comparável ao orçamento: status fica "a confirmar", mas o card
  // ainda mostra o preço que existe no catálogo (diária primeiro), com o tipo.
  const fallback = [...prices].sort((a, b) => {
    const rank = (price: PriceRow) => (price.tipo === "diaria" ? 0 : 1);
    return rank(a) - rank(b) || a.valor - b.valor;
  })[0] || null;
  return { status: "a_confirmar", price: comparable[0] || fallback };
}

/** Mapa created_by -> {email,nome} pela ponte do BancoImob (só admin).
 * Se a ponte falhar, a página segue com rótulos genéricos. */
async function ownerInfoById(
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>,
  ids: string[],
): Promise<Map<string, { email: string | null; nome: string | null }>> {
  const map = new Map<string, { email: string | null; nome: string | null }>();
  const unique = [...new Set(ids.filter(Boolean))].slice(0, 50);
  if (!unique.length) return map;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return map;
    const response = await fetch(
      "https://bancoimob-bronca.vercel.app/api/whatsapp-control?action=owners&ids=" + unique.join(","),
      { headers: { Authorization: "Bearer " + session.access_token }, cache: "no-store" },
    );
    if (!response.ok) return map;
    const data = (await response.json().catch(() => ({}))) as { owners?: Record<string, { email?: unknown; nome?: unknown }> };
    for (const [id, info] of Object.entries(data.owners || {})) {
      map.set(id, {
        email: typeof info?.email === "string" ? info.email : null,
        nome: typeof info?.nome === "string" ? info.nome : null,
      });
    }
  } catch { /* ponte indisponível: rótulos genéricos */ }
  return map;
}

/** Busca TODAS as linhas (paginando), para o download offline conter
 * todos os leads visíveis da conta — limite fixo truncava em silêncio.
 * Erro no meio devolve o que veio + error=true: a tela mostra o que
 * tem, mas o snapshot offline não finge conjunto completo. */
async function fetchAllRows<T>(
  query: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>,
): Promise<{ rows: T[]; error: boolean }> {
  const pageSize = 500;
  const rows: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await query(from, from + pageSize - 1);
    if (error) return { rows, error: true };
    const batch = data || [];
    rows.push(...batch);
    if (batch.length < pageSize) return { rows, error: false };
    if (rows.length >= 10000) return { rows, error: true };
  }
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ view?: string; sso?: string; lead?: string }> }) {
  const requestedView = (await searchParams).view;
  /* Rotas antigas caem no lugar novo: pendencias virou Dashboard,
   * finalizados virou filtro na aba Leads (Andre 28/12/2026). */
  const rawView = requestedView === "configuracoes" ? "configuracoes" : requestedView === "bot" ? "bot" : requestedView === "minha-ia" ? "minha-ia" : requestedView === "dashboard" || requestedView === "pendencias" || requestedView === "revisao" ? "dashboard" : requestedView === "atribuir" ? "atribuir" : requestedView === "pedidos" ? "pedidos" : "leads";
  const initialShowFinished = requestedView === "finalizados";
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) { const sso = (await searchParams).sso; redirect(sso ? "/login?sso=" + encodeURIComponent(sso) : "/login"); }
  const isAdmin = isAdminEmail(user.email);
  const view = (rawView === "atribuir" || rawView === "minha-ia" || rawView === "pedidos") && !isAdmin ? "leads" : rawView;
  const termsAccepted = termosAceitos(user.user_metadata?.termos_aceite);
  // Mesma foto de perfil do BancoImob: mare_broker_profiles.photo_url.
  const metadataPhoto = [user.user_metadata?.avatar_url, user.user_metadata?.photo_url, user.user_metadata?.picture]
    .find((value): value is string => typeof value === "string" && /^https?:\/\//i.test(value)) || null;
  let userPhoto: string | null = metadataPhoto;
  try {
    const { data: brokerProfile } = await supabase.from("mare_broker_profiles").select("photo_url").eq("user_id", user.id).maybeSingle();
    const stored = (brokerProfile as { photo_url?: string | null } | null)?.photo_url;
    if (stored && /^https?:\/\//i.test(stored)) userPhoto = stored;
  } catch { /* mantém a foto disponível nos dados do perfil */ }

  /* Trava de acesso antes de qualquer tela (inclusive Perfil): conta
   * fora da equipe e sem membership vira pedido e fica aguardando
   * aprovação, sem ver lead, catálogo nem perfil. */
  const { workspaceId } = await ensureWorkspaceId(supabase, user).catch(() => ({ workspaceId: undefined }));
  if (!isTeamEmail(user.email) && !workspaceId) {
    const { data: statusPedido } = await supabase.rpc("bronca_pedir_acesso", { p_app: "bancolead" });
    const titulo = statusPedido === "recusado" ? "Acesso não aprovado"
      : statusPedido === "desativado" || statusPedido === "equipe" ? "Conta sem acesso ao BancoLead"
      : "Aguardando aprovação";
    return (
      <main className="layout"><section className="main"><div className="content">
        <div className="empty"><strong>{titulo}</strong>
        <span>{user.email || ""}</span>
        <Link className="btn ghost empty-action" href="/?view=aguardando">Tentar de novo</Link>
        <form action={signOut}><button type="submit" className="btn ghost empty-action">Sair</button></form></div>
      </div></section></main>
    );
  }
  if (view === "pedidos") {
    return <main className="layout">
      <section className="main"><div className="content">
        <div className="topbar"><Link className="logo" href="/"><span className="logo-mark" aria-hidden="true">≈</span><span><b>BancoLead</b><small>LOCAÇÃO DE TEMPORADA</small></span></Link><Bell hrefOnly /></div>
        <div className="heading"><div><h1>Pedidos de acesso</h1></div></div>
        <PedidosAcesso />
      </div></section>
      <BottomNav view={view} userEmail={user.email || ""} userPhoto={userPhoto} fallbackPhoto={metadataPhoto} accountId={user.id} />
      <TermsGate accountId={user.id} accepted={termsAccepted} />
    </main>;
  }
  if (view === "configuracoes") {
    return <main className="layout">
      <section className="main"><div className="content">
        <div className="topbar"><Link className="logo" href="/"><span className="logo-mark" aria-hidden="true">≈</span><span><b>BancoLead</b><small>LOCAÇÃO DE TEMPORADA</small></span></Link><Bell hrefOnly /></div>
        <div className="heading"><div><h1>Perfil</h1></div></div>
        <AppearanceSettings email={user.email || ""} photo={userPhoto} fallbackPhoto={metadataPhoto} accountId={user.id} isAdmin={isAdmin} />
      </div></section>
      <BottomNav view={view} userEmail={user.email || ""} userPhoto={userPhoto} fallbackPhoto={metadataPhoto} accountId={user.id} />
      <TermsGate accountId={user.id} accepted={termsAccepted} />
    </main>;
  }
  /* Treino não usa leads, catálogo nem match: abre direto (antes
   * esperava a fila inteira à toa — era a navegação lenta). */
  if (view === "minha-ia") {
    /* Tendência da semana com o que o banco já guarda. */
    const [llmLeads, llmProfiles] = await Promise.all([
      fetchAllRows<{ id: string; ultima_mensagem_enviada_em: string | null; ultima_mensagem_status: string | null }>(
        (from, to) => supabase.from("bancolead_leads").select("id,ultima_mensagem_enviada_em,ultima_mensagem_status").order("id").range(from, to)),
      fetchAllRows<{ lead_id: string; regras: unknown; resultado_finalizacao: string | null; resultado_finalizacao_at: string | null }>(
        (from, to) => supabase.from("lead_search_profiles").select("lead_id,regras,resultado_finalizacao,resultado_finalizacao_at").eq("modalidade", "temporada").order("id").range(from, to)),
    ]);
    const agora = Date.now(), SEMANA = 7 * 86400000;
    const bucket = (v: string | null) => {
      if (!v) return -1;
      const age = agora - new Date(v).getTime();
      return age >= 0 && age < SEMANA ? 0 : age >= SEMANA && age < 2 * SEMANA ? 1 : -1;
    };
    const waAtualizado = new Map<string, string>();
    let promessasAbertas = 0;
    const cumpridas = [0, 0];
    const semResposta = [0, 0];
    for (const prof of llmProfiles.rows) {
      const r = prof.regras && typeof prof.regras === "object" ? prof.regras as Record<string, unknown> : {};
      const wa = asString(r.whatsapp_atualizado_em);
      if (wa) waAtualizado.set(prof.lead_id, wa);
      const promessas = Array.isArray(r.promessas) ? r.promessas : [];
      for (const pr of promessas) {
        if (!pr || typeof pr !== "object") continue;
        const item = pr as Record<string, unknown>;
        if (item.feita === true) { const b = bucket(asString(item.em)); if (b >= 0) cumpridas[b]++; }
        else promessasAbertas++;
      }
      if (prof.resultado_finalizacao === "sem_resposta") {
        const b = bucket(prof.resultado_finalizacao_at); if (b >= 0) semResposta[b]++;
      }
    }
    const botRespondeu = [0, 0], botRetorno = [0, 0];
    for (const lead of llmLeads.rows) {
      if (lead.ultima_mensagem_status !== "bot") continue;
      const b = bucket(lead.ultima_mensagem_enviada_em);
      if (b < 0) continue;
      botRespondeu[b]++;
      const wa = waAtualizado.get(lead.id);
      if (wa && lead.ultima_mensagem_enviada_em && wa > lead.ultima_mensagem_enviada_em) botRetorno[b]++;
    }
    const llmMetrics: LlmMetric[] = [
      { label: "Lead voltou depois do bot", atual: botRetorno[0], anterior: botRetorno[1],
        detail: `bot respondeu ${botRespondeu[0]} nesta semana, ${botRespondeu[1]} na anterior` },
      { label: "Promessas cumpridas", atual: cumpridas[0], anterior: cumpridas[1],
        detail: `${promessasAbertas} promessa${promessasAbertas === 1 ? "" : "s"} ainda aberta${promessasAbertas === 1 ? "" : "s"}` },
      { label: "Finalizados sem resposta", atual: semResposta[0], anterior: semResposta[1], invert: true },
    ];
    return (
      <main className="layout">
        <section className="main"><div className="content" data-elastic-content>
          <div className="topbar"><Link className="logo" href="/"><span className="logo-mark" aria-hidden="true">≈</span><span><b>BancoLead</b><small>LOCAÇÃO DE TEMPORADA</small></span></Link><Bell hrefOnly /></div>
          <div className="heading"><div><h1>LLM</h1></div></div>
          <div className="view-enter" key={view}>
            <section id="minha-ia"><LlmTrend metrics={llmMetrics} /><AiTraining initial={parseIaTreino(user.user_metadata?.ia_treino)} accountLabel={user.email || "sua conta"} /></section>
          </div>
        </div></section>
        <LeadForm /><ElasticRoot refreshable={false} />
        <BottomNav view={view} userEmail={user.email || ""} userPhoto={userPhoto} fallbackPhoto={metadataPhoto} accountId={user.id} />
        <OfflineShell accountId={user.id} snapshotLeads={[]} snapshotRecommendations={[]} snapshotComplete={false} snapshotSkip />
        <TermsGate accountId={user.id} accepted={termsAccepted} />
      </main>
    );
  }

  /* Catálogo começa a buscar já, em paralelo com leads/perfis (não
   * depende deles) — só nas telas que mostram match. Dashboard e
   * Pendências não pagam catálogo/preços/fotos/reservas. */
  const needsMatch = view === "leads" || view === "bot";
  const catalogPromise = needsMatch
    ? fetchAllRows<MatchProperty>((from, to) => supabase.from("mare_imoveis")
      .select("id,codigo,titulo,bairro,cidade,dormitorios,suites,capacidade,distancia_praia,piscina,churrasqueira,area_gourmet,servico_praia,url_origem,detalhes,precos_datas_atualizado_em")
      .eq("ativo", true).order("titulo").order("id").range(from, to))
    : Promise.resolve({ rows: [] as MatchProperty[], error: false });

  const [leadsResult, profilesResult] = await Promise.all([
    fetchAllRows<Lead>((from, to) => supabase.from("bancolead_leads").select("id,name,phone,email,title,notes,source,created_at,created_by,ultima_mensagem_enviada_em,ultima_mensagem_status,dados_contratuais").order("created_at", { ascending: false }).order("id").range(from, to)),
    fetchAllRows<Profile>((from, to) => supabase.from("lead_search_profiles").select("id,lead_id,modalidade,localizacoes,status,hospedes,data_checkin,data_checkout,orcamento_min,orcamento_max,dormitorios_min,suites_min,distancia_praia_max_m,comodidades,observacoes,regras,updated_at,resultado_finalizacao,resultado_finalizacao_at").eq("modalidade", "temporada").order("updated_at", { ascending: false }).order("id").range(from, to)),
  ]);
  const profilesError = profilesResult.error;

  // Cada corretor vê só os próprios clientes (dono = created_by); o admin vê tudo.
  const allLeads = leadsResult.rows;
  const leads = isAdmin ? allLeads : allLeads.filter((lead) => lead.created_by === user.id);
  const visibleLeadIds = new Set(leads.map((lead) => lead.id));
  const profiles = profilesResult.rows.filter((profile) => visibleLeadIds.has(profile.lead_id));
  // Selo do dono só na visão admin ("Cliente do André" / "Cliente da
  // Érica"). Admin e André corretor são a mesma pessoa: os dois "do André".
  const ownerInfoPromise = isAdmin ? ownerInfoById(supabase, leads.map((lead) => lead.created_by || "")) : Promise.resolve(new Map<string, { email: string | null; nome: string | null }>());
  const ownerLabelFor = (lead: Lead): string | null => {
    if (!isAdmin) return null;
    if (!lead.created_by) return "sem dono";
    if (lead.created_by === user.id) return "do André";
    if (lead.created_by === ANDRE_ADMIN_ID) return "do André";
    const info = ownerInfo.get(lead.created_by);
    return info ? ownerLabelFromEmail(info.email, info.nome) : "de outro corretor";
  };
  const ownerInfo = await ownerInfoPromise;
  const profileByLead = new Map<string, Profile>();
  profiles.forEach((profile) => { if (!profileByLead.has(profile.lead_id)) profileByLead.set(profile.lead_id, profile); });
  const whatsappByProfileId = new Map<string, WhatsappInfo>();
  profiles.forEach((profile) => {
    const whatsapp = parseWhatsappRules(profile.regras);
    if (whatsapp) whatsappByProfileId.set(profile.id, whatsapp);
  });
  // Consulta: todo lead aparece (mesmo se o robô ainda não gerou o perfil),
  // mais recente/qualificado primeiro — última atividade da conversa/perfil.
  const tenants = sortForConsultation(leads.map((lead) => {
    const profile = profileByLead.get(lead.id);
    const whatsapp = profile ? whatsappByProfileId.get(profile.id) : undefined;
    const lastActivityAt = whatsapp?.atualizadoEm || profile?.updated_at || lead.created_at;
    return {
      id: lead.id, name: lead.name, phone: lead.phone || whatsapp?.phone || null, email: lead.email, title: lead.title, notes: lead.notes,
      dadosContratuais: normalizeDadosContratuais(lead.dados_contratuais),
      source: lead.source, createdAt: lead.created_at, ownerLabel: ownerLabelFor(lead),
      atribuido: !!(profile?.regras && typeof profile.regras === "object" && (profile.regras as Record<string, unknown>).atribuido === true),
      people: (() => {
        const rules = profile?.regras;
        if (!rules || typeof rules !== "object") return undefined;
        const r = rules as Record<string, unknown>;
        const adultos = asNumber(r.adultos), criancas = asNumber(r.criancas);
        return adultos != null && criancas != null ? { adultos, criancas } : undefined;
      })(),
      profileId: profile?.id || "", locations: profile?.localizacoes || [], guests: profile?.hospedes ?? null,
      checkin: profile?.data_checkin ?? null, checkout: profile?.data_checkout ?? null, budget: profile?.orcamento_max ?? null,
      budgetMin: profile?.orcamento_min ?? null, bedrooms: profile?.dormitorios_min ?? null, suites: profile?.suites_min ?? null,
      beachDistance: profile?.distancia_praia_max_m ?? null,
      amenities: profile?.comodidades || {}, preferences: profile?.observacoes ?? null,
      whatsapp,
      aviso: parseAviso(profile?.regras),
      promessas: parsePromessas(profile?.regras),
      qualifyDismissed: parseQualifyDismissed(profile?.regras),
      acessoVinculo: parseAcessoVinculo(profile?.regras),
      updatedAt: profile?.updated_at ?? null,
      lastMessageSentAt: lead.ultima_mensagem_enviada_em ?? null,
      lastMessageStatus: lead.ultima_mensagem_status ?? null,
      finishReason: profile?.resultado_finalizacao ?? null,
      finalizedAt: profile?.resultado_finalizacao_at ?? null,
      lastActivityAt,
      finished: profile?.status === "finalizado",
      missingInfo: missingQualification({
        checkin: profile?.data_checkin ?? null, checkout: profile?.data_checkout ?? null,
        guests: profile?.hospedes ?? (whatsapp?.adultos != null ? whatsapp.adultos + (whatsapp.criancas || 0) : null),
        budgetValor: whatsapp?.orcamentoValor ?? profile?.orcamento_max ?? null,
      }),
      qualifiedFields: countQualifiedFields({
        checkin: profile?.data_checkin ?? null, checkout: profile?.data_checkout ?? null,
        guests: profile?.hospedes ?? null,
        budgetValor: whatsapp?.orcamentoValor ?? profile?.orcamento_max ?? null,
        locations: profile?.localizacoes || [], bedrooms: profile?.dormitorios_min ?? null,
      }),
    };
  }));

  const visibleTenants = tenants;
  const profileIds = profiles.map((profile) => profile.id);
  /* Match automático, calculado na hora a cada abertura/atualização:
   * perfil de cada lead × catálogo ativo × preços × calendário do
   * BancoImob. Ninguém precisa pedir para atualizar — mudou perfil,
   * preço ou bloqueio, já reflete; reserva antiga que passou não
   * bloqueia período futuro. As recomendações gravadas só servem para
   * respeitar decisão já tomada (aprovado/descartado) e de reserva se
   * o catálogo não puder ser lido agora. */
  const [recommendationsResult, catalogResult] = await Promise.all([
    needsMatch && profileIds.length
      ? fetchAllRows<Recommendation>((from, to) => supabase.from("property_recommendations")
        .select("id,profile_id,property_id,compatibility_score,reasoning,matched_criteria,unmatched_criteria,model_name,status,generated_at")
        .in("profile_id", profileIds).order("generated_at", { ascending: false }).order("id").range(from, to))
      : Promise.resolve({ rows: [] as Recommendation[], error: false }),
    catalogPromise,
  ]);
  const storedRecommendations = recommendationsResult.rows;
  const catalog = catalogResult.rows;
  const catalogIds = catalog.map((property) => property.id);
  const checkins = profiles.map((profile) => profile.data_checkin).filter(Boolean) as string[];
  const checkouts = profiles.map((profile) => profile.data_checkout).filter(Boolean) as string[];
  const earliestCheckin = checkins.length ? checkins.sort()[0] : null;
  const latestCheckout = checkouts.length ? checkouts.sort()[checkouts.length - 1] : null;
  const [pricesResult, photosResult, reservationsResult] = catalogIds.length ? await Promise.all([
    fetchAllRows<MatchPrice>((from, to) => supabase.from("mare_precos_imovel")
      .select("imovel_id,tipo,nome_periodo,data_inicio,data_fim,valor,noites_minimas")
      .in("imovel_id", catalogIds).order("imovel_id").range(from, to)),
    fetchAllRows<{ imovel_id: string; url: string; capa: boolean; ordem: number }>((from, to) => supabase.from("mare_fotos_imovel")
      .select("imovel_id,url,capa,ordem").in("imovel_id", catalogIds)
      .order("capa", { ascending: false }).order("ordem").order("imovel_id").range(from, to)),
    earliestCheckin && latestCheckout
      ? fetchAllRows<MatchReservation>((from, to) => supabase.from("mare_reservas")
        .select("imovel_id,data_inicio,data_fim,status")
        .in("imovel_id", catalogIds).lt("data_inicio", latestCheckout).gt("data_fim", earliestCheckin)
        .order("data_inicio").order("imovel_id").range(from, to))
      : Promise.resolve({ rows: [] as MatchReservation[], error: false }),
  ]) : [
    { rows: [] as MatchPrice[], error: false },
    { rows: [] as { imovel_id: string; url: string; capa: boolean; ordem: number }[], error: false },
    { rows: [] as MatchReservation[], error: false },
  ];
  /* Conjunto completo para o download offline: só é completo se leads,
   * perfis, catálogo e calendário vieram inteiros do servidor. */
  const snapshotComplete = needsMatch && !leadsResult.error && !profilesResult.error
    && !catalogResult.error && !reservationsResult.error;
  const coverByProperty = new Map<string, string>();
  photosResult.rows.forEach((photo) => {
    if (!coverByProperty.has(photo.imovel_id)) coverByProperty.set(photo.imovel_id, photo.url);
  });
  const decidedByProfile = new Map<string, Set<string>>();
  storedRecommendations.forEach((item) => {
    if (item.status !== "aprovado" && item.status !== "descartado") return;
    const set = decidedByProfile.get(item.profile_id) || new Set<string>();
    set.add(item.property_id);
    decidedByProfile.set(item.profile_id, set);
  });
  const generatedAt = new Date().toISOString();
  const liveRecommendationViews: Recommendation[] = catalog.length && !catalogResult.error
    ? profiles.flatMap((profile) => topMatches(matchProfile(
        profile, catalog, pricesResult.rows,
        reservationsResult.error ? null : reservationsResult.rows,
        { decidedPropertyIds: decidedByProfile.get(profile.id) },
      )).map((result) => ({
        id: `${profile.id}:${result.property.id}`,
        profile_id: profile.id,
        property_id: result.property.id,
        compatibility_score: result.percent,
        reasoning: result.reasoning,
        matched_criteria: result.matched,
        unmatched_criteria: result.unmatched,
        model_name: "automatico",
        status: "sugerido",
        generated_at: generatedAt,
        budgetStatus: result.budgetStatus,
        availability: result.availability,
        priceLabel: priceLabel(result.price),
        property: { ...result.property, cover: coverByProperty.get(result.property.id) || null },
      })))
    : [];
  /* Catálogo ilegível agora: valem as recomendações gravadas, com o
   * preço conferido na hora (comportamento anterior). */
  let recommendationViews = liveRecommendationViews;
  if (!recommendationViews.length && storedRecommendations.length) {
    const stored = storedRecommendations.filter((item) => item.status !== "descartado");
    const propertyIds = [...new Set(stored.map((item) => item.property_id).filter(Boolean))];
    const [{ data: rawProperties }, { data: rawPhotos }, { data: rawPrices }] = propertyIds.length ? await Promise.all([
      supabase.from("mare_imoveis").select("id,codigo,titulo,bairro,cidade,dormitorios,suites,capacidade,distancia_praia,piscina,churrasqueira,area_gourmet,servico_praia,url_origem").in("id", propertyIds),
      supabase.from("mare_fotos_imovel").select("imovel_id,url,capa,ordem").in("imovel_id", propertyIds).order("capa", { ascending: false }).order("ordem"),
      supabase.from("mare_precos_imovel").select("imovel_id,tipo,valor,data_inicio,data_fim").in("imovel_id", propertyIds),
    ]) : [{ data: [] }, { data: [] }, { data: [] }];
    const propertyById = new Map(((rawProperties || []) as Property[]).map((property) => [property.id, property]));
    const photos = (rawPhotos || []) as { imovel_id: string; url: string; capa: boolean; ordem: number }[];
    const pricesByProperty = new Map<string, PriceRow[]>();
    ((rawPrices || []) as PriceRow[]).forEach((price) => {
      const list = pricesByProperty.get(price.imovel_id) || [];
      list.push(price);
      pricesByProperty.set(price.imovel_id, list);
    });
    const profileById = new Map(profiles.map((profile) => [profile.id, profile]));
    recommendationViews = stored.map((item) => {
      const property = propertyById.get(item.property_id);
      const cover = photos.find((photo) => photo.imovel_id === item.property_id && photo.capa)?.url || photos.find((photo) => photo.imovel_id === item.property_id)?.url || null;
      const profile = profileById.get(item.profile_id);
      const assessment = profile
        ? budgetAssessmentFor(profile, whatsappByProfileId.get(profile.id), pricesByProperty.get(item.property_id) || [])
        : { status: "a_confirmar" as BudgetStatus, price: null };
      return { ...item, budgetStatus: assessment.status, availability: "a_confirmar" as Availability, priceLabel: priceLabel(assessment.price), property: property ? { ...property, cover } : undefined };
    });
  }
  const recommendedCount = recommendationViews.filter((item) => item.availability !== "indisponivel").length;

  const manualPendencias = true
    ? ((await supabase.from("bancolead_pendencias")
        .select("id,texto,lead_id,created_at,created_by")
        .eq("status", "aberta").order("created_at", { ascending: false }).limit(200)).data || [])
        .filter((row) => isAdmin || row.created_by === user.id)
        .map((row) => ({
          id: row.id as string, texto: row.texto as string,
          leadId: (row.lead_id as string | null) || null,
          leadName: leads.find((l) => l.id === row.lead_id)?.name || null,
          em: row.created_at as string,
        }))
    : [];

  /* Sino: o que pede ação, tocável até a ação. */
  const agoraMs = Date.now(), DIA = 86400000;
  const ativos = tenants.filter((t) => !t.finished);
  const diasSemFalar = (t: (typeof tenants)[number]) =>
    t.lastActivityAt ? Math.floor((agoraMs - new Date(t.lastActivityAt).getTime()) / DIA) : 0;
  const pedidosPendentes = isAdmin
    ? Number((await supabase.rpc("bronca_pedidos_pendentes_count")).data) || 0
    : 0;
  const notificacoes: Notificacao[] = [
    ...(pedidosPendentes ? [{ id: "pedidos-acesso", kind: "Pedidos de acesso", label: pedidosPendentes === 1 ? "1 conta aguardando aprovação" : pedidosPendentes + " contas aguardando aprovação", href: "/?view=pedidos" }] : []),
    ...ativos.filter((t) => t.source === "temporadalivre_email" && !t.atribuido).slice(0, 8)
      .map((t) => ({ id: "tl-" + t.id, kind: "Lead novo · TemporadaLivre", label: t.name, detail: "esperando atribuição", href: isAdmin ? "/?view=atribuir" : "/?lead=" + t.id })),
    ...ativos.flatMap((t) => (t.promessas || []).map((pr) => ({ id: "pr-" + t.id + pr.texto, kind: "Promessa", label: t.name, detail: pr.texto, href: "/?lead=" + t.id }))).slice(0, 8),
    ...manualPendencias.slice(0, 8).map((m) => ({ id: "mp-" + m.id, kind: "Pendência", label: m.leadName || "Pendência", detail: m.texto, href: m.leadId ? "/?lead=" + m.leadId : "/?view=dashboard" })),
    ...ativos.filter((t) => t.lastMessageStatus === "bot" && t.lastMessageSentAt && agoraMs - new Date(t.lastMessageSentAt).getTime() < 7 * DIA)
      .sort((a, b) => String(b.lastMessageSentAt).localeCompare(String(a.lastMessageSentAt))).slice(0, 8)
      .map((t) => ({ id: "bot-" + t.id, kind: "Bot respondeu", label: t.name, href: "/?lead=" + t.id })),
    ...ativos.filter((t) => diasSemFalar(t) >= 3)
      .sort((a, b) => diasSemFalar(b) - diasSemFalar(a)).slice(0, 8)
      .map((t) => ({ id: "sf-" + t.id, kind: "Sem falar", label: t.name, detail: `sem falar há ${diasSemFalar(t)} dias`, href: "/?lead=" + t.id })),
    ...ativos.filter((t) => t.missingInfo.length)
      .slice(0, 8)
      .map((t) => ({ id: "cad-" + t.id, kind: "Cadastro faltando", label: t.name, detail: "Falta: " + t.missingInfo.join(", "), href: "/?lead=" + t.id })),
  ];

  return (
    <main className="layout">
      <section className="main">
        <div className="content" data-elastic-content>
          <div className="topbar">
            <Link className="logo" href="/"><span className="logo-mark" aria-hidden="true">≈</span><span><b>BancoLead</b><small>LOCAÇÃO DE TEMPORADA</small></span></Link>
            <Bell items={notificacoes} />
          </div>
          <div className="heading"><div><h1>{view === "bot" ? "Bot" : view === "dashboard" ? "Dashboard" : view === "atribuir" ? "Atribuição" : "Leads"}</h1></div></div>
          <div className="view-enter" key={view}>
          {view === "atribuir" ? (
            <section id="atribuir"><Atribuicao leads={tenants.filter(t => !t.finished)} /></section>
          ) : view === "dashboard" ? (
            <section id="dashboard">
              <DashboardComercial leads={tenants.map(t => ({ id: t.id, name: t.name, finished: t.finished, source: t.source, atribuido: t.atribuido, missingInfo: t.missingInfo, promessas: t.promessas || [], lastActivityAt: t.lastActivityAt, lastMessageSentAt: t.lastMessageSentAt ?? null, createdAt: t.createdAt, ownerLabel: t.ownerLabel ?? null }))} manuais={manualPendencias} />
              <Pendencias
                phones={tenants.map(t => t.phone || "").filter(Boolean)}
                leads={tenants.filter(t => !t.finished).map(t => ({ leadId: t.id, leadName: t.name, profileId: t.profileId }))}
                qualify={tenants.filter(t => !t.finished && t.missingInfo.length && !(t.qualifyDismissed && t.missingInfo.every(m => t.qualifyDismissed!.includes(m))))
                  .map(t => ({ leadId: t.id, leadName: t.name, profileId: t.profileId, missing: t.missingInfo }))}
                manuais={manualPendencias}
                items={tenants.flatMap(t => (t.promessas || []).map(pr => ({ leadId: t.id, leadName: t.name, profileId: t.profileId, texto: pr.texto, em: pr.em })))} />
            </section>
          ) : (
            <>
              {profilesError&&<div className="notice error">Não foi possível carregar os perfis de temporada. Verifique o acesso ao workspace.</div>}
              {view === "bot" && <BotChat initialRules={parseIaTreino(user.user_metadata?.ia_treino).regras_aprendidas} />}
              <section id="leads"><TenantWorkspace tenants={visibleTenants} initialRecommendations={recommendationViews} view={view} isAdmin={isAdmin} accountId={user.id} initialLeadId={(await searchParams).lead || ""} initialShowFinished={initialShowFinished}/></section>
            </>
          )}
          </div>
          {view!=="dashboard"&&view!=="atribuir"&&<footer className="app-footer">BancoLead <span>·</span> {visibleTenants.length} lead{visibleTenants.length === 1 ? "" : "s"} <span>·</span> {recommendedCount} recomendaç{recommendedCount === 1 ? "ão" : "ões"} automáticas <span>·</span> Catálogo do BancoImob</footer>}
        </div>
      </section>
      <LeadForm/><ElasticRoot refreshable /><BottomNav view={view} userEmail={user.email || ""} userPhoto={userPhoto} fallbackPhoto={metadataPhoto} accountId={user.id} />
      <OfflineShell accountId={user.id} snapshotLeads={tenants} snapshotRecommendations={recommendationViews} snapshotComplete={snapshotComplete} snapshotSkip={!needsMatch} />
      <TermsGate accountId={user.id} accepted={termsAccepted} />
    </main>
  );
}
