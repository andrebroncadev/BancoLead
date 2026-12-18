import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/**
 * Callback OAuth (PKCE): troca o `code` que o Supabase manda de volta por
 * uma sessão nos cookies e entra. Quem pode ver dado é a trava da página
 * inicial (3 e-mails da equipe + corretor com membership criada pelo
 * admin) — logar com uma conta de fora não mostra lead nenhum.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const next = url.searchParams.get("next");
  const destino = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  if (!code) return NextResponse.redirect(new URL("/login?erro=oauth", url.origin));
  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return NextResponse.redirect(new URL("/login?erro=oauth", url.origin));
  } catch {
    return NextResponse.redirect(new URL("/login?erro=oauth", url.origin));
  }
  return NextResponse.redirect(new URL(destino, url.origin));
}
