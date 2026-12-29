import handler from "@/lib/server/email-lead";
import { runLegacy } from "@/lib/server/vercel-shim";

/* Lead do TemporadaLivre por e-mail, direto no BancoLead. Mesmo
 * segredo (EMAIL_LEAD_SECRET) e mesma idempotência do endpoint do
 * BancoImob: o Apps Script pode apontar para cá quando o Andre
 * trocar a URL, sem duplicar lead. */
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return runLegacy(handler as never, request);
}
