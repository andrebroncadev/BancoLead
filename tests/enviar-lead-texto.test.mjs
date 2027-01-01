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

const { textoEnviarLead } = await import('../src/lib/enviar-lead-texto.ts');

test('card formatadinho em linhas, com apelido, proprietário e WhatsApp', () => {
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
    {
      id: '5',
      codigo: '5',
      titulo: 'Casa em Juquehy',
      apelido: 'Casa da Praia',
      proprietario: 'Fulano',
      proprietarioWhatsapp: '12999998888',
    },
  );
  assert.equal(texto, [
    '*Lead — locação de temporada*',
    '',
    '*Cliente:* Juliana Tavares',
    '*Período:* 03/01/2027 a 08/01/2027 · 5 noites',
    '*Pessoas:* 10 pessoas (8 adultos + 2 crianças)',
    '*Orçamento:* R$ 20.000 no total',
    '',
    '*Imóvel:* Casa da Praia — Fulano (cód. 5)',
    '*Anúncio:* https://bancoimob-bronca.vercel.app/imovel/5',
    '*Proprietário:* Fulano — https://wa.me/5512999998888',
    '',
    'Você tem disponibilidade nesse período?',
  ].join('\n'));
});

test('sem orçamento e sem número do proprietário, as linhas somem', () => {
  const texto = textoEnviarLead(
    {
      nome: 'Juliana Tavares',
      checkin: '2027-01-03',
      checkout: '2027-01-08',
      pessoas: 10,
      adultos: null,
      criancas: null,
      orcamento: null,
    },
    {
      id: '5',
      codigo: '5',
      titulo: 'Casa em Juquehy',
      apelido: null,
      proprietario: null,
      proprietarioWhatsapp: null,
    },
  );
  assert.equal(texto, [
    '*Lead — locação de temporada*',
    '',
    '*Cliente:* Juliana Tavares',
    '*Período:* 03/01/2027 a 08/01/2027 · 5 noites',
    '*Pessoas:* 10 pessoas',
    '',
    '*Imóvel:* Casa em Juquehy (cód. 5)',
    '*Anúncio:* https://bancoimob-bronca.vercel.app/imovel/5',
    '',
    'Você tem disponibilidade nesse período?',
  ].join('\n'));
  assert.ok(!texto.includes('Orçamento'));
  assert.ok(!texto.includes('Proprietário'));
  assert.ok(!texto.includes('wa.me'));
});
