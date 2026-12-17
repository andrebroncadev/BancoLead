import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isAdminEmail } from "@/lib/equipe";

export const runtime = "nodejs";

/**
 * GET /api/whatsapp-history?profileId=...
 *
 * Histórico completo da conversa do WhatsApp para um perfil.
 * As tabelas whatsapp_bot_conversations / whatsapp_bot_messages têm RLS
 * service_role only: a sessão do usuário NÃO consegue lê-las diretamente.
 * Sem SUPABASE_SERVICE_ROLE_KEY (ou SUPABASE_SECRET_KEY) configurada, a rota
 * responde { available: false, messages: [] } sem erro — a UI segue usando
 * apenas as últimas mensagens sincronizadas em lead_search_profiles.regras.
 */
export async function GET(request: Request) {
  const profileId = new URL(request.url).searchParams.get("profileId");
  if (!profileId) return NextResponse.json({ available: false, messages: [] });

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ available: false, messages: [] }, { status: 401 });

  const { data: profile } = await supabase
    .from("lead_search_profiles")
    .select("regras,created_by,lead_id")
    .eq("id", profileId)
    .single();
  // Histórico só para o dono do perfil ou do lead (ou o admin).
  if (profile && !isAdminEmail(user.email) && profile.created_by !== user.id) {
    const { data: lead } = await supabase
      .from("bancolead_leads").select("id,created_by").eq("id", profile.lead_id).maybeSingle();
    if (!lead || lead.created_by !== user.id) return NextResponse.json({ available: false, messages: [] });
  }
  const regras = (profile?.regras && typeof profile.regras === "object" ? profile.regras : {}) as Record<string, unknown>;
  const conversationKey = typeof regras.whatsapp_conversation_key === "string" ? regras.whatsapp_conversation_key : null;
  if (!conversationKey) return NextResponse.json({ available: false, messages: [] });

  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!serviceKey || !url) return NextResponse.json({ available: false, messages: [] });

  try {
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
    const { data: conversation } = await admin
      .from("whatsapp_bot_conversations")
      .select("id")
      .eq("conversation_key", conversationKey)
      .maybeSingle();
    if (!conversation?.id) return NextResponse.json({ available: false, messages: [] });

    const { data: rows, error } = await admin
      .from("whatsapp_bot_messages")
      .select("*")
      .eq("conversation_id", conversation.id)
      .order("created_at", { ascending: false })
      .limit(20);
    if (error || !rows) return NextResponse.json({ available: false, messages: [] });

    const messages = rows
      .map((row) => {
        const record = row as Record<string, unknown>;
        const message = typeof record.message === "string" ? record.message
          : typeof record.body === "string" ? record.body
          : typeof record.content === "string" ? record.content
          : typeof record.text === "string" ? record.text : "";
        const role = typeof record.role === "string" ? record.role
          : record.from_user === true || record.direction === "inbound" ? "cliente" : "atendente";
        const createdAt = typeof record.created_at === "string" ? record.created_at : null;
        return { role, message, created_at: createdAt };
      })
      .filter((item) => item.message.length > 0)
      .reverse();
    return NextResponse.json({ available: true, messages });
  } catch {
    return NextResponse.json({ available: false, messages: [] });
  }
}
