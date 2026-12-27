import test from 'node:test';
import assert from 'node:assert/strict';
import { matchProfile, topMatches } from '../src/lib/match.ts';

const now = Date.parse('2026-12-27T12:00:00Z');
const fresh = '2026-12-20T12:00:00Z';
const profile = {
  id: 'p1', localizacoes: ['Juquehy'], hospedes: 8,
  data_checkin: '2026-12-30', data_checkout: '2027-01-03',
  orcamento_max: 20000, dormitorios_min: null, suites_min: null,
  distancia_praia_max_m: null, comodidades: { piscina: true }, regras: {},
};
const property = (over = {}) => ({
  id: 'i1', codigo: 'JQ1', titulo: 'Casa', bairro: 'Juquehy', cidade: 'São Sebastião',
  capacidade: 10, dormitorios: 4, suites: 2, piscina: true, churrasqueira: false,
  area_gourmet: false, servico_praia: false, distancia_praia: 200, url_origem: null,
  detalhes: {}, precos_datas_atualizado_em: fresh, ...over,
});
const price = (over = {}) => ({
  imovel_id: 'i1', tipo: 'pacote', data_inicio: '2026-12-01', data_fim: '2027-01-31',
  valor: 18000, noites_minimas: null, ...over,
});

test('livre no calendário e dentro do orçamento vem primeiro', () => {
  const blocked = property({ id: 'i2', titulo: 'Bloqueada' });
  const results = matchProfile(profile, [blocked, property()], [price(), price({ imovel_id: 'i2' })], [
    { imovel_id: 'i2', data_inicio: '2026-12-31', data_fim: '2027-01-02', status: 'reservado' },
  ], { now });
  assert.equal(results[0].property.id, 'i1');
  assert.equal(results[0].availability, 'disponivel');
  assert.equal(results[0].budgetStatus, 'dentro');
  assert.equal(results[1].availability, 'indisponivel');
});

test('reserva antiga que já passou não bloqueia período futuro', () => {
  const results = matchProfile(profile, [property()], [price()], [
    { imovel_id: 'i1', data_inicio: '2025-12-30', data_fim: '2026-01-03', status: 'confirmado' },
    { imovel_id: 'i1', data_inicio: '2026-12-30', data_fim: '2027-01-03', status: 'cancelado' },
  ], { now });
  assert.equal(results[0].availability, 'disponivel');
});

test('sem período ou sem calendário, disponibilidade é a confirmar', () => {
  const noDates = matchProfile({ ...profile, data_checkin: null, data_checkout: null }, [property()], [price()], [], { now });
  assert.equal(noDates[0].availability, 'a_confirmar');
  const noCalendar = matchProfile(profile, [property()], [price()], null, { now });
  assert.equal(noCalendar[0].availability, 'a_confirmar');
});

test('não recomenda imóvel que não cabe o grupo', () => {
  const results = matchProfile(profile, [property({ capacidade: 6 })], [price()], [], { now });
  assert.equal(results.length, 0);
});

test('preço velho não conta como dentro do orçamento', () => {
  const results = matchProfile(profile, [property({ precos_datas_atualizado_em: '2026-10-01T12:00:00Z' })], [price()], [], { now });
  assert.equal(results[0].budgetStatus, 'a_confirmar');
});

test('diária não é comparada com orçamento total', () => {
  const results = matchProfile(profile, [property()], [price({ tipo: 'diaria', valor: 900 })], [], { now });
  assert.equal(results[0].budgetStatus, 'a_confirmar');
});

test('topMatches separa recomendados de indisponíveis', () => {
  const props = Array.from({ length: 12 }, (_, i) => property({ id: 'i' + i }));
  const reservations = props.slice(0, 6).map((p) => ({
    imovel_id: p.id, data_inicio: '2026-12-30', data_fim: '2027-01-03', status: 'bloqueado',
  }));
  const top = topMatches(matchProfile(profile, props, props.map((p) => price({ imovel_id: p.id })), reservations, { now }));
  assert.equal(top.filter((r) => r.availability !== 'indisponivel').length, 6);
  assert.equal(top.filter((r) => r.availability === 'indisponivel').length, 4);
});
