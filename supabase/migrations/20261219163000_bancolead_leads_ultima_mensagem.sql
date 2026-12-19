-- Última mensagem enviada pelo corretor para o lead (marcação manual no BL).
alter table public.bancolead_leads
  add column if not exists ultima_mensagem_enviada_em timestamptz;
