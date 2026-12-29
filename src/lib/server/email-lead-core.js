/* Lead do TemporadaLivre por e-mail -> BancoLead (Andre, 28/12/2026).
 * Parser determinístico (regex), sem IA. O Google Apps Script na conta
 * andrebronca60 manda {messageId, subject, bodyText, receivedAt} para
 * POST /api/email-lead-temporadalivre; aqui a gente extrai os campos,
 * decide o dono pelo "Olá X!" do e-mail, confere duplicidade pelo
 * telefone e grava lead + perfil no BancoLead com a chave de serviço
 * que já mora no BI (o BL não duplica essa chave).
 *
 * Regras dele:
 * - dono pelo "Olá": Érica -> conta dela; André -> balde admin
 *   andrebronca60, onde estão todos os leads dele hoje.
 * - duplicado ativo: não altera nada, só avisa (push).
 * - duplicado só finalizado: ignora, sem aviso.
 * - bot sempre inativo: não toca em whatsapp_leads, nada vai pro WhatsApp.
 * - orçamento em branco: o lead cai em "A qualificar" no BL.
 */

export const WORKSPACE_ID = 'e3f38383-3c06-4a06-a7a7-c8cd0c596fcd';
/* Érica (ericabronca@gmail.com): lead "Olá Erica Bronca" nasce dela. */
export const ERICA_ID = '85b3aeee-3ed2-4c72-afa8-adcd7241b996';
/* André no balde admin (andrebronca60@gmail.com), onde estão os leads
 * dele hoje. Para mandar "Olá André Bronca" para a conta corretor
 * (andrebronca@gmail.com), troque esta constante pelo id dela. */
export const ANDRE_ID = 'fe0bbf84-542d-4b4b-85ba-e1bcb0fc52a4';

const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

export function normalizePhone(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2);
  return d;
}

function dataISO(dd, mm, yyyy) {
  const d = Number(dd), m = Number(mm), y = Number(yyyy);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return `${yyyy}-${mm}-${dd}`;
}

function tituloSlug(slug) {
  const minusculas = new Set(['de', 'do', 'da', 'dos', 'das', 'e']);
  return slug.split('-').map((p, i) =>
    i > 0 && minusculas.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)).join(' ');
}

/* Localização a partir do link do anúncio no corpo do e-mail:
 * .../aluguel-temporada/brasil/sao-paulo/sao-sebastiao/juquehy/74168-...
 * O segmento antes do id é a praia/bairro ("Juquehy", "Barra do Una").
 * Sem link, só afirma Juquehy se o próprio e-mail disser Juquehy. */
function localizacoesDe(subject, body) {
  const m = body.match(/temporadalivre\.com\/aluguel-temporada\/[a-z-]+\/[a-z-]+\/[a-z-]+\/([a-z-]+)\/\d+/i);
  if (m) return [tituloSlug(m[1].toLowerCase())];
  if (/\bjuquehy\b/i.test(subject + ' ' + body)) return ['Juquehy'];
  return [];
}

function mensagemDoViajante(body, nome) {
  const linhas = body.split('\n').map((l) => l.replace(/\|/g, ' ').replace(/\*\*/g, ' ').trim());
  const i = linhas.findIndex((l) => /mensagem do viajante/i.test(l));
  if (i < 0) return null;
  const resto = linhas.slice(i + 1);
  /* O bloco termina no carimbo "27/12/2026 às 21:30h" (precedido pelo
   * nome do viajante) ou no botão de responder. */
  const coletadas = [];
  for (const l of resto) {
    if (/^\d{2}\/\d{2}\/\d{4}\s+às\s+\d{2}:\d{2}/.test(l)) break;
    if (/clique aqui para responder/i.test(l)) break;
    if (l) coletadas.push(l);
  }
  if (coletadas.length && nome && semAcento(coletadas[coletadas.length - 1]) === semAcento(nome)) {
    coletadas.pop();
  }
  const texto = coletadas.join('\n').trim();
  if (!texto || /^sem mensagem\.?$/i.test(texto)) return '';
  return texto.slice(0, 2000);
}

function telefoneDe(body) {
  for (const linha of body.split('\n')) {
    const limpa = linha.replace(/\|/g, ' ').trim();
    if (/^\+?55\s?\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}$/.test(limpa) || /^\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}$/.test(limpa)) {
      const d = normalizePhone(limpa);
      if (d.length === 10 || d.length === 11) return d;
    }
    if (/^\d{10,11}$/.test(limpa)) return limpa;
  }
  return null;
}

function emailDe(body) {
  const achados = body.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || [];
  const doLead = achados.map((e) => e.toLowerCase())
    .filter((e) => !e.endsWith('@temporadalivre.com') && !e.includes('mandrill'));
  return doLead[0] || null;
}

/* Extrai os campos do e-mail "quer alugar seu imóvel".
 * Retorna { ok:true, lead } ou { ok:false, motivos:[...] } para revisão. */
export function parseEmailLead(subject, bodyText) {
  const subjectLimpo = String(subject || '').trim();
  const body = String(bodyText || '');
  if (/respondeu a você/i.test(subjectLimpo)) return { ok: false, motivos: ['resposta_no_temporadalivre'] };

  const motivos = [];
  const nomeM = subjectLimpo.match(/\[TemporadaLivre\]\s+(.+?)\s+quer alugar seu imóvel/i);
  const nome = nomeM ? nomeM[1].trim().slice(0, 120) : null;
  if (!nome) motivos.push('nome');

  const anuncioM = subjectLimpo.match(/Anúncio\s+#(\d+)/i) || body.match(/Código do TL\s+#(\d+)/i);
  const anuncio = anuncioM ? anuncioM[1] : null;
  if (!anuncio) motivos.push('anuncio');

  const refM = subjectLimpo.match(/\bRef\.\s*([A-Za-z0-9_-]+)/i) || body.match(/Código do anunciante\s+([A-Za-z0-9_-]+)/i);
  const ref = refM ? refM[1] : null;

  const olaM = body.match(/Olá\s+([^!|\n]+)!/i);
  const ola = olaM ? semAcento(olaM[1]) : '';
  let dono = null, donoNome = null;
  if (ola === 'erica bronca') { dono = ERICA_ID; donoNome = 'erica'; }
  else if (ola === 'andre bronca') { dono = ANDRE_ID; donoNome = 'andre'; }
  else motivos.push('dono');

  const datasM = body.match(/De\s+(\d{2})\/(\d{2})\/(\d{4})\s+a\s+(\d{2})\/(\d{2})\/(\d{4})/);
  const checkin = datasM ? dataISO(datasM[1], datasM[2], datasM[3]) : null;
  const checkout = datasM ? dataISO(datasM[4], datasM[5], datasM[6]) : null;
  if (!checkin || !checkout || checkin >= checkout) motivos.push('datas');

  const adultosM = body.match(/(\d+)\s+adultos?/i);
  const adultos = adultosM ? Number(adultosM[1]) : null;
  if (!adultos || adultos < 1 || adultos > 100) motivos.push('adultos');
  const criancasM = body.match(/(\d+)\s+crianças?/i);
  const criancas = criancasM ? Number(criancasM[1]) : 0;
  if (criancas > 100) motivos.push('criancas');

  const mensagem = mensagemDoViajante(body, nome);
  if (mensagem === null) motivos.push('mensagem');

  const telefone = telefoneDe(body);
  if (!telefone) motivos.push('telefone');

  const email = emailDe(body);
  if (!email) motivos.push('email');

  if (motivos.length) return { ok: false, motivos };
  return {
    ok: true,
    lead: {
      nome, anuncio, ref, dono, donoNome, checkin, checkout,
      adultos, criancas, mensagem, telefone, email,
      localizacoes: localizacoesDe(subjectLimpo, body)
    }
  };
}

const dataBR = (iso) => iso.split('-').reverse().join('/');

function observacoesDe(lead) {
  const linhas = [
    `Origem: TemporadaLivre (e-mail automático), anúncio #${lead.anuncio}${lead.ref ? ' (Ref. ' + lead.ref + ')' : ''}.`,
    `Cadastro do TL: ${dataBR(lead.checkin)} a ${dataBR(lead.checkout)}, ${lead.adultos} adulto(s)${lead.criancas ? ' e ' + lead.criancas + ' criança(s)' : ''} — confirmar datas e grupo no WhatsApp.`
  ];
  if (lead.mensagem) linhas.push('Mensagem do viajante: ' + lead.mensagem);
  return linhas.join('\n');
}

/* Classifica duplicidade: ativo vence finalizado. */
export function classifyDuplicate(existing) {
  if (!existing.length) return 'novo';
  if (existing.some((e) => e.status === 'ativo')) return 'duplicado';
  if (existing.some((e) => e.status === 'finalizado')) return 'ignorado_finalizado';
  return 'duplicado';
}

async function rows(rest, path) {
  const r = await rest(path, { method: 'GET' });
  if (!r || !r.ok) throw new Error('supabase_get_' + (r ? r.status : 0));
  const data = await r.json().catch(() => []);
  return Array.isArray(data) ? data : [];
}

async function insertRow(rest, table, row) {
  const r = await rest(table, {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(row)
  });
  if (!r || !r.ok) throw new Error('supabase_insert_' + table + '_' + (r ? r.status : 0));
  const data = await r.json().catch(() => []);
  return Array.isArray(data) ? data[0] : data;
}

/* Processa um e-mail. rest(path, options) fala PostgREST com a chave de
 * serviço; notify(payload) avisa o BL pelo canal de push existente.
 * Retorna { status, body } para o handler HTTP. */
export async function processEmailLead({ payload, rest, notify }) {
  const messageId = String(payload?.messageId || '').trim().slice(0, 200);
  const subject = String(payload?.subject || '').slice(0, 500);
  const bodyText = String(payload?.bodyText || '').slice(0, 60000);
  const dryRun = payload?.dryRun === true;
  if (!messageId || !subject || !bodyText) {
    return { status: 422, body: { ok: false, resultado: 'revisar', motivos: ['payload'] } };
  }

  const jaProcessado = await rows(rest,
    'bancolead_email_leads_processados?message_id=eq.' + encodeURIComponent(messageId) +
    '&select=lead_id,resultado&limit=1');
  if (jaProcessado.length) {
    return { status: 200, body: { ok: true, resultado: 'ja_processado', anterior: jaProcessado[0].resultado, leadId: jaProcessado[0].lead_id, dryRun } };
  }

  const parsed = parseEmailLead(subject, bodyText);
  if (!parsed.ok) {
    return { status: 422, body: { ok: false, resultado: 'revisar', motivos: parsed.motivos } };
  }
  const lead = parsed.lead;

  const todos = await rows(rest, 'bancolead_leads?select=id,name,phone,created_by&limit=1000');
  const mesmoTelefone = todos.filter((l) => normalizePhone(l.phone) === lead.telefone);
  let existentes = [];
  if (mesmoTelefone.length) {
    const ids = mesmoTelefone.map((l) => l.id).join(',');
    const perfis = await rows(rest,
      'lead_search_profiles?lead_id=in.(' + ids + ')&select=lead_id,status&limit=100');
    existentes = mesmoTelefone.map((l) => ({
      ...l,
      status: perfis.filter((p) => p.lead_id === l.id)
        .map((p) => p.status)
        .sort((a) => (a === 'ativo' ? -1 : 1))[0] || 'ativo'
    }));
  }
  const classe = classifyDuplicate(existentes);
  const resumo = {
    nome: lead.nome, anuncio: lead.anuncio, ref: lead.ref,
    checkin: lead.checkin, checkout: lead.checkout,
    adultos: lead.adultos, criancas: lead.criancas, dono: lead.donoNome
  };

  if (dryRun) {
    const faria = classe === 'novo' ? 'criaria' : classe;
    return { status: 200, body: { ok: true, resultado: faria, dryRun: true, campos: resumo } };
  }

  if (classe === 'duplicado') {
    const existente = existentes.find((e) => e.status === 'ativo') || existentes[0];
    await insertRow(rest, 'bancolead_email_leads_processados',
      { message_id: messageId, lead_id: existente.id, resultado: 'duplicado' });
    await notify({
      type: 'mensagem',
      leadId: existente.id,
      leadName: existente.name,
      ownerId: existente.created_by,
      actorId: null,
      title: 'Nova consulta de lead já cadastrado',
      body: `${lead.nome} consultou de novo no TemporadaLivre: anúncio #${lead.anuncio}${lead.ref ? ' (' + lead.ref + ')' : ''}, ${dataBR(lead.checkin)} a ${dataBR(lead.checkout)}. Cadastro não foi alterado.`
    }).catch(() => undefined);
    return { status: 200, body: { ok: true, resultado: 'duplicado', leadId: existente.id, campos: resumo } };
  }

  if (classe === 'ignorado_finalizado') {
    await insertRow(rest, 'bancolead_email_leads_processados',
      { message_id: messageId, lead_id: existentes[0].id, resultado: 'ignorado_finalizado' });
    return { status: 200, body: { ok: true, resultado: 'ignorado_finalizado', leadId: existentes[0].id, campos: resumo } };
  }

  const novoLead = await insertRow(rest, 'bancolead_leads', {
    workspace_id: WORKSPACE_ID,
    name: lead.nome,
    phone: lead.telefone,
    email: lead.email,
    title: null,
    notes: null,
    source: 'temporadalivre_email',
    created_by: lead.dono
  });
  try {
    await insertRow(rest, 'lead_search_profiles', {
      workspace_id: WORKSPACE_ID,
      lead_id: novoLead.id,
      created_by: lead.dono,
      modalidade: 'temporada',
      localizacoes: lead.localizacoes,
      orcamento_max: null,
      hospedes: lead.adultos + lead.criancas,
      data_checkin: lead.checkin,
      data_checkout: lead.checkout,
      comodidades: {},
      regras: { adultos: lead.adultos, criancas: lead.criancas },
      observacoes: observacoesDe(lead),
      status: 'ativo'
    });
  } catch (error) {
    await rest('bancolead_leads?id=eq.' + encodeURIComponent(novoLead.id), { method: 'DELETE' })
      .catch(() => undefined);
    throw error;
  }
  await insertRow(rest, 'bancolead_email_leads_processados',
    { message_id: messageId, lead_id: novoLead.id, resultado: 'criado' });
  await notify({
    type: 'lead_novo',
    leadId: novoLead.id,
    leadName: lead.nome,
    ownerId: lead.dono,
    actorId: null,
    title: 'Lead novo do TemporadaLivre',
    body: `${lead.nome} consultou o anúncio #${lead.anuncio}${lead.ref ? ' (' + lead.ref + ')' : ''} para ${dataBR(lead.checkin)} a ${dataBR(lead.checkout)}. Caiu em A qualificar${lead.donoNome === 'erica' ? ' da Érica' : ''}.`
  }).catch(() => undefined);
  return { status: 200, body: { ok: true, resultado: 'criado', leadId: novoLead.id, campos: resumo } };
}
