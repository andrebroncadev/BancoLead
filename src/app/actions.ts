"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ANDRE_ADMIN_ID, ERICA_ID, isAdminEmail, parseIaTreino, type IaTreino } from "@/lib/equipe";
import { ensureWorkspaceId } from "@/lib/workspace";
import { normalizeDadosContratuais, type DadosContratuais } from "@/lib/dados-contratuais";
import { addRegraAprendida, removeRegraAprendida, MAX_REGRAS_APRENDIDAS } from "@/lib/bot-treino";
import { notifyLeadEvent } from "@/lib/push";
import { after } from "next/server";

const numberOrNull = (value: FormDataEntryValue | null) => {
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export async function createLead(data: FormData): Promise<{ success?: boolean; error?: string; lead?: { id: string; name: string; phone: string | null; email: string | null; title: string | null; notes: string | null }; profileId?: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };

  const name = String(data.get("name") || "").trim();
  if (!name) return { error: "Informe o nome do locatário." };

  const checkin = String(data.get("data_checkin") || "") || null;
  const checkout = String(data.get("data_checkout") || "") || null;
  if (checkin && checkout && checkin >= checkout) return { error: "O check-out precisa ser posterior ao check-in." };

  const guests = numberOrNull(data.get("hospedes"));
  if (guests !== null && guests < 1) return { error: "A quantidade de hóspedes precisa ser maior que zero." };

  const { workspaceId, error: workspaceError } = await ensureWorkspaceId(supabase, user);
  if (!workspaceId) return { error: workspaceError || "Não encontrei um workspace autorizado para sua conta." };
  const { data: lead, error: leadError } = await supabase.from("bancolead_leads").insert({
    workspace_id: workspaceId,
    name,
    phone: String(data.get("phone") || "").trim() || null,
    email: String(data.get("email") || "").trim() || null,
    title: String(data.get("title") || "").trim() || null,
    notes: String(data.get("notes") || "").trim() || null,
    source: "manual",
    created_by: user.id,
  }).select("id,name,phone,email,title,notes").single();

  if (leadError || !lead) return { error: "Não foi possível cadastrar o locatário. Verifique as permissões." };

  const locations = String(data.get("localizacoes") || "").split(",").map((value) => value.trim()).filter(Boolean);
  const amenities = {
    piscina: data.get("piscina") === "on",
    churrasqueira: data.get("churrasqueira") === "on",
    area_gourmet: data.get("area_gourmet") === "on",
    servico_praia: data.get("servico_praia") === "on",
  };
  const { data: profile, error: profileError } = await supabase.from("lead_search_profiles").insert({
    workspace_id: workspaceId,
    lead_id: lead.id,
    created_by: user.id,
    modalidade: "temporada",
    localizacoes: locations,
    dormitorios_min: numberOrNull(data.get("dormitorios_min")),
    suites_min: numberOrNull(data.get("suites_min")),
    orcamento_max: numberOrNull(data.get("orcamento_max")),
    distancia_praia_max_m: numberOrNull(data.get("distancia_praia_max_m")),
    hospedes: guests,
    data_checkin: checkin,
    data_checkout: checkout,
    observacoes: String(data.get("preferencias") || "").trim() || null,
    comodidades: amenities,
    regras: { adultos: numberOrNull(data.get("adultos")), criancas: numberOrNull(data.get("criancas")) },
    status: "ativo",
  }).select("id").single();

  if (profileError || !profile) {
    await supabase.from("bancolead_leads").delete().eq("id", lead.id).eq("workspace_id", workspaceId);
    return { error: "O locatário não foi salvo porque não foi possível gravar os critérios da temporada. Tente novamente." };
  }

  // Push: lead novo avisa o dono e o admin (quem cadastrou não recebe
  // o próprio aviso). Só aviso — nunca envia WhatsApp.
  after(() => notifyLeadEvent({
    type: "lead_novo", leadId: lead.id, leadName: lead.name,
    ownerId: user.id, actorId: user.id, userClient: supabase,
  }).catch(() => undefined));
  revalidatePath("/");
  return { success: true, lead, profileId: profile.id };
}

export async function signOut() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/login");
}

/** Controle do bot e envio WhatsApp no PRÓPRIO BancoLead
 * (/api/whatsapp-control, independência do BL — Andre, 28/12/2026):
 * whatsapp_leads tem RLS sem policy para usuário logado, então quem
 * toca é o servidor com a chave de serviço da env deste projeto.
 * Cada corretor só controla/envia para leads dele (created_by); o
 * admin, todos. Enquanto a WAHA_API_KEY não estiver na env do BL, o
 * controle daqui responde 503 nao_configurado ANTES de enviar
 * qualquer coisa e a chamada cai para o BancoImob (fallback) — sem
 * risco de duplicar mensagem: fallback só nesse código explícito
 * (ou 404), nunca em erro de rede de um envio já disparado. */
const WHATSAPP_CONTROL_URL = "https://bancolead-bronca.vercel.app/api/whatsapp-control";
const WHATSAPP_CONTROL_FALLBACK_URL = "https://bancoimob-bronca.vercel.app/api/whatsapp-control";

/** Telefone brasileiro completo (55 + DDD + celular de 9 dígitos começando
 * com 9, ou fixo de 8 começando de 2 a 5). Faltando dígito, retorna "" e a
 * chavinha do lead fica desligada até corrigir o número. */
function botPhone(phoneRaw: string): string {
  let phone = String(phoneRaw || "").replace(/\D/g, "");
  if (phone.length === 10 || phone.length === 11) phone = "55" + phone;
  return /^55[1-9][0-9](9[0-9]{8}|[2-5][0-9]{7})$/.test(phone) ? phone : "";
}

async function botControl(path: string, init?: { method?: string; body?: unknown; timeoutMs?: number }) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { status: 401, data: { error: "Sua sessão expirou. Entre novamente." } as Record<string, unknown> };
  const { data: { session } } = await supabase.auth.getSession();
  if (!session?.access_token) return { status: 401, data: { error: "Sua sessão expirou. Entre novamente." } as Record<string, unknown> };
  const call = async (base: string) => {
    const response = await fetch(base + path, {
      method: init?.method || "GET",
      headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
      ...(init?.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      ...(init?.timeoutMs ? { signal: AbortSignal.timeout(init.timeoutMs) } : {}),
      cache: "no-store",
    });
    const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: response.status, data };
  };
  const own = await call(WHATSAPP_CONTROL_URL);
  if (own.status === 404 || (own.status === 503 && own.data.code === "nao_configurado")) {
    return call(WHATSAPP_CONTROL_FALLBACK_URL);
  }
  return own;
}

/** Estado atual da IA para este lead (para o botão já abrir certo). */
export async function getBotActive(phoneRaw: string): Promise<{ active: boolean; ok: boolean }> {
  const phone = botPhone(phoneRaw);
  if (!phone) return { active: false, ok: true };
  try {
    const { status, data } = await botControl("?action=get&telefone=" + phone);
    // ok=false: não deu para ler o estado real (sincronização offline
    // mantém a pendência na fila em vez de chutar conflito).
    return { active: status === 200 && data.active === true, ok: status === 200 };
  } catch {
    return { active: false, ok: false };
  }
}

/** Estado do bot de vários leads de uma vez (identificador visual na lista). */
export async function getBotStates(phonesRaw: string[]): Promise<Record<string, boolean>> {
  const phones = [...new Set((phonesRaw || []).map(botPhone).filter(Boolean))].slice(0, 200);
  if (!phones.length) return {};
  try {
    const { status, data } = await botControl("?action=states&telefones=" + phones.join(","));
    if (status !== 200 || !data.states || typeof data.states !== "object") return {};
    return data.states as Record<string, boolean>;
  } catch {
    return {};
  }
}

/** Igual a getBotStates, mas diz se a leitura valeu: o download offline
 * pós-login só marca "pronto" se as chavinhas vieram de verdade do
 * servidor — ponte fora do ar não pode virar "tudo desligado" salvo. */
export async function getBotStatesVerified(
  phonesRaw: string[],
): Promise<{ ok: boolean; states: Record<string, boolean> }> {
  const phones = [...new Set((phonesRaw || []).map(botPhone).filter(Boolean))];
  if (!phones.length) return { ok: true, states: {} };
  try {
    // Em lotes: todos os leads visíveis, sem estourar a URL da ponte.
    const states: Record<string, boolean> = {};
    for (let i = 0; i < phones.length; i += 200) {
      const batch = phones.slice(i, i + 200);
      const { status, data } = await botControl("?action=states&telefones=" + batch.join(","));
      if (status !== 200 || !data.states || typeof data.states !== "object") return { ok: false, states: {} };
      Object.assign(states, data.states as Record<string, boolean>);
    }
    return { ok: true, states };
  } catch {
    return { ok: false, states: {} };
  }
}


/** Endereço atual do túnel WAHA salvo no BancoImob. */
export async function getWahaTunnelUrl(): Promise<{ url?: string; error?: string }> {
  try {
    const { status, data } = await botControl("?action=waha-url");
    if (status !== 200) return { error: typeof data.error === "string" ? data.error : "Não foi possível ler o endereço atual do túnel." };
    return { url: typeof data.url === "string" ? data.url : "" };
  } catch {
    return { error: "Não consegui falar com o BancoImob para ler o túnel atual." };
  }
}

/** Atualiza o endereço do túnel WAHA no BancoImob. Só o admin pode alterar. */
export async function saveWahaTunnelUrl(urlRaw: string): Promise<{ success?: boolean; error?: string; url?: string }> {
  const url = String(urlRaw || "").trim().replace(/\/+$/, "");
  if (!/^https:\/\/[a-z0-9.-]+\.trycloudflare\.com$/i.test(url)) {
    return { error: "Informe o endereço HTTPS completo do túnel trycloudflare.com." };
  }
  try {
    const { status, data } = await botControl("", { method: "POST", body: { action: "set-waha-url", url } });
    if (status !== 200) return { error: typeof data.error === "string" ? data.error : "Não foi possível salvar o endereço do túnel." };
    return { success: true, url: typeof data.url === "string" ? data.url : url };
  } catch {
    return { error: "Não consegui atualizar a conexão WAHA no BancoImob." };
  }
}

/** Todas as conversas individuais do WhatsApp do Andre (pessoal,
 * proprietários e leads), só admin, via WAHA/BancoImob. A lista é
 * transitória: só volta para a tela conferir e disparar — não vira
 * lead, não é salva em banco, cache nem log. */
/** Diagnóstico seguro da listagem: só contadores, fonte e sessão —
 * nenhum nome/telefone, para a tela explicar uma lista vazia. */
export type WhatsappChatsDiagnostics = {
  fonte: string; totalBruto: number; gruposStatus: number; semTelefone: number;
  bloqueados: number; proprio: number; validos: number;
  cus: number; lid: number; semTelefoneConhecido: number;
  idInvalido: number; duplicados: number; semNomeFora: number;
  excluidosNome: number; empresasFora: number;
  incluidosLista: number; incluidosListaTotal: number;
  incluidosNaoEncontrados: string[]; incluidosAmbiguos: string[];
  sessao: string; statusSessao: string; sessaoConfigurada: string; sessaoTrocada: boolean;
  tentativas: { fonte: string; sessao: string; totalBruto: number; validos: number; gruposStatus: number; semTelefone: number; httpStatus: number; cus: number; lid: number; semTelefoneConhecido: number; idInvalido: number; duplicados: number }[];
};

export async function getWhatsappChats(): Promise<{ chats?: { nome: string; telefone: string; chatId: string; incluidoLista?: boolean; ambiguoLista?: boolean }[]; total?: number; skippedGroups?: number; skippedNoPhone?: number; diagnostics?: WhatsappChatsDiagnostics; error?: string }> {
  try {
    const { status, data } = await botControl("?action=whatsapp-chats");
    if (status !== 200) return { error: typeof data.error === "string" ? data.error : "Não foi possível listar as conversas do WhatsApp." };
    const chats = Array.isArray(data.chats)
      ? (data.chats as Record<string, unknown>[])
          .map((c) => ({ nome: typeof c?.nome === "string" ? c.nome.trim() : "", telefone: typeof c?.telefone === "string" ? c.telefone : "", chatId: typeof c?.chatId === "string" ? c.chatId : "", incluidoLista: c?.incluidoLista === true, ambiguoLista: c?.ambiguoLista === true }))
          // "Sem nome" sai: só entra quem tem nome próprio (com
          // letra; vazio, só número ou só emoji/símbolo fica fora).
          // O BancoImob já filtra; aqui é a segunda trava da tela.
          .filter((c) => c.chatId && /\p{L}/u.test(c.nome))
      : [];
    const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
    const str = (v: unknown) => (typeof v === "string" ? v.slice(0, 60) : "");
    const rawDiag = data.diagnostics && typeof data.diagnostics === "object" ? data.diagnostics as Record<string, unknown> : null;
    const diagnostics: WhatsappChatsDiagnostics | undefined = rawDiag ? {
      fonte: str(rawDiag.fonte), totalBruto: num(rawDiag.totalBruto),
      gruposStatus: num(rawDiag.gruposStatus), semTelefone: num(rawDiag.semTelefone),
      bloqueados: num(rawDiag.bloqueados), proprio: num(rawDiag.proprio),
      cus: num(rawDiag.cus), lid: num(rawDiag.lid),
      semTelefoneConhecido: num(rawDiag.semTelefoneConhecido),
      idInvalido: num(rawDiag.idInvalido), duplicados: num(rawDiag.duplicados),
      semNomeFora: num(rawDiag.semNomeFora),
      excluidosNome: num(rawDiag.excluidosNome), empresasFora: num(rawDiag.empresasFora),
      incluidosLista: num(rawDiag.incluidosLista), incluidosListaTotal: num(rawDiag.incluidosListaTotal),
      // Só os nomes que o próprio Andre ditou (sem telefone/chatId).
      incluidosNaoEncontrados: Array.isArray(rawDiag.incluidosNaoEncontrados) ? (rawDiag.incluidosNaoEncontrados as unknown[]).filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 60)).slice(0, 23) : [],
      incluidosAmbiguos: Array.isArray(rawDiag.incluidosAmbiguos) ? (rawDiag.incluidosAmbiguos as unknown[]).filter((x): x is string => typeof x === "string").map((x) => x.slice(0, 60)).slice(0, 23) : [],
      validos: num(rawDiag.validos), sessao: str(rawDiag.sessao),
      statusSessao: str(rawDiag.statusSessao), sessaoConfigurada: str(rawDiag.sessaoConfigurada),
      sessaoTrocada: rawDiag.sessaoTrocada === true,
      tentativas: Array.isArray(rawDiag.tentativas)
        ? (rawDiag.tentativas as Record<string, unknown>[]).slice(0, 12).map((t) => ({
            fonte: str(t?.fonte), sessao: str(t?.sessao), totalBruto: num(t?.totalBruto),
            validos: num(t?.validos), gruposStatus: num(t?.gruposStatus),
            semTelefone: num(t?.semTelefone), httpStatus: num(t?.httpStatus),
            cus: num(t?.cus), lid: num(t?.lid),
            semTelefoneConhecido: num(t?.semTelefoneConhecido),
            idInvalido: num(t?.idInvalido), duplicados: num(t?.duplicados),
          }))
        : [],
    } : undefined;
    return { chats, total: chats.length, skippedGroups: num(data.skippedGroups), skippedNoPhone: num(data.skippedNoPhone), diagnostics };
  } catch {
    return { error: "Não consegui falar com o BancoImob para listar as conversas do WhatsApp." };
  }
}

/** Mensagem para todos, SEM contexto (regra do Andre, 26/12/2026):
 * o texto vai literal para todo mundo, só {nome} vira o primeiro
 * nome certo de cada um. Só admin; envio pelo WAHA via BancoImob.
 *
 * Registro sem silêncio (29/12/2026: os 2 primeiros envios do dia
 * chegaram mas não gravaram — o registro era uma chamada separada,
 * depois do envio, com o erro engolido na tela): com `registrar`,
 * transmissão e destinatários gravam ANTES do envio, aqui dentro;
 * se o registro falhar, nada é enviado e o erro volta visível.
 * Quem não receber sai do registro depois; falha nessa limpeza ou
 * no eco em whatsapp_mensagens volta em `registroAviso` e vai para
 * o log — nunca reenvia por causa de registro. */
export async function sendBroadcast(message: string, recipients: { telefone: string; nome: string; chatId?: string; incluidoLista?: boolean; leadId?: string }[], registrar = false): Promise<{ success?: boolean; sent?: number; failed?: number; skipped?: number; results?: { nome: string; telefone?: string; chatId?: string; ok: boolean; skipped?: boolean; error?: string }[]; error?: string; registroAviso?: string }> {
  const canon = (v: string) => { const d = String(v || "").replace(/\D/g, ""); return d.length <= 11 && d ? "55" + d : d; };
  const render = (nome: string) => {
    const first = String(nome || "").trim().split(/\s+/)[0] || "";
    return first ? message.replace(/\{nome\}/gi, first) : message.replace(/\{nome\}/gi, "").replace(/[ \t]{2,}/g, " ").trim();
  };
  const leadRecipients = recipients.filter((r) => r.leadId && !r.chatId);
  let supabase: Awaited<ReturnType<typeof createSupabaseServerClient>> | null = null;
  let transmissaoId = "";
  const apagarRegistro = async () => {
    if (!transmissaoId || !supabase) return;
    const { error } = await supabase.from("bancolead_transmissoes").delete().eq("id", transmissaoId);
    if (error) console.error("[BL transmissão] não consegui apagar registro de envio que não saiu:", error.message);
    transmissaoId = "";
  };
  try {
    if (registrar && leadRecipients.length) {
      supabase = await createSupabaseServerClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return { error: "Sua sessão expirou. Entre novamente. Nada foi enviado." };
      const rows = leadRecipients.map((r) => ({ lead_id: r.leadId as string, nome: String(r.nome || "").slice(0, 120), telefone: canon(r.telefone) }));
      const { data: transmissao, error } = await supabase
        .from("bancolead_transmissoes")
        .insert({ created_by: user.id, mensagem: String(message || "").slice(0, 2000), total: rows.length })
        .select("id").single();
      if (error || !transmissao) {
        console.error("[BL transmissão] registro pré-envio falhou, nada enviado:", error?.message || "sem linha");
        return { error: "Não enviei: não consegui registrar a transmissão antes do envio. Tente de novo." };
      }
      transmissaoId = transmissao.id as string;
      const { error: destError } = await supabase
        .from("bancolead_transmissao_destinatarios")
        .insert(rows.map((r) => ({ ...r, transmissao_id: transmissaoId })));
      if (destError) {
        console.error("[BL transmissão] destinatários pré-envio falharam, nada enviado:", destError.message);
        await apagarRegistro();
        return { error: "Não enviei: não consegui registrar os destinatários antes do envio. Tente de novo." };
      }
    }
    // O BancoImob tem orçamento duro de ~42s no broadcast de
    // ocasião; 50s aqui distingue "demorou demais" de erro dele,
    // sem repetir envio automaticamente.
    const { status, data } = await botControl("", { method: "POST", timeoutMs: 50000, body: { action: "broadcast", message, recipients } });
    if (status !== 200) {
      // 400/401/403/503 são recusas antes de qualquer envio: o
      // registro prévio sai. Timeout/500 é incerto (pode ter
      // enviado): o registro fica e o aviso manda conferir.
      const nadaSaiu = [400, 401, 403, 503].includes(status);
      if (nadaSaiu) await apagarRegistro();
      const erro = status === 504
        ? "O BancoImob demorou demais para responder ao envio."
        : typeof data.error === "string" ? data.error : "O BancoImob respondeu com erro ao envio.";
      return { error: erro, ...(transmissaoId ? { registroAviso: "O registro da transmissão ficou mantido porque o envio pode ter saído — confira no WhatsApp antes de reenviar." } : {}) };
    }
    const results = Array.isArray(data.results) ? data.results as { nome: string; telefone?: string; chatId?: string; ok: boolean; skipped?: boolean; error?: string }[] : [];
    const avisos: string[] = [];
    const okPhones = new Set(results.filter((x) => x.ok).map((x) => canon(x.telefone || "")));
    const okNames = new Set(results.filter((x) => x.ok && !x.telefone).map((x) => x.nome));
    const recebeu = (r: { telefone: string; nome: string }) => okPhones.has(canon(r.telefone)) || okNames.has(r.nome);
    if (transmissaoId && supabase) {
      const okRows = leadRecipients.filter(recebeu);
      if (!okRows.length) {
        await apagarRegistro();
      } else if (okRows.length < leadRecipients.length) {
        const fora = leadRecipients.filter((r) => !recebeu(r)).map((r) => canon(r.telefone));
        const { error: delError } = await supabase.from("bancolead_transmissao_destinatarios")
          .delete().eq("transmissao_id", transmissaoId).in("telefone", fora);
        const { error: totError } = await supabase.from("bancolead_transmissoes")
          .update({ total: okRows.length }).eq("id", transmissaoId);
        if (delError || totError) {
          console.error("[BL transmissão] limpeza de quem não recebeu falhou:", delError?.message || totError?.message);
          avisos.push("A mensagem foi, mas o registro da transmissão ficou com quem não recebeu — não reenvie por isso.");
        }
      }
    }
    // Eco no histórico do bot: o broadcast não gravava em
    // whatsapp_mensagens e o webhook fromMe não chega para envio
    // pela API — o bot ficava sem saber o que foi mandado.
    const ecoAlvos = leadRecipients.filter(recebeu);
    if (ecoAlvos.length) {
      supabase = supabase || await createSupabaseServerClient();
      for (const r of ecoAlvos) {
        const telefone = canon(r.telefone);
        const conteudo = render(r.nome);
        const { data: ultima } = await supabase.from("whatsapp_mensagens")
          .select("conteudo,created_at").eq("telefone", telefone).eq("role", "model")
          .order("created_at", { ascending: false }).limit(1).maybeSingle();
        if (ultima && ultima.conteudo === conteudo && Date.now() - new Date(ultima.created_at as string).getTime() < 120000) continue;
        const { error: ecoError } = await supabase.from("whatsapp_mensagens")
          .insert({ telefone, role: "model", conteudo });
        if (ecoError) {
          console.error("[BL transmissão] eco em whatsapp_mensagens falhou:", ecoError.message);
          if (!avisos.some((a) => a.includes("histórico"))) avisos.push("A mensagem foi, mas não gravou no histórico da conversa — não reenvie por isso.");
        }
      }
    }
    return { success: true, sent: typeof data.sent === "number" ? data.sent : 0, failed: typeof data.failed === "number" ? data.failed : 0, skipped: typeof data.skipped === "number" ? data.skipped : 0, results, ...(avisos.length ? { registroAviso: avisos.join(" ") } : {}) };
  } catch (e) {
    const name = e && typeof e === "object" && "name" in e ? String((e as { name?: unknown }).name || "") : "";
    const aviso = transmissaoId ? { registroAviso: "O registro da transmissão ficou mantido porque o envio pode ter saído — confira no WhatsApp antes de reenviar." } : {};
    if (name === "TimeoutError" || name === "AbortError") {
      return { error: "O BancoImob demorou demais para responder ao envio.", ...aviso };
    }
    console.error("[BL transmissão] envio falhou:", e instanceof Error ? e.message : e);
    return { error: "Não consegui falar com o BancoImob para enviar.", ...aviso };
  }
}

export type BroadcastJobProgress = {
  id: string; status: string; ocasiao: string;
  total: number; enviados: number; pulados: number; falhas: number; pendentes: number; base?: number;
};

/** Envio comemorativo em segundo plano pelo PC do Andre: a fila vive
 * no servidor local dele (atrás do mesmo túnel), então fechar o app
 * não para o envio. A lista só passa por aqui — não é salva no
 * BancoLead, banco, cache nem log. */
export async function startBroadcastJob(message: string, recipients: { telefone: string; nome: string; chatId: string; incluidoLista?: boolean }[]): Promise<{ job?: BroadcastJobProgress; error?: string }> {
  try {
    const { status, data } = await botControl("", { method: "POST", timeoutMs: 30000, body: { action: "broadcast-job", message, recipients } });
    if (status !== 200 || !data.job) return { error: typeof data.error === "string" ? data.error : "O servidor do seu PC não aceitou o envio." };
    return { job: data.job as BroadcastJobProgress };
  } catch {
    return { error: "Não consegui falar com o BancoImob para iniciar o envio em segundo plano." };
  }
}

export async function getBroadcastJobProgress(jobId: string): Promise<{ job?: BroadcastJobProgress; error?: string }> {
  try {
    const { status, data } = await botControl("?action=broadcast-job-progress&jobId=" + encodeURIComponent(jobId), { timeoutMs: 15000 });
    if (status !== 200 || !data.job) return { error: typeof data.error === "string" ? data.error : "Não consegui consultar o progresso." };
    return { job: data.job as BroadcastJobProgress };
  } catch {
    return { error: "Não consegui consultar o progresso agora." };
  }
}

/** Pendentes dos últimos 7 dias no WAHA para os telefones informados. */
export async function getPending7d(phones: string[]): Promise<{ pending?: { telefone: string; motivo: string; ultima_em: string; resumo: string }[]; error?: string }> {
  try {
    const { status, data } = await botControl("", { method: "POST", body: { action: "pending-7d", phones } });
    if (status !== 200) return { error: typeof data.error === "string" ? data.error : "Não foi possível consultar os pendentes." };
    return { pending: Array.isArray(data.pending) ? data.pending as { telefone: string; motivo: string; ultima_em: string; resumo: string }[] : [] };
  } catch {
    return { error: "Não consegui falar com o BancoImob para consultar os pendentes." };
  }
}

/** Marca uma promessa do bot como cumprida (some da lista de pendências). */
export async function markPromiseDone(profileId: string, texto: string): Promise<{ success?: boolean; error?: string }> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: profile } = await supabase.from("lead_search_profiles").select("regras").eq("id", profileId).single();
    const regras = profile?.regras && typeof profile.regras === "object" ? profile.regras as Record<string, unknown> : {};
    const promessas = Array.isArray(regras.promessas) ? regras.promessas as Record<string, unknown>[] : [];
    const next = promessas.map((x) => x && x.texto === texto && x.feita !== true ? { ...x, feita: true } : x);
    const { error } = await supabase.from("lead_search_profiles")
      .update({ regras: { ...regras, promessas: next }, updated_at: new Date().toISOString() }).eq("id", profileId);
    if (error) return { error: error.message };
    revalidatePath("/");
    return { success: true };
  } catch {
    return { error: "Não consegui marcar a promessa como feita." };
  }
}

/** Desfaz/refaz uma promessa marcada (botão Desfazer do aviso). */
export async function setPromiseDone(profileId: string, texto: string, done: boolean): Promise<{ success?: boolean; error?: string }> {
  try {
    const supabase = await createSupabaseServerClient();
    const { data: profile } = await supabase.from("lead_search_profiles").select("regras").eq("id", profileId).single();
    const regras = profile?.regras && typeof profile.regras === "object" ? profile.regras as Record<string, unknown> : {};
    const promessas = Array.isArray(regras.promessas) ? regras.promessas as Record<string, unknown>[] : [];
    const next = promessas.map((x) => x && x.texto === texto ? { ...x, feita: done } : x);
    const { error } = await supabase.from("lead_search_profiles")
      .update({ regras: { ...regras, promessas: next }, updated_at: new Date().toISOString() }).eq("id", profileId);
    if (error) return { error: error.message };
    revalidatePath("/");
    return { success: true };
  } catch {
    return { error: "Não consegui atualizar a promessa." };
  }
}

/** Adiciona promessa na mão (aba Pendências → Promessas), no mesmo lugar
 * das promessas do bot: aparece no cartão do lead e na lista. */
export async function addPromise(profileId: string, textoRaw: string): Promise<{ success?: boolean; error?: string; em?: string }> {
  const texto = String(textoRaw || "").trim().slice(0, 500);
  if (!profileId) return { error: "Escolha o lead da promessa." };
  if (!texto) return { error: "Escreva o que foi prometido." };
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { error: "Sua sessão expirou. Entre novamente." };
    const { data: profile } = await supabase.from("lead_search_profiles").select("regras,lead_id").eq("id", profileId).single();
    if (!profile) return { error: "Lead não encontrado." };
    const { lead, error: accessError } = await leadAccess(supabase, user, profile.lead_id);
    if (!lead) return { error: accessError };
    const regras = profile.regras && typeof profile.regras === "object" ? profile.regras as Record<string, unknown> : {};
    const promessas = Array.isArray(regras.promessas) ? regras.promessas as Record<string, unknown>[] : [];
    if (promessas.some((x) => x && x.texto === texto && x.feita !== true)) {
      return { error: "Essa promessa já está aberta para esse lead." };
    }
    const em = new Date().toISOString();
    const next = [...promessas, { texto, em, feita: false, origem: "manual" }];
    const { error } = await supabase.from("lead_search_profiles")
      .update({ regras: { ...regras, promessas: next }, updated_at: em }).eq("id", profileId);
    if (error) return { error: error.message };
    revalidatePath("/");
    return { success: true, em };
  } catch {
    return { error: "Não consegui adicionar a promessa." };
  }
}

/** Adiciona pendência na mão (aba Pendências), com lead opcional. */
export async function addPendencia(textoRaw: string, leadIdRaw?: string): Promise<{ success?: boolean; error?: string; pendencia?: { id: string; texto: string; leadId: string | null; em: string } }> {
  const texto = String(textoRaw || "").trim().slice(0, 500);
  const leadId = String(leadIdRaw || "").trim() || null;
  if (!texto) return { error: "Escreva a pendência." };
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { error: "Sua sessão expirou. Entre novamente." };
    if (leadId) {
      const { lead, error: accessError } = await leadAccess(supabase, user, leadId);
      if (!lead) return { error: accessError };
    }
    const { workspaceId, error: workspaceError } = await ensureWorkspaceId(supabase, user);
    if (!workspaceId) return { error: workspaceError || "Não encontrei um workspace autorizado para sua conta." };
    const { data, error } = await supabase.from("bancolead_pendencias")
      .insert({ workspace_id: workspaceId, created_by: user.id, lead_id: leadId, texto })
      .select("id,texto,lead_id,created_at").single();
    if (error || !data) return { error: error?.message || "Não consegui adicionar a pendência." };
    revalidatePath("/");
    return { success: true, pendencia: { id: data.id, texto: data.texto, leadId: data.lead_id, em: data.created_at } };
  } catch {
    return { error: "Não consegui adicionar a pendência." };
  }
}

/** Fiz/Dispensar uma pendência manual — e o Desfazer volta para aberta. */
export async function setPendenciaStatus(id: string, status: "aberta" | "feita" | "dispensada"): Promise<{ success?: boolean; error?: string }> {
  if (!id || !["aberta", "feita", "dispensada"].includes(status)) return { error: "Pendência inválida." };
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { error: "Sua sessão expirou. Entre novamente." };
    const { data, error } = await supabase.from("bancolead_pendencias")
      .update({ status, updated_at: new Date().toISOString() }).eq("id", id).select("id").single();
    if (error || !data) return { error: error?.message || "Pendência não encontrada." };
    revalidatePath("/");
    return { success: true };
  } catch {
    return { error: "Não consegui atualizar a pendência." };
  }
}

/** Dispensa (ou desfaz a dispensa) do "a qualificar" de um lead. Se faltar
 * algo novo depois, a pendência volta sozinha. */
export async function setQualifyDismissed(profileId: string, missing: string[], dismissed: boolean): Promise<{ success?: boolean; error?: string }> {
  if (!profileId) return { error: "Lead não encontrado." };
  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { error: "Sua sessão expirou. Entre novamente." };
    const { data: profile } = await supabase.from("lead_search_profiles").select("regras,lead_id").eq("id", profileId).single();
    if (!profile) return { error: "Lead não encontrado." };
    const { lead, error: accessError } = await leadAccess(supabase, user, profile.lead_id);
    if (!lead) return { error: accessError };
    const regras = profile.regras && typeof profile.regras === "object" ? profile.regras as Record<string, unknown> : {};
    const nextRegras = { ...regras };
    if (dismissed) nextRegras.qualificar_dispensado = { em: new Date().toISOString(), missing: Array.isArray(missing) ? missing.slice(0, 10) : [] };
    else delete nextRegras.qualificar_dispensado;
    const { error } = await supabase.from("lead_search_profiles")
      .update({ regras: nextRegras, updated_at: new Date().toISOString() }).eq("id", profileId);
    if (error) return { error: error.message };
    revalidatePath("/");
    return { success: true };
  } catch {
    return { error: "Não consegui dispensar essa pendência." };
  }
}

/** Varre o WhatsApp (7 dias) atrás de promessas já feitas e sobe pras Pendências. */
export async function scanPromises(phones: string[]): Promise<{ found?: number; error?: string }> {
  try {
    const { status, data } = await botControl("", { method: "POST", body: { action: "scan-promises", phones } });
    if (status !== 200) return { error: typeof data.error === "string" ? data.error : "Não foi possível varrer o WhatsApp." };
    revalidatePath("/");
    return { found: typeof data.found === "number" ? data.found : 0 };
  } catch {
    return { error: "Não consegui falar com o BancoImob para varrer o WhatsApp." };
  }
}

/** Ativa/pausa a IA no WhatsApp para este lead. Só quem o Andre ativar
 * aqui recebe resposta automática; conversa pessoal fica fora. */
export async function setBotActive(phoneRaw: string, active: boolean): Promise<{ success?: boolean; active?: boolean; error?: string }> {
  const phone = botPhone(phoneRaw);
  if (!phone) return { error: "Telefone incompleto ou inválido: corrija o número do lead antes de ativar o bot." };
  let savedActive = active;
  try {
    const { status, data } = await botControl("", {
      method: "POST",
      body: { action: "set", telefone: phone, bot_pausado: !active },
    });
    if (status !== 200) {
      return { error: typeof data.error === "string" ? data.error : "Não foi possível salvar a ativação." };
    }
    savedActive = data.active === true;
  } catch {
    return { error: "Não consegui falar com o BancoImob para salvar a ativação. Tente de novo." };
  }
  revalidatePath("/");
  return { success: true, active: savedActive };
}

type SupabaseServer = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/** Dono do lead = created_by. Cada corretor só mexe nos próprios leads;
 * o admin (andrebronca60@gmail.com) mexe em todos. */
async function leadAccess(
  supabase: SupabaseServer,
  user: User,
  leadId: string,
): Promise<{ lead?: { id: string; name: string | null; created_by: string | null; workspace_id: string }; error?: string }> {
  const { data: lead } = await supabase
    .from("bancolead_leads").select("id,name,created_by,workspace_id").eq("id", leadId).maybeSingle();
  if (!lead) return { error: "Lead não encontrado." };
  if (!isAdminEmail(user.email) && lead.created_by !== user.id) {
    return { error: "Esse cliente é de outro corretor. Você só pode mexer nos seus clientes." };
  }
  return { lead: lead as { id: string; name: string | null; created_by: string | null; workspace_id: string } };
}


/** Atribuição de dono pelo ADM (aba Atribuição): move o lead para o
 * balde do André (admin) ou da Érica e marca regras.atribuido, para o
 * lead sair da fila de esperando atribuição. Desfazer chama de volta
 * com o dono/atribuido anteriores. */
export async function reassignLeadOwner(
  leadId: string,
  owner: "andre" | "erica",
  atribuido = true,
  avisar = true,
): Promise<{ success?: boolean; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };
  if (!isAdminEmail(user.email)) return { error: "Só o admin pode atribuir leads." };
  if (!leadId || (owner !== "andre" && owner !== "erica")) return { error: "Atribuição inválida." };
  const { lead, error: accessError } = await leadAccess(supabase, user, leadId);
  if (!lead) return { error: accessError };
  const ownerId = owner === "erica" ? ERICA_ID : ANDRE_ADMIN_ID;
  const previousOwnerId = lead.created_by;
  const { data: profiles } = await supabase
    .from("lead_search_profiles").select("id,regras").eq("lead_id", leadId);
  const { error: leadError } = await supabase
    .from("bancolead_leads").update({ created_by: ownerId })
    .eq("id", leadId).eq("workspace_id", lead.workspace_id).select("id").single();
  if (leadError) return { error: "Não foi possível atribuir o lead. Verifique as permissões." };
  for (const profile of profiles || []) {
    const regras = profile.regras && typeof profile.regras === "object" && !Array.isArray(profile.regras)
      ? profile.regras as Record<string, unknown> : {};
    const { error: profileError } = await supabase
      .from("lead_search_profiles")
      .update({ created_by: ownerId, regras: { ...regras, atribuido } })
      .eq("id", profile.id);
    if (profileError) {
      await supabase.from("bancolead_leads").update({ created_by: previousOwnerId })
        .eq("id", leadId).eq("workspace_id", lead.workspace_id);
      return { error: "Não foi possível atribuir o lead. Verifique as permissões." };
    }
  }
  if (avisar && owner === "erica" && previousOwnerId !== ERICA_ID) {
    after(() => notifyLeadEvent({
      type: "lead_novo", leadId, leadName: lead.name, ownerId: ERICA_ID, actorId: user.id,
      title: "Lead pra você no BancoLead",
      body: `${lead.name || "Um lead"} foi atribuído a você. Toque para abrir.`,
      userClient: supabase,
    }).catch(() => undefined));
  }
  revalidatePath("/");
  return { success: true };
}

/** Salva o treino da IA do próprio corretor em user_metadata.ia_treino
 * (sem tabela nova). O bot do WhatsApp lê esse treino pelo dono do lead. */
export async function saveIaTreino(treinoRaw: IaTreino): Promise<{ success?: boolean; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };
  const parsed = parseIaTreino(treinoRaw);
  /* Regras aprendidas moram só no servidor: salvar o formulário nem
   * apaga nem ressuscita regra (página velha aberta não traz de volta
   * ensinamento removido). Quem mexe nelas é o chat Ensinar. */
  const atuais = parseIaTreino(user.user_metadata?.ia_treino).regras_aprendidas;
  const treino = { ...parsed, regras_aprendidas: atuais, atualizado_em: new Date().toISOString() };
  const { error } = await supabase.auth.updateUser({ data: { ia_treino: treino } });
  if (error) return { error: "Não foi possível salvar o treino da sua IA. Tente de novo." };
  revalidatePath("/");
  return { success: true };
}

/** Salva uma regra ensinada no chat "Falar com o bot" no treino do
 * próprio corretor. Vale na hora nas conversas reais dos leads dele. */
export async function saveBotRule(regraRaw: string): Promise<{ success?: boolean; error?: string; regras?: string[]; added?: boolean }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };
  const treino = parseIaTreino(user.user_metadata?.ia_treino);
  const { regras, added } = addRegraAprendida(treino.regras_aprendidas, regraRaw);
  if (!added) {
    return regras.length >= MAX_REGRAS_APRENDIDAS && treino.regras_aprendidas.length >= MAX_REGRAS_APRENDIDAS
      ? { error: `Limite de ${MAX_REGRAS_APRENDIDAS} regras aprendidas. Apague uma para salvar outra.`, regras }
      : { success: true, added: false, regras };
  }
  const { error } = await supabase.auth.updateUser({
    data: { ia_treino: { ...treino, regras_aprendidas: regras, atualizado_em: new Date().toISOString() } },
  });
  if (error) return { error: "Não foi possível salvar a regra. Tente de novo." };
  revalidatePath("/");
  return { success: true, added: true, regras };
}

/** Apaga uma regra aprendida: sai do treino (e do prompt) na hora. */
export async function deleteBotRule(regraRaw: string): Promise<{ success?: boolean; error?: string; regras?: string[] }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };
  const treino = parseIaTreino(user.user_metadata?.ia_treino);
  const regras = removeRegraAprendida(treino.regras_aprendidas, regraRaw);
  const { error } = await supabase.auth.updateUser({
    data: { ia_treino: { ...treino, regras_aprendidas: regras, atualizado_em: new Date().toISOString() } },
  });
  if (error) return { error: "Não foi possível apagar a regra. Tente de novo." };
  revalidatePath("/");
  return { success: true, regras };
}

/** Renomeia um lead do próprio corretor (ex.: deixar só "Renata"). */
export async function renameLead(leadId: string, nameRaw: string): Promise<{ success?: boolean; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };
  const name = String(nameRaw || "").trim().slice(0, 80);
  if (!leadId || !name) return { error: "Informe o novo nome do lead." };
  const { lead, error: accessError } = await leadAccess(supabase, user, leadId);
  if (!lead) return { error: accessError };
  const { data, error } = await supabase
    .from("bancolead_leads")
    .update({ name })
    .eq("id", leadId)
    .eq("workspace_id", lead.workspace_id)
    .select("id,name")
    .single();
  if (error || !data) return { error: "Não foi possível renomear o lead. Verifique as permissões." };
  revalidatePath("/");
  return { success: true };
}

/** Edita dados de contato do lead (menu ⋯ → Editar o lead). */
export async function updateLead(
  leadId: string,
  fields: { name: string; phone: string; email: string; notes: string; dadosContratuais?: DadosContratuais },
): Promise<{ success?: boolean; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };
  const name = String(fields.name || "").trim().slice(0, 80);
  if (!leadId || !name) return { error: "Informe o nome do lead." };
  const { lead, error: accessError } = await leadAccess(supabase, user, leadId);
  if (!lead) return { error: accessError };
  const { data, error } = await supabase
    .from("bancolead_leads")
    .update({
      name,
      phone: String(fields.phone || "").replace(/\D/g, "") || null,
      email: String(fields.email || "").trim() || null,
      notes: String(fields.notes || "").trim() || null,
      /* Dados contratuais só quando vêm no formulário: edição antiga
       * (fila offline de versão anterior) não apaga o que está salvo. */
      ...(fields.dadosContratuais ? { dados_contratuais: normalizeDadosContratuais(fields.dadosContratuais) } : {}),
    })
    .eq("id", leadId)
    .eq("workspace_id", lead.workspace_id)
    .select("id")
    .single();
  if (error || !data) return { error: "Não foi possível editar o lead. Verifique as permissões." };
  revalidatePath("/");
  return { success: true };
}

/** Marca "mandei mensagem agora" para o lead (botão no cartão do BL).
 * Grava o instante; o cartão fica verde por 10 minutos. */
export async function markLastMessageSent(
  leadId: string,
  revoke = false,
  status: "humano" | "bot" = "humano",
): Promise<{ success?: boolean; error?: string; at?: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };
  if (!leadId) return { error: "Lead não informado." };
  const { lead, error: accessError } = await leadAccess(supabase, user, leadId);
  if (!lead) return { error: accessError };
  const at = new Date().toISOString();
  const { data, error } = await supabase
    .from("bancolead_leads")
    .update({ ultima_mensagem_enviada_em: revoke ? null : at, ultima_mensagem_status: revoke ? null : status })
    .eq("id", leadId)
    .eq("workspace_id", lead.workspace_id)
    .select("id")
    .single();
  if (error || !data) return { error: "Não foi possível atualizar a marcação. Tente de novo." };
  revalidatePath("/");
  return { success: true, ...(revoke ? {} : { at }) };
}

/** Cada lead tem o próprio perfil de busca: se ainda não tem (lead
 * antigo/importado), cria um vazio na hora em que o detalhe abre, sem
 * o corretor precisar pedir. O match automático passa a valer para
 * ele assim que período/pessoas/orçamento forem preenchidos. */
export async function ensureLeadProfile(leadId: string): Promise<{ success?: boolean; error?: string; profileId?: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };
  if (!leadId) return { error: "Lead não identificado." };
  const { lead, error: leadError } = await leadAccess(supabase, user, leadId);
  if (!lead) return { error: leadError };
  const { data: existing } = await supabase
    .from("lead_search_profiles").select("id").eq("lead_id", leadId).eq("modalidade", "temporada")
    .order("updated_at", { ascending: false }).limit(1).maybeSingle();
  if (existing) return { success: true, profileId: existing.id as string };
  const base = {
    workspace_id: lead.workspace_id, lead_id: leadId, modalidade: "temporada",
    localizacoes: [], hospedes: null, regras: {},
    data_checkin: null, data_checkout: null, orcamento_max: null,
    dormitorios_min: null, suites_min: null, distancia_praia_max_m: null,
    comodidades: {}, observacoes: null, status: "ativo",
  };
  let { data: created, error } = await supabase.from("lead_search_profiles")
    .insert({ ...base, created_by: lead.created_by ?? user.id }).select("id").single();
  if (error && lead.created_by && lead.created_by !== user.id) {
    ({ data: created, error } = await supabase.from("lead_search_profiles")
      .insert({ ...base, created_by: user.id }).select("id").single());
  }
  if (error || !created) return { error: "Não foi possível criar o perfil deste lead agora." };
  revalidatePath("/");
  return { success: true, profileId: created.id as string };
}

/** Adiciona/edita características da busca (menu ⋯ → Adicionar características). */
export async function updateLeadCharacteristics(
  profileId: string,
  fields: {
    locations: string; guests: string; adultos?: number; criancas?: number; checkin: string; checkout: string;
    budget: string; bedrooms: string; suites: string; beachDistance: string;
    piscina: boolean; churrasqueira: boolean; areaGourmet: boolean; servicoPraia: boolean;
    preferences: string;
  },
  leadId?: string,
): Promise<{ success?: boolean; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };
  if (fields.checkin && fields.checkout && fields.checkin >= fields.checkout) {
    return { error: "O check-out precisa ser posterior ao check-in." };
  }
  const num = (value: string) => {
    const parsed = Number(String(value || "").replace(/\./g, "").replace(",", "."));
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  };
  if (!profileId) {
    if (!leadId) return { error: "Lead não identificado para criar as informações." };
    const { lead, error: leadError } = await leadAccess(supabase, user, leadId);
    if (!lead) return { error: leadError };
    const base = {
      workspace_id: lead.workspace_id, lead_id: leadId, modalidade: "temporada",
      localizacoes: String(fields.locations || "").split(",").map((value) => value.trim()).filter(Boolean),
      hospedes: num(fields.guests),
      regras: fields.adultos != null && fields.criancas != null ? { adultos: fields.adultos, criancas: fields.criancas } : {},
      data_checkin: fields.checkin || null, data_checkout: fields.checkout || null,
      orcamento_max: num(fields.budget), dormitorios_min: num(fields.bedrooms), suites_min: num(fields.suites),
      distancia_praia_max_m: num(fields.beachDistance),
      comodidades: { piscina: !!fields.piscina, churrasqueira: !!fields.churrasqueira, area_gourmet: !!fields.areaGourmet, servico_praia: !!fields.servicoPraia },
      observacoes: String(fields.preferences || "").trim() || null, status: "ativo",
    };
    let { error } = await supabase.from("lead_search_profiles").insert({ ...base, created_by: lead.created_by ?? user.id });
    if (error && lead.created_by && lead.created_by !== user.id) {
      ({ error } = await supabase.from("lead_search_profiles").insert({ ...base, created_by: user.id }));
    }
    if (error) return { error: `Não foi possível criar as informações do pedido (${error.message}).` };
    revalidatePath("/");
    return { success: true };
  }
  // Só o dono do perfil ou do lead (ou o admin) edita as características.
  const { data: profile } = await supabase
    .from("lead_search_profiles").select("id,lead_id,created_by,workspace_id,regras").eq("id", profileId).maybeSingle();
  if (!profile) return { error: "Perfil de busca não encontrado." };
  if (!isAdminEmail(user.email) && profile.created_by !== user.id) {
    const { lead } = await leadAccess(supabase, user, profile.lead_id as string);
    if (!lead) return { error: "Esse cliente é de outro corretor. Você só pode mexer nos seus clientes." };
  }
  const workspaceId = profile.workspace_id as string;
  const { data, error } = await supabase
    .from("lead_search_profiles")
    .update({
      localizacoes: String(fields.locations || "").split(",").map((value) => value.trim()).filter(Boolean),
      hospedes: num(fields.guests),
      regras: {
        ...((profile.regras && typeof profile.regras === "object" && !Array.isArray(profile.regras)) ? profile.regras : {}),
        ...(fields.adultos != null && fields.criancas != null ? { adultos: fields.adultos, criancas: fields.criancas } : {}),
      },
      data_checkin: fields.checkin || null,
      data_checkout: fields.checkout || null,
      orcamento_max: num(fields.budget),
      dormitorios_min: num(fields.bedrooms),
      suites_min: num(fields.suites),
      distancia_praia_max_m: num(fields.beachDistance),
      comodidades: {
        piscina: !!fields.piscina,
        churrasqueira: !!fields.churrasqueira,
        area_gourmet: !!fields.areaGourmet,
        servico_praia: !!fields.servicoPraia,
      },
      observacoes: String(fields.preferences || "").trim() || null,
    })
    .eq("id", profileId)
    .eq("workspace_id", workspaceId)
    .select("id")
    .single();
  if (error || !data) return { error: "Não foi possível salvar as características. Verifique as permissões." };
  revalidatePath("/");
  return { success: true };
}

/** Pedido finalizado: arquiva o lead (sai da lista principal, vai para
 * Pedidos finalizados) e pausa o bot. Reabrir volta para a lista. */
export async function setLeadFinished(
  leadId: string,
  phoneRaw: string,
  finished: boolean,
  outcome?: string,
): Promise<{ success?: boolean; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };
  if (!leadId) return { error: "Lead não identificado." };
  const { lead, error: accessError } = await leadAccess(supabase, user, leadId);
  if (!lead) return { error: accessError };
  const status = finished ? "finalizado" : "ativo";
  const allowedOutcomes = new Set(["negocio_fechado","desistiu_viagem","fechou_outro_imovel","fechou_com_outro","sem_resposta","orcamento_incompativel","sem_imovel_compativel","datas_indisponiveis","outro"]);
  if (finished && outcome && !allowedOutcomes.has(outcome)) return { error: "Desfecho inválido." };
  const outcomeFields = finished ? { resultado_finalizacao: outcome || null, resultado_finalizacao_at: new Date().toISOString() } : { resultado_finalizacao: null, resultado_finalizacao_at: null };
  // Perfis do lead SEM filtrar por workspace: perfil antigo pode estar com
  // workspace divergente do lead, e o update filtrado voltava 0 linhas —
  // era o "Verifique as permissões" ao finalizar (Marilda/Pontes, 18/12).
  // Quem pode mexer já foi conferido no leadAccess (dono ou admin).
  const { data: profiles } = await supabase
    .from("lead_search_profiles").select("id").eq("lead_id", leadId);
  if (profiles?.length) {
    const { data, error } = await supabase
      .from("lead_search_profiles").update({ status, ...outcomeFields }).eq("lead_id", leadId).select("id");
    if (error) return { error: `Não foi possível arquivar o pedido (${error.message}).` };
    if (!data?.length) {
      return { error: "Não foi possível arquivar o pedido: o perfil de busca existe, mas o banco não deixou atualizar (permissão/RLS do lead_search_profiles)." };
    }
  } else {
    // Lead sem perfil de busca (importado/antigo): cria o perfil já com o
    // status, senão finalizar nunca sai do lugar.
    const base = {
      workspace_id: lead.workspace_id, lead_id: leadId, modalidade: "temporada",
      localizacoes: [] as string[], comodidades: {}, regras: {}, status, ...outcomeFields,
    };
    let { error } = await supabase.from("lead_search_profiles")
      .insert({ ...base, created_by: lead.created_by ?? user.id });
    if (error && lead.created_by && lead.created_by !== user.id) {
      ({ error } = await supabase.from("lead_search_profiles")
        .insert({ ...base, created_by: user.id }));
    }
    if (error) return { error: `Não foi possível arquivar o pedido (${error.message}).` };
  }
  if (finished && botPhone(phoneRaw)) {
    // Pedido encerrado não recebe resposta automática.
    await setBotActive(phoneRaw, false).catch(() => undefined);
  }
  if (finished) {
    // Push: pedido finalizado avisa o dono e o admin (menos quem
    // finalizou). Só aviso — nunca envia WhatsApp.
    after(() => notifyLeadEvent({
      type: "finalizado", leadId, leadName: lead.name,
      ownerId: lead.created_by, actorId: user.id, userClient: supabase,
    }).catch(() => undefined));
  }
  revalidatePath("/");
  return { success: true };
}

export type BotAllResult = {
  success?: boolean; active?: boolean; requested?: boolean;
  alterados?: number; falhas?: number;
  excluidos?: { nome: string; motivo: string }[];
  excluidosTotal?: number; excluidosFinalizados?: number; excluidosTelefone?: number;
  error?: string;
};

/** Chavinha geral "Bot (todas)" (I/O), só admin: ação em massa sobre as
 * chavinhas individuais, no servidor do BancoImob (set-all). Ligar ativa
 * todos os elegíveis (não finalizados, telefone completo); desligar pausa
 * todos. NÃO é uma trava por cima: o estado efetivo de cada lead é só o
 * bot_pausado dele, então ligar um lead individual faz ele responder mesmo
 * com os outros desligados. A posição da geral na tela é derivada dos
 * individuais (ligada só quando todos os elegíveis estão ligados). */
export async function setBotAll(active: boolean): Promise<BotAllResult> {
  try {
    const { status, data } = await botControl("", { method: "POST", body: { action: "set-all", active } });
    if (status !== 200) return { error: typeof data.error === "string" ? data.error : "Não foi possível mudar o estado do bot." };
    revalidatePath("/");
    const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
    return {
      success: true,
      active: data.active === true,
      requested: data.requested === true,
      alterados: num(data.alterados),
      falhas: num(data.falhas),
      excluidos: Array.isArray(data.excluidos)
        ? (data.excluidos as Record<string, unknown>[]).map((item) => ({
            nome: typeof item?.nome === "string" ? item.nome : "Lead sem nome",
            motivo: typeof item?.motivo === "string" ? item.motivo : "não elegível",
          }))
        : [],
      excluidosTotal: num(data.excluidos_total),
      excluidosFinalizados: num(data.excluidos_finalizados),
      excluidosTelefone: num(data.excluidos_telefone),
    };
  } catch {
    return { error: "Não consegui falar com o BancoImob para mudar o estado do bot. Tente de novo." };
  }
}

/** Termos de uso v1: aceite gravado na própria conta, sem migration.
 * Quem já aceitou a versão atual não vê o modal de novo. */
export async function acceptTerms(): Promise<{ success?: boolean; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };
  const { error } = await supabase.auth.updateUser({
    data: { termos_aceite: { versao: 1, aceito_em: new Date().toISOString() } },
  });
  if (error) return { error: "Não foi possível registrar o aceite agora. Tente de novo." };
  revalidatePath("/");
  return { success: true };
}

export type LeadSyncState = {
  error?: string;
  code?: "auth" | "notfound" | "access";
  lead?: { name: string; phone: string; email: string; notes: string; dadosContratuais: DadosContratuais };
  finished?: boolean;
  features?: {
    locations: string; guests: string; checkin: string; checkout: string;
    budget: string; bedrooms: string; suites: string; beachDistance: string;
    piscina: boolean; churrasqueira: boolean; areaGourmet: boolean; servicoPraia: boolean;
    preferences: string;
  };
};

/** Estado atual do lead no servidor, no mesmo formato dos formulários.
 * A sincronização offline compara base × servidor × desejado: se o
 * servidor mudou no meio, o servidor vence (pendência descartada). */
export async function getLeadSyncState(leadId: string): Promise<LeadSyncState> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente.", code: "auth" };
  const { data: lead } = await supabase
    .from("bancolead_leads").select("id,name,phone,email,notes,created_by,workspace_id,dados_contratuais")
    .eq("id", leadId).maybeSingle();
  if (!lead) return { error: "Lead não encontrado.", code: "notfound" };
  if (!isAdminEmail(user.email) && lead.created_by !== user.id) {
    return { error: "Esse cliente é de outro corretor.", code: "access" };
  }
  const { data: profile } = await supabase
    .from("lead_search_profiles")
    .select("status,localizacoes,hospedes,data_checkin,data_checkout,orcamento_max,dormitorios_min,suites_min,distancia_praia_max_m,comodidades,observacoes,regras")
    .eq("lead_id", leadId).eq("workspace_id", lead.workspace_id)
    .order("updated_at", { ascending: false }).limit(1).maybeSingle();
  const comodidades = (profile?.comodidades || {}) as Record<string, unknown>;
  const str = (value: unknown) => (value == null ? "" : String(value));
  return {
    lead: {
      name: str(lead.name), phone: str(lead.phone).replace(/\D/g, ""),
      email: str(lead.email), notes: str(lead.notes),
      dadosContratuais: normalizeDadosContratuais(lead.dados_contratuais),
    },
    finished: profile?.status === "finalizado",
    features: profile ? {
      locations: Array.isArray(profile.localizacoes) ? profile.localizacoes.join(", ") : "",
      ...(profile.regras && typeof profile.regras === "object" && "adultos" in profile.regras && "criancas" in profile.regras && profile.regras.adultos != null && profile.regras.criancas != null
        ? { adultos: Number(profile.regras.adultos), criancas: Number(profile.regras.criancas) } : {}),
      guests: str(profile.hospedes), checkin: str(profile.data_checkin),
      checkout: str(profile.data_checkout), budget: str(profile.orcamento_max),
      bedrooms: str(profile.dormitorios_min), suites: str(profile.suites_min),
      beachDistance: str(profile.distancia_praia_max_m),
      piscina: comodidades.piscina === true, churrasqueira: comodidades.churrasqueira === true,
      areaGourmet: comodidades.area_gourmet === true, servicoPraia: comodidades.servico_praia === true,
      preferences: str(profile.observacoes),
    } : undefined,
  };
}

/* Transmissão: registra destinatários para saber quem respondeu
 * depois (Andre 28/12/2026). Só leads entram no registro — a lista
 * "todo meu WhatsApp" continua transitória para quem não é lead. */
const canonPhone = (v: string) => {
  const d = String(v || "").replace(/\D/g, "");
  return d.length <= 11 && d ? "55" + d : d;
};

export async function registrarTransmissao(
  mensagem: string,
  destinatarios: { leadId?: string | null; nome: string; telefone: string }[],
): Promise<{ success?: boolean; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };
  const rows = destinatarios
    .map((d) => ({ lead_id: d.leadId || null, nome: String(d.nome || "").slice(0, 120), telefone: canonPhone(d.telefone) }))
    .filter((d) => d.telefone.length >= 12);
  if (!rows.length) return { success: true };
  const { data: transmissao, error } = await supabase
    .from("bancolead_transmissoes")
    .insert({ created_by: user.id, mensagem: String(mensagem || "").slice(0, 2000), total: rows.length })
    .select("id").single();
  if (error || !transmissao) {
    console.error("[BL transmissão] registrarTransmissao falhou:", error?.message || "sem linha");
    return { error: "Não consegui registrar a transmissão." };
  }
  const { error: destError } = await supabase
    .from("bancolead_transmissao_destinatarios")
    .insert(rows.map((r) => ({ ...r, transmissao_id: transmissao.id })));
  if (destError) {
    console.error("[BL transmissão] registrar destinatários falhou:", destError.message);
    return { error: "Não consegui registrar os destinatários." };
  }
  return { success: true };
}

export type UltimaTransmissao = {
  em: string; total: number;
  respondidos: { nome: string; leadId: string | null; telefone: string; respondeuEm: string }[];
};

export async function ultimaTransmissao(): Promise<{ transmissao?: UltimaTransmissao | null; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };
  const { data: transmissao } = await supabase
    .from("bancolead_transmissoes")
    .select("id,total,created_at")
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!transmissao) return { transmissao: null };
  const { data: dests } = await supabase
    .from("bancolead_transmissao_destinatarios")
    .select("id,lead_id,nome,telefone,enviado_em,respondeu_em")
    .eq("transmissao_id", transmissao.id);
  const rows = dests || [];
  /* Reconcilia: conversa do lead atualizada depois do envio conta
   * como resposta, mesmo se a marcação do webhook não tiver pego. */
  const pendentes = rows.filter((r) => !r.respondeu_em && r.lead_id);
  if (pendentes.length) {
    const { data: profiles } = await supabase
      .from("lead_search_profiles")
      .select("lead_id,regras")
      .in("lead_id", pendentes.map((r) => r.lead_id as string));
    const atualizadoPorLead = new Map<string, string>();
    (profiles || []).forEach((p) => {
      const regras = p.regras && typeof p.regras === "object" ? p.regras as Record<string, unknown> : {};
      const em = typeof regras.whatsapp_atualizado_em === "string" ? regras.whatsapp_atualizado_em : "";
      if (em) atualizadoPorLead.set(p.lead_id as string, em);
    });
    for (const row of pendentes) {
      const em = atualizadoPorLead.get(row.lead_id as string);
      if (em && new Date(em).getTime() > new Date(row.enviado_em as string).getTime()) {
        row.respondeu_em = em;
        await supabase.from("bancolead_transmissao_destinatarios")
          .update({ respondeu_em: em }).eq("id", row.id).is("respondeu_em", null);
      }
    }
  }
  return {
    transmissao: {
      em: transmissao.created_at as string,
      total: (transmissao.total as number) || rows.length,
      respondidos: rows
        .filter((r) => r.respondeu_em)
        .sort((a, b) => String(a.respondeu_em).localeCompare(String(b.respondeu_em)))
        .map((r) => ({ nome: r.nome as string, leadId: (r.lead_id as string | null) || null, telefone: r.telefone as string, respondeuEm: r.respondeu_em as string })),
    },
  };
}

/** Catálogo interno para o botão "Enviar lead" (Andre, 01/01/2027):
 * imóveis ativos com apelido interno, proprietário e WhatsApp do
 * proprietário, para montar o card do lead. Apelido/proprietário são
 * internos — a leitura vai com a sessão de quem está logado e as
 * policies de equipe/escopo de mare_imoveis travam as linhas (fora da
 * equipe lê 0); o WhatsApp vem da função mare_owner_whatsapp, que só
 * devolve nome + número de quem a conta já pode ver no BancoImob. */
export type EnviarLeadImovel = {
  id: string; codigo: string | null; titulo: string;
  bairro: string | null; cidade: string | null;
  capacidade: number | null; suites: number | null; distanciaPraia: number | null;
  apelido: string | null; proprietario: string | null; proprietarioWhatsapp: string | null;
};

export async function getEnviarLeadCatalogo(): Promise<{ imoveis?: EnviarLeadImovel[]; error?: string }> {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Sua sessão expirou. Entre novamente." };
  const [imoveisResult, ownersResult] = await Promise.all([
    supabase.from("mare_imoveis")
      .select("id,codigo,titulo,bairro,cidade,capacidade,suites,distancia_praia,apelido_privado,proprietario")
      .eq("ativo", true).order("codigo"),
    supabase.rpc("mare_owner_whatsapp"),
  ]);
  if (imoveisResult.error) return { error: "Não consegui ler o catálogo agora. Tente de novo." };
  /* Nome + WhatsApp do perfil do proprietário: o nome que vai pro
   * card é o do perfil casado (mare_owner_whatsapp), não só a grafia
   * solta em mare_imoveis.proprietario. */
  const perfilPorProprietario = new Map<string, { nome: string; whatsapp: string }>();
  ((ownersResult.data || []) as { owner_name: string; whatsapp: string }[]).forEach((owner) => {
    const nome = owner.owner_name.trim();
    if (nome) perfilPorProprietario.set(nome.toLowerCase(), { nome, whatsapp: owner.whatsapp });
  });
  const imoveis = ((imoveisResult.data || []) as Record<string, unknown>[]).map((row) => {
    const proprietarioCadastro = typeof row.proprietario === "string" && row.proprietario.trim() ? row.proprietario.trim() : null;
    const perfil = proprietarioCadastro ? perfilPorProprietario.get(proprietarioCadastro.toLowerCase()) : undefined;
    const proprietario = perfil?.nome || proprietarioCadastro;
    return {
      id: String(row.id),
      codigo: typeof row.codigo === "string" ? row.codigo : null,
      titulo: String(row.titulo || "Imóvel do catálogo"),
      bairro: typeof row.bairro === "string" ? row.bairro : null,
      cidade: typeof row.cidade === "string" ? row.cidade : null,
      capacidade: typeof row.capacidade === "number" ? row.capacidade : null,
      suites: typeof row.suites === "number" ? row.suites : null,
      distanciaPraia: typeof row.distancia_praia === "number" ? row.distancia_praia : null,
      apelido: typeof row.apelido_privado === "string" && row.apelido_privado.trim() ? row.apelido_privado.trim() : null,
      proprietario,
      proprietarioWhatsapp: perfil?.whatsapp || null,
    };
  });
  return { imoveis };
}
