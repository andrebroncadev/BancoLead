-- BancoLead: finalizar/reabrir pedido (lead_search_profiles.status)
-- Rodar no SQL Editor do Supabase SOMENTE se, depois do deploy da correção
-- em src/app/actions.ts (setLeadFinished), finalizar continuar voltando
-- "o banco não deixou atualizar (permissão/RLS)".
-- Modelo atual: RLS por workspace compartilhado; separação por dono é na
-- aplicação (leadAccess: dono ou admin). Admin tem passe direto.
-- Idempotente: pode rodar mais de uma vez.

alter table public.lead_search_profiles enable row level security;

drop policy if exists "bl_profiles_update_workspace_ou_admin" on public.lead_search_profiles;
create policy "bl_profiles_update_workspace_ou_admin"
  on public.lead_search_profiles
  for update
  to authenticated
  using (
    (auth.jwt() ->> 'email') = 'andrebronca60@gmail.com'
    or exists (
      select 1 from public.crm_workspace_members m
      where m.workspace_id = lead_search_profiles.workspace_id
        and m.user_id = auth.uid()
    )
  )
  with check (
    (auth.jwt() ->> 'email') = 'andrebronca60@gmail.com'
    or exists (
      select 1 from public.crm_workspace_members m
      where m.workspace_id = lead_search_profiles.workspace_id
        and m.user_id = auth.uid()
    )
  );

drop policy if exists "bl_profiles_insert_workspace_ou_admin" on public.lead_search_profiles;
create policy "bl_profiles_insert_workspace_ou_admin"
  on public.lead_search_profiles
  for insert
  to authenticated
  with check (
    (auth.jwt() ->> 'email') = 'andrebronca60@gmail.com'
    or exists (
      select 1 from public.crm_workspace_members m
      where m.workspace_id = lead_search_profiles.workspace_id
        and m.user_id = auth.uid()
    )
  );
