import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseEmailLead, processEmailLead, normalizePhone, ERICA_ID, ANDRE_ID
} from '../src/lib/server/email-lead-core.js';

/* Fixtures sintéticas no molde do e-mail do TemporadaLivre.
 * Nenhum dado de lead real aqui. */
function email({ nome = 'Fulana', ola = 'Erica Bronca', ref = 'jh007', anuncio = '74168',
  datas = '05/02/2027 a 09/02/2027', grupo = '4 adultos, 2 crianças',
  mensagem = 'Sem mensagem.', telefone = '11999990000', emailLead = 'fulana@exemplo.com' } = {}) {
  const subject = `★ [TemporadaLivre] ${nome} quer alugar seu imóvel ! Casa de teste | ` +
    (ref ? `Ref. ${ref} | ` : '') + `Anúncio #${anuncio}`;
  const bodyText = [
    '--- Para responder este email, clique no botão azul abaixo ---',
    `Olá ${ola}!`,
    'Há um interessado em alugar seu imóvel!',
    'O imóvel consultado',
    `https://www.temporadalivre.com/aluguel-temporada/brasil/sao-paulo/sao-sebastiao/juquehy/${anuncio}-casa-de-teste`,
    `Código do TL #${anuncio}`,
    ref ? `Código do anunciante ${ref}` : '',
    `De ${datas}`,
    '4 diárias',
    grupo,
    'Mensagem do viajante',
    mensagem,
    nome,
    '27/12/2026 às 21:30h',
    'Clique aqui para responder ao viajante',
    'Se preferir, ligue diretamente para o viajante.',
    nome,
    telefone,
    emailLead
  ].join('\n');
  return { subject, bodyText };
}

test('parser: e-mail completo da Érica', () => {
  const { subject, bodyText } = email({ mensagem: 'Olá, gostaria de confirmar o orçamento.' });
  const r = parseEmailLead(subject, bodyText);
  assert.equal(r.ok, true);
  assert.equal(r.lead.nome, 'Fulana');
  assert.equal(r.lead.dono, ERICA_ID);
  assert.equal(r.lead.donoNome, 'erica');
  assert.equal(r.lead.anuncio, '74168');
  assert.equal(r.lead.ref, 'jh007');
  assert.equal(r.lead.checkin, '2027-02-05');
  assert.equal(r.lead.checkout, '2027-02-09');
  assert.equal(r.lead.adultos, 4);
  assert.equal(r.lead.criancas, 2);
  assert.equal(r.lead.mensagem, 'Olá, gostaria de confirmar o orçamento.');
  assert.equal(r.lead.telefone, '11999990000');
  assert.equal(r.lead.email, 'fulana@exemplo.com');
  assert.deepEqual(r.lead.localizacoes, ['Juquehy']);
});

test('parser: Olá André vai para o balde do André', () => {
  const { subject, bodyText } = email({ ola: 'André Bronca' });
  const r = parseEmailLead(subject, bodyText);
  assert.equal(r.ok, true);
  assert.equal(r.lead.dono, ANDRE_ID);
  assert.equal(r.lead.donoNome, 'andre');
});

test('parser: sem Ref. (#84407), sem crianças e sem mensagem', () => {
  const { subject, bodyText } = email({ ref: null, anuncio: '84407', grupo: '10 adultos' });
  const r = parseEmailLead(subject, bodyText);
  assert.equal(r.ok, true);
  assert.equal(r.lead.ref, null);
  assert.equal(r.lead.criancas, 0);
  assert.equal(r.lead.mensagem, '');
});

test('parser: "respondeu a você" e "Olá" desconhecido vão para revisão', () => {
  const respondeu = parseEmailLead(
    'Re: [TemporadaLivre] Ref. Imob: jh006 | Fulana respondeu a você | Anúncio #74022',
    email().bodyText);
  assert.equal(respondeu.ok, false);
  const desconhecido = parseEmailLead(...Object.values(email({ ola: 'Outra Pessoa' })));
  assert.equal(desconhecido.ok, false);
  assert.ok(desconhecido.motivos.includes('dono'));
});

test('telefone normalizado com e sem 55', () => {
  assert.equal(normalizePhone('+55 (11) 99999-0000'), '11999990000');
  assert.equal(normalizePhone('5511999990000'), '11999990000');
  assert.equal(normalizePhone('11999990000'), '11999990000');
});

/* REST falso em memória, no formato PostgREST que o código usa. */
function fakeRest({ leads = [], perfis = [], processados = [] } = {}) {
  const db = { leads, perfis, processados, inserts: [], deletes: [] };
  const ok = (data) => ({ ok: true, status: 200, json: async () => data });
  const rest = async (path, options = {}) => {
    const method = options.method || 'GET';
    if (path.startsWith('bancolead_email_leads_processados')) {
      if (method === 'GET') {
        const id = decodeURIComponent(path.match(/message_id=eq\.([^&]+)/)[1]);
        return ok(db.processados.filter((p) => p.message_id === id));
      }
      const row = JSON.parse(options.body);
      db.processados.push(row); db.inserts.push(['processados', row]);
      return ok([row]);
    }
    if (path.startsWith('bancolead_leads')) {
      if (method === 'GET') return ok(db.leads);
      if (method === 'DELETE') { db.deletes.push(path); return ok([]); }
      const row = { id: 'lead-novo-id', ...JSON.parse(options.body) };
      db.leads.push(row); db.inserts.push(['leads', row]);
      return ok([row]);
    }
    if (path.startsWith('lead_search_profiles')) {
      if (method === 'GET') return ok(db.perfis);
      const row = { id: 'perfil-novo-id', ...JSON.parse(options.body) };
      db.perfis.push(row); db.inserts.push(['perfis', row]);
      return ok([row]);
    }
    throw new Error('path inesperado: ' + path);
  };
  return { rest, db };
}

test('processo: lead novo grava lead+perfil a qualificar e avisa lead_novo', async () => {
  const { rest, db } = fakeRest();
  const avisos = [];
  const { subject, bodyText } = email();
  const r = await processEmailLead({
    payload: { messageId: 'msg-1', subject, bodyText },
    rest, notify: async (p) => avisos.push(p)
  });
  assert.equal(r.status, 200);
  assert.equal(r.body.resultado, 'criado');
  const lead = db.inserts.find(([t]) => t === 'leads')[1];
  assert.equal(lead.created_by, ERICA_ID);
  assert.equal(lead.source, 'temporadalivre_email');
  const perfil = db.inserts.find(([t]) => t === 'perfis')[1];
  assert.equal(perfil.status, 'ativo');
  assert.equal(perfil.orcamento_max, null);
  assert.equal(perfil.hospedes, 6);
  assert.deepEqual(perfil.regras, { adultos: 4, criancas: 2 });
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].type, 'lead_novo');
  assert.equal(avisos[0].ownerId, ERICA_ID);
  assert.equal(avisos[0].actorId, null);
});

test('processo: duplicado ativo não altera nada e só avisa', async () => {
  const existente = { id: 'lead-1', name: 'Fulana', phone: '5511999990000', created_by: ANDRE_ID };
  const { rest, db } = fakeRest({
    leads: [existente],
    perfis: [{ lead_id: 'lead-1', status: 'ativo' }]
  });
  const avisos = [];
  const { subject, bodyText } = email();
  const r = await processEmailLead({
    payload: { messageId: 'msg-2', subject, bodyText },
    rest, notify: async (p) => avisos.push(p)
  });
  assert.equal(r.body.resultado, 'duplicado');
  assert.equal(db.inserts.filter(([t]) => t === 'leads' || t === 'perfis').length, 0);
  assert.equal(avisos.length, 1);
  assert.equal(avisos[0].type, 'mensagem');
  assert.equal(avisos[0].ownerId, ANDRE_ID);
  assert.match(avisos[0].body, /não foi alterado/);
});

test('processo: duplicado só finalizado é ignorado sem aviso', async () => {
  const { rest, db } = fakeRest({
    leads: [{ id: 'lead-1', name: 'Fulana', phone: '11999990000', created_by: ANDRE_ID }],
    perfis: [{ lead_id: 'lead-1', status: 'finalizado' }]
  });
  const avisos = [];
  const { subject, bodyText } = email();
  const r = await processEmailLead({
    payload: { messageId: 'msg-3', subject, bodyText },
    rest, notify: async (p) => avisos.push(p)
  });
  assert.equal(r.body.resultado, 'ignorado_finalizado');
  assert.equal(avisos.length, 0);
  assert.equal(db.processados.length, 1);
});

test('processo: idempotência e dry-run não gravam', async () => {
  const { rest, db } = fakeRest({
    processados: [{ message_id: 'msg-4', lead_id: 'lead-1', resultado: 'criado' }]
  });
  const { subject, bodyText } = email();
  const deNovo = await processEmailLead({
    payload: { messageId: 'msg-4', subject, bodyText },
    rest, notify: async () => { throw new Error('não devia avisar'); }
  });
  assert.equal(deNovo.body.resultado, 'ja_processado');
  assert.equal(db.inserts.length, 0);

  const seco = await processEmailLead({
    payload: { messageId: 'msg-5', subject, bodyText, dryRun: true },
    rest, notify: async () => { throw new Error('não devia avisar'); }
  });
  assert.equal(seco.body.resultado, 'criaria');
  assert.equal(seco.body.campos.dono, 'erica');
  assert.equal(db.inserts.length, 0);
});
