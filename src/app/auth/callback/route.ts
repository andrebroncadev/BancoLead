import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isTeamEmail } from "@/lib/equipe";

export const runtime = "nodejs";

/**
 * Callback OAuth (PKCE): troca o `code` que o Supabase manda de volta por
 * uma sessão nos cookies e entra.
 *
 * Trava de equipe já aqui: conta fora dos 3 e-mails da equipe e sem
 * membership no workspace (corretor criado pelo admin) tem a sessão
 * encerrada na hora e volta pro login com aviso — não fica logada
 * passeando. A página inicial repete a trava (defesa em profundidade).
 */

/** Só caminho interno: barra //host, /\host, barra invertida e controles. */
function destinoSeguro(next: string | null, origin: string): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return "/";
  if (/[\u0000-\u001f\u007f]/.test(next)) return "/";
  try {
    const url = new URL(next, origin);
    return url.origin === origin ? url.pathname + url.search + url.hash : "/";
  } catch {
    return "/";
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const destino = destinoSeguro(url.searchParams.get("next"), url.origin);
  const voltaLogin = (erro: string) =>
    NextResponse.redirect(new URL("/login?erro=" + erro, url.origin));

  // Usuário cancelou no Google/Apple ou o provider recusou.
  if (url.searchParams.get("error")) return voltaLogin("cancelado");
  if (!code) return voltaLogin("oauth");

  try {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) return voltaLogin("oauth");

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return voltaLogin("oauth");

    if (!isTeamEmail(user.email)) {
      const { data: membership } = await supabase
        .from("crm_workspace_members").select("workspace_id")
        .eq("user_id", user.id).limit(1).maybeSingle();
      if (!membership?.workspace_id) {
        /* Aprovação de contas (29/12/2026): registra o pedido na fila
         * compartilhada e fica na tela Aguardando aprovação, sem dado
         * nenhum, até o ADM aprovar. */
        await supabase.rpc("bronca_pedir_acesso", { p_app: "bancolead" });
        return NextResponse.redirect(new URL("/?view=aguardando", url.origin));
      }
    }
  } catch {
    return voltaLogin("oauth");
  }
  return NextResponse.redirect(new URL(destino, url.origin));
}
