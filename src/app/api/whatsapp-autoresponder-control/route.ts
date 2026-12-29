import handler from "@/lib/server/autoresponder";
import { runLegacy } from "@/lib/server/vercel-shim";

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
