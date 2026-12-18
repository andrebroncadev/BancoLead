import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isTeamEmail } from "@/lib/equipe";
import { deleteSubscription, saveSubscription, sendWelcomePush } from "@/lib/push";

export const runtime = "nodejs";

/**
 * POST   /api/push/subscribe { endpoint, keys: { p256dh, auth } }
 * DELETE /api/push/subscribe { endpoint }
 *
 * Grava/remove a assinatura Web Push deste aparelho para a conta
 * logada (só equipe). Na primeira gravação manda um aviso de teste
 * para a pessoa confirmar que chegou.
 */

type Body = { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };

function parseEndpoint(body: Body): string | null {
  const endpoint = typeof body.endpoint === "string" ? body.endpoint.trim() : "";
  if (!endpoint || endpoint.length > 2048 || !endpoint.startsWith("https://")) return null;
  return endpoint;
}

async function teamUser() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user || !isTeamEmail(user.email)) return { supabase, user: null };
  return { supabase, user };
}

export async function POST(request: Request) {
  const { supabase, user } = await teamUser();
  if (!user) return NextResponse.json({ ok: false, error: "sessao" }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as Body;
  const endpoint = parseEndpoint(body);
  const p256dh = typeof body.keys?.p256dh === "string" ? body.keys.p256dh.trim() : "";
  const auth = typeof body.keys?.auth === "string" ? body.keys.auth.trim() : "";
  if (!endpoint || !p256dh || p256dh.length > 512 || !auth || auth.length > 512) {
    return NextResponse.json({ ok: false, error: "assinatura_invalida" }, { status: 400 });
  }

  const result = await saveSubscription(
    supabase,
    { id: user.id, email: user.email },
    { endpoint, p256dh, auth },
    request.headers.get("user-agent")?.slice(0, 300) || null,
  );
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.tableMissing ? "tabela_ausente" : "nao_gravou" },
      { status: result.tableMissing ? 503 : 500 },
    );
  }
  if (result.created) {
    await sendWelcomePush({ endpoint, p256dh, auth }).catch(() => false);
  }
  return NextResponse.json({ ok: true, created: result.created });
}

export async function DELETE(request: Request) {
  const { supabase, user } = await teamUser();
  if (!user) return NextResponse.json({ ok: false, error: "sessao" }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as Body;
  const endpoint = parseEndpoint(body);
  if (!endpoint) return NextResponse.json({ ok: false, error: "assinatura_invalida" }, { status: 400 });

  const ok = await deleteSubscription(supabase, user.id, endpoint);
  return NextResponse.json({ ok });
}
