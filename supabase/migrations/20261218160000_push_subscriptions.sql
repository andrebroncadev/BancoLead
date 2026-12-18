-- Web Push: assinaturas por aparelho, tabela COMPARTILHADA entre
-- BancoLead e BancoImob (mesmo Supabase), separadas pela coluna app.
-- Idempotente e tolerante: se a outra frente já criou a tabela,
-- só completa as colunas/índices/policies que faltarem.
--
-- Aplicar no SQL Editor do Supabase (ref ctfmuvtvjvlzjiapyrdh).
-- Sem esta tabela o código não quebra: a chavinha avisa que falta
-- o SQL e nenhum push é enviado.

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  app text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  user_email text,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.push_subscriptions add column if not exists app text;
alter table public.push_subscriptions add column if not exists user_id uuid;
alter table public.push_subscriptions add column if not exists user_email text;
alter table public.push_subscriptions add column if not exists endpoint text;
alter table public.push_subscriptions add column if not exists p256dh text;
alter table public.push_subscriptions add column if not exists auth text;
alter table public.push_subscriptions add column if not exists user_agent text;
alter table public.push_subscriptions add column if not exists created_at timestamptz not null default now();
alter table public.push_subscriptions add column if not exists updated_at timestamptz not null default now();

-- Um aparelho pode assinar os dois apps; dentro do app, endpoint é único.
create unique index if not exists push_subscriptions_app_endpoint_key
  on public.push_subscriptions (app, endpoint);
create index if not exists push_subscriptions_user_app_idx
  on public.push_subscriptions (user_id, app);

alter table public.push_subscriptions enable row level security;

-- Cada conta gerencia as próprias assinaturas.
drop policy if exists "push_subscriptions_own_select" on public.push_subscriptions;
create policy "push_subscriptions_own_select"
  on public.push_subscriptions for select to authenticated
  using (user_id = auth.uid());

drop policy if exists "push_subscriptions_own_insert" on public.push_subscriptions;
create policy "push_subscriptions_own_insert"
  on public.push_subscriptions for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "push_subscriptions_own_update" on public.push_subscriptions;
create policy "push_subscriptions_own_update"
  on public.push_subscriptions for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "push_subscriptions_own_delete" on public.push_subscriptions;
create policy "push_subscriptions_own_delete"
  on public.push_subscriptions for delete to authenticated
  using (user_id = auth.uid());

-- Envio server-side sem service_role no BancoLead: quem dispara o
-- evento (sessão da equipe) precisa ler as assinaturas do app para
-- avisar dono + admin. Restrito aos e-mails da equipe e ao app
-- bancolead; endpoint+chaves só servem com a chave privada VAPID,
-- que fica só no servidor. Com SUPABASE_SERVICE_ROLE_KEY no projeto,
-- o envio usa service_role e esta policy vira só reserva.
drop policy if exists "push_subscriptions_team_select_bancolead" on public.push_subscriptions;
create policy "push_subscriptions_team_select_bancolead"
  on public.push_subscriptions for select to authenticated
  using (
    app = 'bancolead'
    and lower(coalesce(auth.jwt() ->> 'email', '')) in (
      'andrebronca@gmail.com',
      'andrebronca60@gmail.com',
      'ericabronca@gmail.com'
    )
  );
