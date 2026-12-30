import { parseRegrasAprendidas } from "@/lib/bot-treino";

/** Equipe do BancoLead: cada conta vê só os próprios clientes; o admin vê tudo.
 * Dono do lead = bancolead_leads.created_by. André corretor, Érica e admin
 * são "baldes" separados de propósito (não fundir andrebronca@ com
 * andrebronca60@ aqui). */
export const ADMIN_EMAIL = "andrebronca60@gmail.com";
export const TEAM_EMAILS = ["andrebronca@gmail.com", "andrebronca60@gmail.com", "ericabronca@gmail.com"];

/** Id da conta admin do André (andrebronca60), balde onde estão os
 * leads dele; é o dono dos leads "Olá André Bronca" do e-mail do TL. */
export const ANDRE_ADMIN_ID = "fe0bbf84-542d-4b4b-85ba-e1bcb0fc52a4";

/** Id da conta da Érica (ericabronca@gmail.com). */
export const ERICA_ID = "85b3aeee-3ed2-4c72-afa8-adcd7241b996";

export const normalizeEmail = (email: string | null | undefined) => String(email || "").trim().toLowerCase();
export const isAdminEmail = (email: string | null | undefined) => normalizeEmail(email) === ADMIN_EMAIL;
export const isTeamEmail = (email: string | null | undefined) => TEAM_EMAILS.includes(normalizeEmail(email));

/** Rótulo do dono do lead a partir do e-mail (visão admin), já com a
 * preposição para o selo "Cliente …": "do André", "da Érica". O admin é o
 * próprio André, então a conta admin também é "do André" (nunca "do admin"). */
export function ownerLabelFromEmail(email: string | null | undefined, nome?: string | null): string {
  const e = normalizeEmail(email);
  if (e === "andrebronca@gmail.com") return "do André";
  if (e === "ericabronca@gmail.com") return "da Érica";
  if (e === ADMIN_EMAIL) return "do André";
  if (nome && nome.trim()) return "de " + nome.trim();
  if (e) return "de " + e.split("@")[0];
  return "de outro corretor";
}

/** Treino da IA de cada corretor, guardado em user_metadata.ia_treino
 * (sem tabela nova). O bot do WhatsApp lê daí pelo dono do lead. */
export type IaTreino = {
  nome_atendente: string;
  tom: string;
  instrucoes: string;
  exemplos: string;
  passar_humano: string;
  /** Regras salvas no chat "Falar com o bot" (modo Ensinar). */
  regras_aprendidas: string[];
  atualizado_em?: string;
};

export const IA_TREINO_LIMITS: Record<keyof Omit<IaTreino, "atualizado_em" | "regras_aprendidas">, number> = {
  nome_atendente: 80,
  tom: 300,
  instrucoes: 4000,
  exemplos: 4000,
  passar_humano: 1000,
};

export function parseIaTreino(raw: unknown): IaTreino {
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const text = (key: keyof typeof IA_TREINO_LIMITS) =>
    typeof r[key] === "string" ? (r[key] as string).trim().slice(0, IA_TREINO_LIMITS[key]) : "";
  return {
    nome_atendente: text("nome_atendente"),
    tom: text("tom"),
    instrucoes: text("instrucoes"),
    exemplos: text("exemplos"),
    passar_humano: text("passar_humano"),
    regras_aprendidas: parseRegrasAprendidas(r.regras_aprendidas),
    ...(typeof r.atualizado_em === "string" ? { atualizado_em: r.atualizado_em } : {}),
  };
}

export function iaTreinoVazio(treino: IaTreino): boolean {
  return !treino.nome_atendente && !treino.tom && !treino.instrucoes && !treino.exemplos && !treino.passar_humano && !treino.regras_aprendidas.length;
}
