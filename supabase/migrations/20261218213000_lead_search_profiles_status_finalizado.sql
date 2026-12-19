-- BancoLead: permitir status 'finalizado' em lead_search_profiles
--
-- Causa (18/12/2026, Marilda Boer e Pontes): finalizar pedido retornava
--   new row for relation "lead_search_profiles" violates check constraint
--   "lead_search_profiles_status_check"
-- O código usa status 'ativo' (cadastro manual e robô, funciona) e
-- 'finalizado' (setLeadFinished em src/app/actions.ts; leitura em
-- src/app/page.tsx e na lista offline), mas a constraint criada fora do
-- repo nunca incluiu 'finalizado' — finalizar sempre falharia, no insert
-- (lead sem perfil) e no update (lead com perfil).
--
-- Rodar no SQL Editor do Supabase. Idempotente e transacional: se alguma
-- linha existente tiver status fora da lista abaixo, o ADD CONSTRAINT
-- falha e nada muda (rollback) — nesse caso, olhar os valores reais com
--   select distinct status from public.lead_search_profiles;
-- e acrescentar o valor que faltar na lista.
-- A lista mantém os sinônimos plausíveis do schema original para não
-- invalidar linha antiga; o código só grava 'ativo' e 'finalizado'.

begin;

alter table public.lead_search_profiles
  drop constraint if exists lead_search_profiles_status_check;

alter table public.lead_search_profiles
  add constraint lead_search_profiles_status_check
  check (status in (
    'ativo',
    'finalizado',
    'novo',
    'pausado',
    'inativo',
    'arquivado',
    'concluido',
    'encerrado',
    'cancelado'
  ));

commit;
