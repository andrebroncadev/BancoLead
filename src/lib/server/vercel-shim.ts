/**
 * Adaptador mínimo: os handlers de WhatsApp/e-mail vieram do BancoImob
 * no formato (req, res) das funções da Vercel. Aqui eles rodam dentro
 * das rotas do Next do BancoLead sem reescrever a lógica do bot —
 * mesma dedupe, mesmas travas. Só traduz entrada/saída.
 */
type LegacyHandler = (req: Record<string, unknown>, res: LegacyResponse) => Promise<unknown>;

class LegacyResponse {
  statusCode = 200;
  headers = new Headers();
  body: string | null = null;
  setHeader(name: string, value: string) { this.headers.set(name, value); return this; }
  status(code: number) { this.statusCode = code; return this; }
  json(payload: unknown) {
    this.headers.set("Content-Type", "application/json");
    this.body = JSON.stringify(payload ?? null);
    return this;
  }
  send(payload: unknown) {
    this.body = typeof payload === "string" ? payload : JSON.stringify(payload ?? null);
    return this;
  }
  end(payload?: string) { if (payload) this.body = payload; return this; }
  toResponse() {
    return new Response(this.body, { status: this.statusCode, headers: this.headers });
  }
}

export async function runLegacy(handler: LegacyHandler, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const query: Record<string, string> = {};
  url.searchParams.forEach((value, key) => { query[key] = value; });
  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => { headers[key.toLowerCase()] = value; });
  let body: unknown = {};
  if (request.method !== "GET" && request.method !== "HEAD") {
    const text = await request.text().catch(() => "");
    if (text) {
      try { body = JSON.parse(text); } catch { body = text; }
    }
  }
  const req: Record<string, unknown> = {
    method: request.method, query, headers, body, url: url.pathname + url.search,
  };
  const res = new LegacyResponse();
  await handler(req, res);
  return res.toResponse();
}
