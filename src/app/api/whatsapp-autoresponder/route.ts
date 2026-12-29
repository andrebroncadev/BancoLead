import handler from "@/lib/server/autoresponder";
import { runLegacy } from "@/lib/server/vercel-shim";

/* Bot do app AutoResponder no celular, cópia no BancoLead. Só passa a
 * valer se a URL do app for trocada para cá (com o mesmo usuário/senha
 * nas envs WHATSAPP_WEBHOOK_USER/PASSWORD deste projeto). */
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return runLegacy(handler as never, request);
}
