-- Transmissao: destinatarios registrados para saber quem respondeu depois.
create table if not exists public.bancolead_transmissoes (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null,
  mensagem text not null,
  total integer not null default 0,
  created_at timestamptz not null default now()
);
create table if not exists public.bancolead_transmissao_destinatarios (
  id uuid primary key default gen_random_uuid(),
  transmissao_id uuid not null references public.bancolead_transmissoes(id) on delete cascade,
  lead_id uuid,
  nome text not null default '',
  telefone text not null,
  enviado_em timestamptz not null default now(),
  respondeu_em timestamptz
);
create index if not exists bancolead_transm_dest_telefone_idx
  on public.bancolead_transmissao_destinatarios (telefone) where respondeu_em is null;
create index if not exists bancolead_transm_dest_transmissao_idx
  on public.bancolead_transmissao_destinatarios (transmissao_id);
alter table public.bancolead_transmissoes enable row level security;
alter table public.bancolead_transmissao_destinatarios enable row level security;
drop policy if exists "transmissoes_dono_ou_admin" on public.bancolead_transmissoes;
create policy "transmissoes_dono_ou_admin" on public.bancolead_transmissoes
  for all to authenticated
  using (created_by = auth.uid() or (auth.jwt() ->> 'email') = 'andrebronca60@gmail.com')
  with check (created_by = auth.uid() or (auth.jwt() ->> 'email') = 'andrebronca60@gmail.com');
drop policy if exists "transm_dest_dono_ou_admin" on public.bancolead_transmissao_destinatarios;
create policy "transm_dest_dono_ou_admin" on public.bancolead_transmissao_destinatarios
  for all to authenticated
  using (exists (select 1 from public.bancolead_transmissoes t where t.id = transmissao_id
    and (t.created_by = auth.uid() or (auth.jwt() ->> 'email') = 'andrebronca60@gmail.com')))
  with check (exists (select 1 from public.bancolead_transmissoes t where t.id = transmissao_id
    and (t.created_by = auth.uid() or (auth.jwt() ->> 'email') = 'andrebronca60@gmail.com')));
