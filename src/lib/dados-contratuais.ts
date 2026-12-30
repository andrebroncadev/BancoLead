/** Dados contratuais do lead: preenchidos no BancoLead (dobra
 * "Dados contratuais" em Editar o lead) e lidos pelo Contrato
 * Generator no botão "Locatário". Guardados em
 * bancolead_leads.dados_contratuais (jsonb); a RLS da tabela e a
 * regra de dono do BL valem igual — quem não vê o lead não vê isto. */
export type DadosContratuais = {
  nome: string;
  estadoCivil: string;
  profissao: string;
  endereco: string;
  rg: string;
  cpf: string;
  bairro: string;
  cep: string;
  email: string;
};

export const DADOS_CONTRATUAIS_CAMPOS: { key: keyof DadosContratuais; label: string }[] = [
  { key: "nome", label: "Nome" },
  { key: "estadoCivil", label: "Estado civil" },
  { key: "profissao", label: "Profissão" },
  { key: "endereco", label: "Endereço" },
  { key: "rg", label: "RG" },
  { key: "cpf", label: "CPF" },
  { key: "bairro", label: "Bairro" },
  { key: "cep", label: "CEP" },
  { key: "email", label: "E-mail" },
];

export const dadosContratuaisVazios = (): DadosContratuais => ({
  nome: "", estadoCivil: "", profissao: "", endereco: "",
  rg: "", cpf: "", bairro: "", cep: "", email: "",
});

export function normalizeDadosContratuais(raw: unknown): DadosContratuais {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = dadosContratuaisVazios();
  for (const { key } of DADOS_CONTRATUAIS_CAMPOS) {
    out[key] = typeof r[key] === "string" ? (r[key] as string).trim().slice(0, 200) : "";
  }
  return out;
}

/** Tem dado contratual de verdade (além do nome/e-mail sugeridos do
 * cadastro): é o critério para o lead aparecer no CG. */
export function temDadosContratuais(d: DadosContratuais | null | undefined): boolean {
  if (!d) return false;
  return Boolean(d.estadoCivil || d.profissao || d.endereco || d.rg || d.cpf || d.bairro || d.cep);
}

export function cpfValido(raw: string): boolean {
  const x = String(raw || "").replace(/\D/g, "");
  if (x.length !== 11 || /^(\d)\1{10}$/.test(x)) return false;
  let z = 0;
  for (let i = 0; i < 9; i++) z += Number(x[i]) * (10 - i);
  let a = (z * 10) % 11;
  if (a === 10) a = 0;
  if (a !== Number(x[9])) return false;
  z = 0;
  for (let i = 0; i < 10; i++) z += Number(x[i]) * (11 - i);
  a = (z * 10) % 11;
  if (a === 10) a = 0;
  return a === Number(x[10]);
}

export const emailValido = (raw: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(raw || "").trim());
