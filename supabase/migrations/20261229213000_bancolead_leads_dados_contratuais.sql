-- Dados contratuais do lead (BancoLead -> Contrato Generator, botão
-- "Locatário"): nome, estado civil, profissão, endereço, RG, CPF,
-- bairro, CEP e e-mail. A RLS existente de bancolead_leads vale igual.
alter table public.bancolead_leads
  add column if not exists dados_contratuais jsonb;

comment on column public.bancolead_leads.dados_contratuais is
  'Dados contratuais do lead (nome, estado civil, profissao, endereco, RG, CPF, bairro, CEP, e-mail) preenchidos no BancoLead para o Contrato Generator. RLS da tabela vale igual.';
