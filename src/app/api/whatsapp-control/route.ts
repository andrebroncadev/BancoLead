import handler from "@/lib/server/whatsapp";
import { runLegacy } from "@/lib/server/vercel-shim";

/* Controle do bot + envio WhatsApp (broadcast/recomendado) no próprio
 * BancoLead. Sem WAHA_API_KEY, as ações de envio respondem 503
 * nao_configurado e a tela cai para o BancoImob (fallback). */
export const maxDuration = 60;
export const dynamic = "force-dynamic";

async function handle(request: Request) {
  const url = new URL(request.url);
  url.searchParams.set("__route", "control");
  return runLegacy(handler as never, new Request(url, request));
}
export const GET = handle;
export const POST = handle;
export const OPTIONS = handle;
