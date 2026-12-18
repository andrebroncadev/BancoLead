import { NextResponse } from "next/server";
import { vapidPublicKey } from "@/lib/push";

export const runtime = "nodejs";

/** GET /api/push/config — chave pública VAPID para o cliente assinar.
 * A privada nunca sai do servidor. */
export async function GET() {
  return NextResponse.json(
    { publicKey: vapidPublicKey() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
