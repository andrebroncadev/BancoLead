import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { notifyLeadEvent, pushServiceClient, type PushEventType } from "@/lib/push";

export const runtime = "nodejs";

/**
 * POST /api/push/notify — eventos que nascem fora do BancoLead
 * (bot no BancoImob: atendimento saiu do bot, lead novo vindo do
 * WhatsApp) avisam por aqui. Sem push de mensagem nova (Andre,
 * 01/01/2027): o próprio WhatsApp já avisa.
 *
 * Protegido pelo segredo compartilhado PUSH_NOTIFY_SECRET no header
 * x-push-secret. Só gera aviso push: nunca envia WhatsApp nem mexe
 * no bot. Precisa de SUPABASE_SERVICE_ROLE_KEY no projeto para ler
 * as assinaturas (não há sessão de usuário nesta chamada).
 *
 * Body: { type, leadId?, leadName?, ownerId?, actorId?, title?, body?, url? }
 * Sem ownerId/leadName, busca no lead (bancolead_leads) pelo leadId.
 */

const TYPES: PushEventType[] = ["lead_novo", "qualificado", "saiu_do_bot", "aviso", "finalizado", "promessa"];

function secretOk(request: Request): boolean {
  const expected = process.env.PUSH_NOTIFY_SECRET?.trim();
  const given = request.headers.get("x-push-secret")?.trim() || "";
  if (!expected || !given || expected.length !== given.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(given));
}

const str = (value: unknown, max = 200) =>
  typeof value === "string" && value.trim() ? value.trim().slice(0, max) : null;

export async function POST(request: Request) {
  if (!secretOk(request)) {
    return NextResponse.json({ ok: false, error: "nao_autorizado" }, { status: 401 });
  }
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const type = TYPES.includes(body.type as PushEventType) ? (body.type as PushEventType) : null;
  if (!type) return NextResponse.json({ ok: false, error: "tipo_invalido" }, { status: 400 });

  const leadId = str(body.leadId, 64);
  let leadName = str(body.leadName, 80);
  let ownerId = str(body.ownerId, 64);

  if (leadId && (!leadName || !ownerId)) {
    const service = pushServiceClient();
    if (service) {
      const { data: lead } = await service
        .from("bancolead_leads").select("name,created_by").eq("id", leadId).maybeSingle();
      if (lead) {
        leadName = leadName || (typeof lead.name === "string" ? lead.name : null);
        ownerId = ownerId || (typeof lead.created_by === "string" ? lead.created_by : null);
      }
    }
  }

  // O BancoImob encaminha as assinaturas BL por este canal protegido
  // porque a chave de serviço não fica duplicada no projeto BancoLead.
  const forwardedSubscriptions = Array.isArray(body.subscriptions)
    ? body.subscriptions.slice(0, 100).flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const row = item as Record<string, unknown>;
        const endpoint = str(row.endpoint, 2048);
        const p256dh = str(row.p256dh, 512);
        const auth = str(row.auth, 512);
        if (!endpoint?.startsWith("https://") || !p256dh || !auth) return [];
        return [{
          endpoint,
          p256dh,
          auth,
          user_id: str(row.user_id, 64),
          user_email: str(row.user_email, 160),
        }];
      })
    : undefined;

  const result = await notifyLeadEvent({
    type,
    leadId,
    leadName,
    ownerId,
    actorId: str(body.actorId, 64),
    title: str(body.title, 80) || undefined,
    body: str(body.body, 180) || undefined,
    url: str(body.url, 300) || undefined,
    forwardedSubscriptions,
  });
  return NextResponse.json({ ok: true, sent: result.sent, ...(result.reason ? { reason: result.reason } : {}) });
}
