import type { User } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isTeamEmail } from "@/lib/equipe";

type SupabaseServer = Awaited<ReturnType<typeof createSupabaseServerClient>>;

/** Ponte do BancoImob (quem tem a chave de serviço). Usada só para descobrir
 * o workspace da equipe quando a conta ainda não tem membership. */
const WHATSAPP_CONTROL_URL = "https://bancoimob-bronca.vercel.app/api/whatsapp-control";

async function workspaceIdFromBridge(supabase: SupabaseServer): Promise<string | undefined> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return undefined;
    const response = await fetch(WHATSAPP_CONTROL_URL + "?action=workspace", {
      headers: { Authorization: "Bearer " + session.access_token },
      cache: "no-store",
    });
    if (!response.ok) return undefined;
    const data = (await response.json().catch(() => ({}))) as { workspace_id?: unknown };
    return typeof data.workspace_id === "string" && data.workspace_id ? data.workspace_id : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Workspace do usuário. Se a conta é da equipe (André, Érica ou admin) e
 * ainda não tem membership em crm_workspace_members, tenta entrar no
 * workspace existente: descobre o workspace_id por um lead/perfil legível
 * ou pela ponte do BancoImob e insere a membership. Se o RLS bloquear,
 * devolve erro claro em português (falta liberar o acesso da conta).
 */
export async function ensureWorkspaceId(
  supabase: SupabaseServer,
  user: User,
): Promise<{ workspaceId?: string; error?: string }> {
  const { data: membership } = await supabase
    .from("crm_workspace_members").select("workspace_id").eq("user_id", user.id).limit(1).maybeSingle();
  if (membership?.workspace_id) return { workspaceId: membership.workspace_id as string };

  if (!isTeamEmail(user.email)) {
    return { error: "Não encontrei um workspace autorizado para sua conta." };
  }

  // Descobrir o workspace existente: lead/perfil legível ou ponte do BancoImob.
  let workspaceId: string | undefined;
  const { data: anyLead } = await supabase
    .from("bancolead_leads").select("workspace_id").limit(1).maybeSingle();
  workspaceId = (anyLead?.workspace_id as string | undefined) || undefined;
  if (!workspaceId) {
    const { data: anyProfile } = await supabase
      .from("lead_search_profiles").select("workspace_id").limit(1).maybeSingle();
    workspaceId = (anyProfile?.workspace_id as string | undefined) || undefined;
  }
  if (!workspaceId) workspaceId = await workspaceIdFromBridge(supabase);
  if (!workspaceId) {
    return { error: "Sua conta ainda não foi liberada no BancoLead. Peça para o admin liberar seu acesso ao workspace." };
  }

  const { error: insertError } = await supabase
    .from("crm_workspace_members").insert({ workspace_id: workspaceId, user_id: user.id });
  if (insertError) {
    // Pode ter entrado numa corrida com outra requisição: confere de novo.
    const { data: retry } = await supabase
      .from("crm_workspace_members").select("workspace_id").eq("user_id", user.id).limit(1).maybeSingle();
    if (retry?.workspace_id) return { workspaceId: retry.workspace_id as string };
    return { error: "Sua conta ainda não foi liberada no BancoLead: falta o admin liberar seu acesso ao workspace (membership). Avise o Andre." };
  }
  return { workspaceId };
}
