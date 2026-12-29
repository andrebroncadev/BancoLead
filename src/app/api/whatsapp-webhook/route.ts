import handler from "@/lib/server/whatsapp";
import { runLegacy } from "@/lib/server/vercel-shim";

/* Webhook WAHA do bot, agora também no BancoLead (28/12/2026).
 * O WAHA continua apontando para o BancoImob até o Andre virar a URL
 * no notebook; sem WAHA_API_KEY aqui, responde 503 sem processar. */
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const url = new URL(request.url);
  if (!url.searchParams.has("__route")) url.searchParams.set("__route", "waha");
  return runLegacy(handler as never, new Request(url, request));
}
