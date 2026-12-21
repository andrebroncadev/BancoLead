-- BancoLead: classificação do último contato e do desfecho do pedido.
-- O SQL equivalente já foi aplicado no projeto Supabase conectado.

alter table public.bancolead_leads
  add column if not exists ultima_mensagem_status text
  check (ultima_mensagem_status is null or ultima_mensagem_status in ('enviada', 'respondido'));

alter table public.lead_search_profiles
  add column if not exists resultado_finalizacao text
  check (resultado_finalizacao is null or resultado_finalizacao in (
    'negocio_fechado',
    'desistiu_viagem',
    'fechou_outro_imovel',
    'fechou_com_outro',
    'sem_resposta',
    'orcamento_incompativel',
    'sem_imovel_compativel',
    'datas_indisponiveis',
    'outro'
  ));

alter table public.lead_search_profiles
  add column if not exists resultado_finalizacao_at timestamptz;
