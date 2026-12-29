/* Push do BancoLead sem passar pelo BancoImob (independência do BL,
 * Andre 28/12/2026): os eventos do bot/e-mail avisam direto pelo
 * notifyLeadEvent daqui (VAPID próprio do BL, assinaturas
 * app='bancolead'). Antes o BI encaminhava as assinaturas por HTTP
 * com segredo compartilhado; esse canal segue existindo como reserva
 * para os eventos que ainda nascem no BI. */
import { notifyLeadEvent } from "../push";

export async function notifyBancoLead(payload) {
  try {
    let ownerId = payload?.ownerId || null;
    const base = String(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/+$/, "");
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "";
    if (!ownerId && payload?.leadId && base && key) {
      const r = await fetch(
        base + "/rest/v1/bancolead_leads?id=eq." + encodeURIComponent(payload.leadId) + "&select=created_by&limit=1",
        { headers: { apikey: key, Authorization: "Bearer " + key }, signal: AbortSignal.timeout(3000) }
      ).catch(() => null);
      if (r?.ok) {
        const rows = await r.json().catch(() => []);
        ownerId = rows?.[0]?.created_by || null;
      }
    }
    await notifyLeadEvent({ ...payload, ownerId });
  } catch { /* push é bônus: nunca quebra o atendimento */ }
}
