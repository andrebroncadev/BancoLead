import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

/* O código do app importa sem extensão (bundler); o node precisa do
 * .ts explícito. Loader mínimo só para este teste. */
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try { return await next(specifier, context); }
  catch (error) {
    if (specifier.startsWith('./') || specifier.startsWith('../')) {
      return next(specifier + '.ts', context);
    }
    throw error;
  }
}`));

const { textoEnviarLead, rotuloItemEnviarLead, feriadosNoPeriodo } = await import('../src/lib/enviar-lead-texto.ts');

const imovel = {
  id: '5',
  codigo: '5',
  titulo: 'Casa em Juquehy',
  apelido: 'Casa da Praia',
  proprietario: 'Fulano',
  proprietarioWhatsapp: '12999998888',
};

test('card curto padronizado, sem feriado', () => {
  const texto = textoEnviarLead(
    {
      nome: 'Juliana Tavares',
      checkin: '2027-01-03',
      checkout: '2027-01-08',
      pessoas: 10,
      adultos: 8,
      criancas: 2,
      orcamento: 'R$ 20.000 no total',
    },
    imovel,
  );
  assert.equal(texto, [
    '*Nome:* Juliana Tavares',
    '*Data:* 03/01/27 → 08/01/27',
    '*Quantidade de pessoas:* 10 (8 adultos + 2 crianças)',
    '*Orçamento:* R$ 20.000 no total',
    '*Link:* https://bancoimob-bronca.vercel.app/imovel/5',
  ].join('\n'));
});

test('Carnaval 05–09/02/2027 entra em itálico depois da data', () => {
  const texto = textoEnviarLead(
    { nome: 'Luiza', checkin: '2027-02-05', checkout: '2027-02-09', pessoas: 6, adultos: null, criancas: null, orcamento: null },
    imovel,
  );
  assert.equal(texto, [
    '*Nome:* Luiza',
    '*Data:* 05/02/27 → 09/02/27',
    '_Carnaval_',
    '*Quantidade de pessoas:* 6',
    '*Link:* https://bancoimob-bronca.vercel.app/imovel/5',
  ].join('\n'));
});

test('toggles desligados somem nome e orçamento; sem orçamento cadastrado a linha não sai', () => {
  const lead = {
    nome: 'Juliana Tavares',
    checkin: '2027-01-03',
    checkout: '2027-01-08',
    pessoas: 10,
    adultos: null,
    criancas: null,
    orcamento: 'R$ 20.000 no total',
  };
  assert.equal(textoEnviarLead(lead, imovel, { mostrarNome: false, mostrarOrcamento: false }), [
    '*Data:* 03/01/27 → 08/01/27',
    '*Quantidade de pessoas:* 10',
    '*Link:* https://bancoimob-bronca.vercel.app/imovel/5',
  ].join('\n'));
  assert.ok(!textoEnviarLead({ ...lead, orcamento: null }, imovel).includes('Orçamento'));
  assert.ok(textoEnviarLead(lead, imovel, { mostrarNome: false }).includes('*Orçamento:*'));
});

test('sem período e sem pessoas, as linhas somem sem inventar', () => {
  const texto = textoEnviarLead(
    { nome: 'Ricardo', checkin: null, checkout: null, pessoas: null, adultos: null, criancas: null, orcamento: null },
    imovel,
  );
  assert.equal(texto, [
    '*Nome:* Ricardo',
    '*Link:* https://bancoimob-bronca.vercel.app/imovel/5',
  ].join('\n'));
});

test('feriados determinísticos: réveillon, Natal, Corpus Christi e nenhum', () => {
  assert.deepEqual(feriadosNoPeriodo('2026-12-30', '2027-01-02'), ['Réveillon']);
  assert.deepEqual(feriadosNoPeriodo('2026-12-24', '2026-12-27'), ['Natal']);
  /* Corpus Christi 2027: quinta 27/05; feriadão até domingo 30/05. */
  assert.deepEqual(feriadosNoPeriodo('2027-05-27', '2027-05-30'), ['Corpus Christi']);
  assert.deepEqual(feriadosNoPeriodo('2027-01-03', '2027-01-08'), []);
  assert.deepEqual(feriadosNoPeriodo(null, null), []);
});

test('rótulo da lista: apelido interno — proprietário, nunca o título público', () => {
  const base = { id: '21', codigo: '21', titulo: '5 dormitórios a aprox. 600m do mar', apelido: 'Areias Cantantes', proprietario: 'Patricia Franchi', proprietarioWhatsapp: null };
  assert.equal(rotuloItemEnviarLead(base), 'Cód. 21 · Areias Cantantes — Patricia Franchi');
  assert.equal(rotuloItemEnviarLead({ ...base, proprietario: null }), 'Cód. 21 · Areias Cantantes');
  assert.equal(rotuloItemEnviarLead({ ...base, apelido: null }), 'Cód. 21 · 5 dormitórios a aprox. 600m do mar — Patricia Franchi');
  assert.equal(rotuloItemEnviarLead({ ...base, apelido: null, proprietario: null, codigo: null }), '5 dormitórios a aprox. 600m do mar');
});
