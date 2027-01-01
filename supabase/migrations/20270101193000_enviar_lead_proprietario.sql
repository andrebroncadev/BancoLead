-- Botão "Enviar lead" no BancoLead (Andre, 01/01/2027): o modal monta o
-- card do lead com apelido interno + proprietário do imóvel escolhido.
-- Apelido/proprietário são internos: a leitura continua travada pelas
-- policies restritivas de equipe/escopo de mare_imoveis (fora da equipe
-- lê 0 linhas); aqui só entra o grant de coluna que faltava.
grant select (apelido_privado, proprietario) on public.mare_imoveis to authenticated;

-- WhatsApp do proprietário sem abrir mare_owner_profiles.details (que
-- tem CPF, RG e dados bancários): a função devolve só nome + whatsapp,
-- e só para quem já pode ver o perfil daquele proprietário no BI.
create or replace function public.mare_owner_whatsapp()
returns table (owner_name text, whatsapp text)
language sql
stable
security definer
set search_path to ''
as $function$
  select o.owner_name, nullif(btrim(coalesce(o.details ->> 'whatsapp', '')), '') as whatsapp
  from public.mare_owner_profiles o
  where public.mare_has_bancoimob_access()
    and public.mare_can_view_owner_profile(o.owner_name)
    and nullif(btrim(coalesce(o.details ->> 'whatsapp', '')), '') is not null;
$function$;

revoke all on function public.mare_owner_whatsapp() from public, anon;
grant execute on function public.mare_owner_whatsapp() to authenticated;
