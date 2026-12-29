-- Tema sincronizado entre BancoImob, BancoLead e BancoVenda
-- (Andre, 28/12/2026): preferência salva na conta, no Supabase
-- compartilhado. Valores canônicos: system (Do sistema: Claro no
-- claro, Ultra Dark no escuro), light (Claro), ultra-dark,
-- navy-light (Azul claro), navy-dark (Azul escuro). Cada app traduz
-- para os nomes internos dele. Anúncio público segue sempre claro.
-- RLS: cada conta só lê/grava a própria linha.
-- Aplicada em produção em 28/12/2026 via Supabase MCP.
create table if not exists public.bronca_user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  theme text not null check (theme in ('system', 'light', 'ultra-dark', 'navy-light', 'navy-dark')),
  updated_at timestamptz not null default now()
);
alter table public.bronca_user_preferences enable row level security;

drop policy if exists bronca_user_preferences_own_select on public.bronca_user_preferences;
create policy bronca_user_preferences_own_select
  on public.bronca_user_preferences for select to authenticated
  using (user_id = auth.uid());

drop policy if exists bronca_user_preferences_own_insert on public.bronca_user_preferences;
create policy bronca_user_preferences_own_insert
  on public.bronca_user_preferences for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists bronca_user_preferences_own_update on public.bronca_user_preferences;
create policy bronca_user_preferences_own_update
  on public.bronca_user_preferences for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
