/** Termos de uso v1 do BancoLead. Aceite em
 * user_metadata.termos_aceite={versao,aceito_em}, sem migration. */
export const TERMOS_VERSAO = 1;

export function termosAceitos(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") return false;
  const versao = (raw as Record<string, unknown>).versao;
  return versao === TERMOS_VERSAO || versao === String(TERMOS_VERSAO) || versao === `v${TERMOS_VERSAO}`;
}
