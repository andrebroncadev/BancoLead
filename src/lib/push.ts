import * as webpush from "web-push";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ADMIN_EMAIL, normalizeEmail } from "@/lib/equipe";

/**
 * Web Push do BancoLead (gratuito, VAPID próprio do BL).
 *
 * - Chave privada VAPID só em variável de ambiente da Vercel
 *   (VAPID_PRIVATE_KEY); a pública (VAPID_PUBLIC_KEY) vai pro cliente
 *   pela rota /api/push/config. Sem as variáveis, tudo vira no-op.
 * - Assinaturas na tabela compartilhada push_subscriptions, separadas
 *   pela coluna app='bancolead' (o BancoImob usa a mesma tabela com
 *   app='bancoimob' e outro par VAPID). Código tolerante: tabela
 *   ausente ou sem as colunas opcionais (user_email/user_agent) não
 *   quebra nada — só não notifica.
 * - Quem recebe: o dono do lead (created_by) e o admin
 *   (andrebronca60@gmail.com, recebe tudo). Quem fez a ação não
 *   recebe o próprio aviso (anti-spam). Érica só recebe os dela.
 * - Envio server-side: service_role quando SUPABASE_SERVICE_ROLE_KEY
 *   existe no projeto; senão usa a sessão de quem disparou, e a RLS
 *   libera a leitura das assinaturas do app para a equipe (ver
 *   migration em supabase/migrations/).
 * - Push é só aviso: nunca envia WhatsApp nem religa o bot.
 */

export const PUSH_APP = "bancolead";

export type PushEventType = "lead_novo" | "qualificado" | "saiu_do_bot" | "aviso" | "finalizado" | "promessa" | "teste";

export type PushPayload = {
  title: string;
  body: string;
  /** Rota aberta ao tocar na notificação (ex.: "/?lead=<id>"). */
  url: string;
  /** Mesma tag = notificação nova substitui a anterior no aparelho. */
  tag: string;
};

/** Anti-spam (regra do Andre): evento de intenção forte sempre na
 * hora, sem cooldown (lead novo, qualificado ⚑, pedido finalizado).
 * Sem push de mensagem nova no WhatsApp (Andre, 01/01/2027): o
 * próprio WhatsApp avisa; o aviso do bot é só "atendimento saiu
 * do bot", uma vez na transição em que a chavinha desliga. Em
 * memória por instância
 * (best effort); a tag igual também colapsa no aparelho. */
const COOLDOWN_MS: Record<PushEventType, number> = {
  lead_novo: 0,
  qualificado: 0,
  saiu_do_bot: 0,
  aviso: 0,
  finalizado: 0,
  promessa: 0,
  teste: 0,
};

const cooldowns: Map<string, number> =
  (globalThis as { __blPushCooldowns?: Map<string, number> }).__blPushCooldowns ??
  ((globalThis as { __blPushCooldowns?: Map<string, number> }).__blPushCooldowns = new Map());

export function vapidPublicKey(): string | null {
  return process.env.VAPID_PUBLIC_KEY?.trim() || null;
}

function vapidConfigured(): boolean {
  const publicKey = vapidPublicKey();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || `mailto:${ADMIN_EMAIL}`;
  if (!publicKey || !privateKey) return false;
  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    return true;
  } catch {
    return false;
  }
}

/** Cliente service_role, se a chave estiver configurada no projeto. */
export function pushServiceClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !serviceKey) return null;
  return createClient(url, serviceKey, { auth: { persistSession: false } });
}

type SubscriptionRow = {
  endpoint: string;
  p256dh: string;
  auth: string;
  user_id: string | null;
  user_email?: string | null;
};

async function loadSubscriptions(client: SupabaseClient): Promise<SubscriptionRow[]> {
  const full = await client
    .from("push_subscriptions")
    .select("endpoint,p256dh,auth,user_id,user_email")
    .eq("app", PUSH_APP);
  if (!full.error && full.data) return full.data as SubscriptionRow[];
  // Tabela criada pela frente do BI sem user_email (ou ausente): tenta o
  // mínimo. Sem user_email o admin só é achado quando é o dono do lead.
  const minimal = await client
    .from("push_subscriptions")
    .select("endpoint,p256dh,auth,user_id")
    .eq("app", PUSH_APP);
  if (!minimal.error && minimal.data) return minimal.data as SubscriptionRow[];
  return [];
}

async function sendToRow(
  client: SupabaseClient | null,
  row: SubscriptionRow,
  payload: PushPayload,
  ttlSeconds: number,
): Promise<boolean> {
  try {
    await webpush.sendNotification(
      { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
      JSON.stringify(payload),
      { TTL: ttlSeconds, urgency: "high" },
    );
    return true;
  } catch (err) {
    const status = (err as { statusCode?: number })?.statusCode;
    if (client && (status === 404 || status === 410)) {
      // Assinatura morta (app desinstalado/permissão revogada): limpa.
      await client.from("push_subscriptions").delete()
        .eq("app", PUSH_APP).eq("endpoint", row.endpoint)
        .then(() => undefined, () => undefined);
    }
    return false;
  }
}

export type NotifyLeadEventInput = {
  type: PushEventType;
  leadId?: string | null;
  leadName?: string | null;
  /** Dono do lead (bancolead_leads.created_by). */
  ownerId?: string | null;
  /** Quem fez a ação: não recebe o próprio aviso. */
  actorId?: string | null;
  title?: string;
  body?: string;
  url?: string;
  /** Sessão de quem disparou (quando não há service_role). */
  userClient?: SupabaseClient | null;
  /** Assinaturas encaminhadas pelo BancoImob em chamada server-to-server autenticada. */
  forwardedSubscriptions?: SubscriptionRow[];
};

const DEFAULT_TEXT: Record<Exclude<PushEventType, "teste">, (name: string) => { title: string; body: string }> = {
  lead_novo: (name) => ({ title: "Lead novo no BancoLead", body: `${name} acabou de ser cadastrado.` }),
  qualificado: (name) => ({ title: "⚑ Cliente qualificado", body: `${name} qualificou para um imóvel. Toque para abrir o lead.` }),
  saiu_do_bot: (name) => ({ title: "Atendimento saiu do bot", body: `${name} saiu do bot. Toque para abrir o lead.` }),
  aviso: (name) => ({ title: "BancoLead", body: `${name}. Toque para abrir o lead.` }),
  promessa: (name) => ({ title: "📌 Promessa pendente", body: `O bot prometeu algo para ${name}. Toque para ver o que buscar.` }),
  finalizado: (name) => ({ title: "Pedido finalizado", body: `O pedido de ${name} foi marcado como finalizado.` }),
};

/** Notifica dono do lead + admin (menos quem fez a ação). Nunca lança. */
export async function notifyLeadEvent(input: NotifyLeadEventInput): Promise<{ sent: number; reason?: string }> {
  try {
    if (!vapidConfigured()) return { sent: 0, reason: "vapid_nao_configurado" };
    const client = pushServiceClient() || input.userClient || null;
    const rows = Array.isArray(input.forwardedSubscriptions)
      ? input.forwardedSubscriptions
      : client ? await loadSubscriptions(client) : [];
    if (!rows.length) return { sent: 0, reason: client ? "sem_assinaturas_ou_tabela" : "sem_cliente_supabase" };

    const recipients = rows.filter((row) => {
      if (input.actorId && row.user_id === input.actorId) return false;
      if (input.ownerId && row.user_id === input.ownerId) return true;
      if (normalizeEmail(row.user_email) === ADMIN_EMAIL) return true;
      return false;
    });
    if (!recipients.length) return { sent: 0, reason: "sem_destinatarios" };

    const name = (input.leadName || "Um lead").trim() || "Um lead";
    const fallback = input.type === "teste"
      ? { title: "BancoLead", body: "Notificações ativadas neste aparelho." }
      : DEFAULT_TEXT[input.type](name);
    const payload: PushPayload = {
      title: (input.title || fallback.title).slice(0, 80),
      body: (input.body || fallback.body).slice(0, 180),
      url: input.url || (input.leadId
        ? `/?${input.type === "finalizado" ? "view=finalizados&" : ""}lead=${encodeURIComponent(input.leadId)}`
        : "/"),
      tag: `bl-${input.type}-${input.leadId || "geral"}`,
    };
    const ttl = 24 * 60 * 60;
    const cooldown = COOLDOWN_MS[input.type];
    const now = Date.now();

    // Cooldown por pessoa+alvo (não por aparelho): agrupa as
    // assinaturas de cada pessoa e decide uma vez por pessoa.
    const byPerson = new Map<string, SubscriptionRow[]>();
    for (const row of recipients) {
      const person = row.user_id || normalizeEmail(row.user_email) || row.endpoint;
      byPerson.set(person, [...(byPerson.get(person) || []), row]);
    }
    let sent = 0;
    await Promise.all([...byPerson.entries()].map(async ([person, rows]) => {
      const key = `${person}|${input.type}|${input.leadId || ""}`;
      const last = cooldowns.get(key) || 0;
      if (cooldown > 0 && now - last < cooldown) return;
      cooldowns.set(key, now);
      const results = await Promise.all(rows.map((row) => sendToRow(client, row, payload, ttl)));
      sent += results.filter(Boolean).length;
    }));
    return { sent };
  } catch {
    return { sent: 0, reason: "erro_interno" };
  }
}

/** Aviso de boas-vindas/teste para a assinatura recém-gravada. */
export async function sendWelcomePush(sub: { endpoint: string; p256dh: string; auth: string }): Promise<boolean> {
  try {
    if (!vapidConfigured()) return false;
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify({
        title: "BancoLead",
        body: "Notificações ativadas neste aparelho. Lead novo e atendimento que sai do bot chegam por aqui.",
        url: "/",
        tag: "bl-teste",
      } satisfies PushPayload),
      { TTL: 60 * 60, urgency: "high" },
    );
    return true;
  } catch {
    return false;
  }
}

export type SaveSubscriptionResult = { ok: boolean; created: boolean; tableMissing?: boolean };

/** Grava/atualiza a assinatura do aparelho para a conta logada.
 * Tolerante a tabela sem colunas opcionais e a unique só em endpoint. */
export async function saveSubscription(
  client: SupabaseClient,
  user: { id: string; email?: string | null },
  sub: { endpoint: string; p256dh: string; auth: string },
  userAgent: string | null,
): Promise<SaveSubscriptionResult> {
  const base = {
    app: PUSH_APP,
    endpoint: sub.endpoint,
    p256dh: sub.p256dh,
    auth: sub.auth,
    user_id: user.id,
  };
  const full = { ...base, user_email: normalizeEmail(user.email) || null, user_agent: userAgent };

  const isMissingTable = (error: { code?: string; message?: string } | null) =>
    !!error && (error.code === "42P01" || error.code === "PGRST205" || /push_subscriptions/.test(error.message || ""));

  // Já existe neste aparelho/app? Atualiza (troca de conta no mesmo
  // aparelho reassina para quem está logado agora).
  const existing = await client.from("push_subscriptions")
    .select("endpoint").eq("app", PUSH_APP).eq("endpoint", sub.endpoint).maybeSingle();
  if (existing.error && isMissingTable(existing.error)) return { ok: false, created: false, tableMissing: true };

  if (existing.data) {
    let { error } = await client.from("push_subscriptions").update(full)
      .eq("app", PUSH_APP).eq("endpoint", sub.endpoint);
    if (error) {
      ({ error } = await client.from("push_subscriptions").update(base)
        .eq("app", PUSH_APP).eq("endpoint", sub.endpoint));
    }
    // RLS pode barrar atualizar linha de outra conta no mesmo aparelho:
    // nesse caso apaga a própria (se houver) e insere de novo.
    if (error) {
      await client.from("push_subscriptions").delete()
        .eq("app", PUSH_APP).eq("endpoint", sub.endpoint).eq("user_id", user.id)
        .then(() => undefined, () => undefined);
      const retry = await insertRow(client, full, base);
      return { ok: !retry.error, created: !retry.error, tableMissing: isMissingTable(retry.error) };
    }
    return { ok: true, created: false };
  }

  const inserted = await insertRow(client, full, base);
  if (!inserted.error) return { ok: true, created: true };
  if (isMissingTable(inserted.error)) return { ok: false, created: false, tableMissing: true };
  // Conflito de unique só em endpoint (linha do outro app/conta): tenta
  // atualizar a linha deste app; se não der, reporta falha honesta.
  const { error } = await client.from("push_subscriptions").update(base)
    .eq("app", PUSH_APP).eq("endpoint", sub.endpoint);
  return { ok: !error, created: false };
}

async function insertRow(
  client: SupabaseClient,
  full: Record<string, unknown>,
  base: Record<string, unknown>,
): Promise<{ error: { code?: string; message?: string } | null }> {
  const first = await client.from("push_subscriptions").insert(full);
  if (!first.error) return { error: null };
  // Coluna opcional ausente na tabela da outra frente: insere o mínimo.
  if (/column|schema cache/i.test(first.error.message || "")) {
    const second = await client.from("push_subscriptions").insert(base);
    return { error: second.error };
  }
  return { error: first.error };
}

export async function deleteSubscription(
  client: SupabaseClient,
  userId: string,
  endpoint: string,
): Promise<boolean> {
  const { error } = await client.from("push_subscriptions").delete()
    .eq("app", PUSH_APP).eq("endpoint", endpoint).eq("user_id", userId);
  return !error;
}
