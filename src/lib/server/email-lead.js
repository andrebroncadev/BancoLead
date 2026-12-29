/* POST /api/email-lead-temporadalivre
 * Ponte e-mail do TemporadaLivre -> BancoLead (Andre, 28/12/2026).
 * Cópia no próprio BL (independência, 28/12/2026): mesmo segredo e
 * mesma idempotência por message_id; o endpoint do BI segue como
 * fallback até o Apps Script apontar para cá — trocar a URL não
 * duplica lead nem aviso.
 * Quem chama é o Google Apps Script na conta andrebronca60, com o
 * segredo EMAIL_LEAD_SECRET no header x-email-lead-secret.
 * A escrita usa a chave de serviço que já mora no BI; o aviso ao BL
 * vai pelo canal de push existente (notifyBancoLead). Nada aqui envia
 * WhatsApp nem ativa bot. Parser e regras em _email-lead-temporadalivre.js. */
import { timingSafeEqual } from 'node:crypto';
import { processEmailLead } from './email-lead-core.js';
import { notifyBancoLead } from './push-notify.js';

function secretOk(req) {
  const expected = String(process.env.EMAIL_LEAD_SECRET || '').trim();
  const given = String(req.headers['x-email-lead-secret'] || '').trim();
  if (!expected || !given || expected.length !== given.length) return false;
  return timingSafeEqual(Buffer.from(expected), Buffer.from(given));
}

function restClient() {
  const base = String(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';
  if (!base || !key) return null;
  return (path, options = {}) => fetch(base + '/rest/v1/' + path, {
    ...options,
    headers: {
      apikey: key,
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'metodo_nao_permitido' });
  if (!String(process.env.EMAIL_LEAD_SECRET || '').trim()) {
    return res.status(503).json({ ok: false, error: 'nao_configurado' });
  }
  if (!secretOk(req)) return res.status(401).json({ ok: false, error: 'nao_autorizado' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  if (!body || typeof body !== 'object') {
    return res.status(422).json({ ok: false, resultado: 'revisar', motivos: ['payload'] });
  }

  const rest = restClient();
  if (!rest) return res.status(503).json({ ok: false, error: 'supabase_nao_configurado' });

  try {
    const { status, body: resposta } = await processEmailLead({
      payload: body,
      rest,
      notify: notifyBancoLead
    });
    return res.status(status).json(resposta);
  } catch (error) {
    console.error('[email-lead-temporadalivre]', error?.message || error);
    return res.status(500).json({ ok: false, error: 'erro_interno' });
  }
}
