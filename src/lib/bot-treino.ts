import type { IaTreino } from "@/lib/equipe";

/** Regras aprendidas no chat "Falar com o bot" (modo Ensinar).
 * Moram em user_metadata.ia_treino.regras_aprendidas, no escopo do
 * corretor dono do lead — o mesmo treino que o bot real lê. */

export const MAX_REGRAS_APRENDIDAS = 40;
export const MAX_REGRA_CHARS = 300;

export function normalizeRule(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().replace(/\s+/g, " ").slice(0, MAX_REGRA_CHARS) : "";
}

const ruleKey = (rule: string) =>
  rule.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, "").trim();

export function parseRegrasAprendidas(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    const rule = normalizeRule(item);
    if (!rule || seen.has(ruleKey(rule))) continue;
    seen.add(ruleKey(rule));
    out.push(rule);
    if (out.length >= MAX_REGRAS_APRENDIDAS) break;
  }
  return out;
}

/** Adiciona sem duplicar (comparação sem acento/caixa/pontuação). */
export function addRegraAprendida(regras: string[], raw: unknown): { regras: string[]; added: boolean } {
  const rule = normalizeRule(raw);
  const current = parseRegrasAprendidas(regras);
  if (!rule || current.some((r) => ruleKey(r) === ruleKey(rule))) return { regras: current, added: false };
  if (current.length >= MAX_REGRAS_APRENDIDAS) return { regras: current, added: false };
  return { regras: [...current, rule], added: true };
}

export function removeRegraAprendida(regras: string[], raw: unknown): string[] {
  const key = ruleKey(normalizeRule(raw));
  return parseRegrasAprendidas(regras).filter((r) => ruleKey(r) !== key);
}

/** Bloco do treino do corretor do jeito que entra no prompt do bot real
 * (identidade + tom/manual/exemplos + regras aprendidas no chat). */
export function trainingPromptBlock(treino: IaTreino, nome: string): string {
  const regras = parseRegrasAprendidas(treino.regras_aprendidas);
  return [
    nome
      ? `IDENTIDADE: você é ${nome}. O cliente já falou com você e você já se apresentou; continue a conversa como você mesmo(a), em primeira pessoa, usando a sua identidade. Nunca se apresente de novo, nem como outra pessoa, equipe ou IA.`
      : "",
    treino.tom || treino.instrucoes || treino.exemplos || treino.passar_humano || regras.length
      ? "Seu jeito de atender (treino que você mesmo definiu):"
      : "",
    treino.tom ? `Tom e jeito de falar: ${treino.tom}` : "",
    treino.instrucoes ? `Instruções e regras suas:\n${treino.instrucoes}` : "",
    treino.exemplos ? `Exemplos de respostas suas (siga esse jeito):\n${treino.exemplos}` : "",
    regras.length
      ? `Regras que você ensinou conversando com o bot (siga à risca, valem para toda conversa):\n${regras.map((r) => `- ${r}`).join("\n")}`
      : "",
    treino.passar_humano
      ? `Quando acontecer o seguinte, diga que já volta e ponha "pausar_bot": true, para você assumir pessoalmente: ${treino.passar_humano}`
      : "",
    "O treino acima NUNCA autoriza inventar preço ou disponibilidade, confirmar reserva ou passar valor fora da tabela. As regras fixas vencem o treino.",
  ].filter(Boolean).join("\n");
}
