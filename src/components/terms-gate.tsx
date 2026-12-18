"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { acceptTerms, signOut } from "@/app/actions";
import {
  OFFLINE_ACCOUNT_KEY, clearOfflinePageCache, clearOfflineSnapshot, listOfflineOps,
} from "@/lib/offline";

/** Termos de uso v1: modal bloqueante no primeiro login de cada conta.
 * O aceite fica em user_metadata.termos_aceite={versao,aceito_em}
 * (sem migration); quem já aceitou a v1 não vê de novo. */

export function TermsGate({ accountId, accepted }: { accountId: string; accepted: boolean }) {
  const router = useRouter();
  const [done, setDone] = useState(accepted);
  const [checked, setChecked] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { setDone(accepted); }, [accepted]);

  /* Trava a rolagem do fundo enquanto o modal bloqueante está aberto:
   * html E body (só body não segura o documento no celular) e sem
   * overscroll encadeando. Restaura o que havia ao fechar/aceitar. */
  useEffect(() => {
    if (done) return;
    const html = document.documentElement;
    const prev = {
      htmlOverflow: html.style.overflow,
      bodyOverflow: document.body.style.overflow,
      htmlOverscroll: html.style.overscrollBehavior,
      bodyOverscroll: document.body.style.overscrollBehavior,
    };
    html.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    html.style.overscrollBehavior = "none";
    document.body.style.overscrollBehavior = "none";
    return () => {
      html.style.overflow = prev.htmlOverflow;
      document.body.style.overflow = prev.bodyOverflow;
      html.style.overscrollBehavior = prev.htmlOverscroll;
      document.body.style.overscrollBehavior = prev.bodyOverscroll;
    };
  }, [done]);

  if (done) return null;

  async function accept() {
    if (!checked || busy) return;
    if (!navigator.onLine) {
      setError("Aceitar os termos precisa de internet, para registrar o aceite na sua conta. Conecte-se e tente de novo.");
      return;
    }
    setBusy(true); setError("");
    try {
      const r = await acceptTerms();
      if (r.error) { setError(r.error); return; }
      setDone(true);
      router.refresh();
    } catch {
      setError("Não foi possível registrar o aceite agora. Confira a conexão e tente de novo.");
    } finally { setBusy(false); }
  }

  async function leave() {
    if (busy) return;
    const pending = await listOfflineOps(accountId).catch(() => []);
    if (pending.length && !window.confirm(
      `Você tem ${pending.length} pendência${pending.length === 1 ? "" : "s"} offline nesta conta. Sair mesmo assim? Elas ficam guardadas neste aparelho e sincronizam quando você entrar de novo.`,
    )) return;
    setBusy(true);
    await clearOfflineSnapshot(accountId);
    await clearOfflinePageCache();
    try { localStorage.removeItem(OFFLINE_ACCOUNT_KEY); } catch { /* segue */ }
    if (!navigator.onLine) { window.location.href = "/login"; return; }
    await signOut().catch(() => { window.location.href = "/login"; });
  }

  return (
    <div className="terms-backdrop" data-no-elastic>
      <section className="terms-modal" role="dialog" aria-modal="true" aria-labelledby="terms-title">
        <small className="kicker">ANTES DE COMEÇAR</small>
        <h2 id="terms-title">Termos de uso do BancoLead</h2>
        <p className="terms-intro">
          O BancoLead é uma ferramenta interna de trabalho da equipe. Para usar, leia e aceite os termos abaixo.
        </p>
        <button type="button" className="terms-expand" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? "Esconder o texto completo ⌃" : "Ler o texto completo ⌄"}
        </button>
        {expanded && (
          <div className="terms-text">
            <h3>Uso interno da equipe</h3>
            <p>O BancoLead é só para o trabalho da equipe autorizada. Seu acesso é pessoal: não compartilhe seu login, sua senha nem o que você vê aqui com ninguém de fora.</p>
            <h3>Dados de clientes (LGPD)</h3>
            <p>Aqui ficam dados de clientes e proprietários: nome, telefone, conversa, datas e orçamento. Trate tudo com sigilo, como manda a LGPD. Use só para o atendimento e a locação. Não copie, não divulgue e não use para outro fim.</p>
            <h3>Bot no WhatsApp</h3>
            <p>Quando você ativa o bot num lead, ele responde no WhatsApp em seu nome, como se fosse você. Por isso, só ative em quem você já atendeu e confira o treino da sua IA: o que o bot disser vale como sua palavra para o cliente.</p>
            <h3>Sua responsabilidade</h3>
            <p>Você responde pelo que aprova e pelo que envia: valores, datas, disponibilidade e qualquer confirmação para o cliente. Preço e data no sistema são referência de trabalho e podem mudar; reserva só vale depois de confirmada com o proprietário e, quando for o caso, com contrato assinado.</p>
            <h3>Registro de atividade</h3>
            <p>O sistema registra a atividade das contas (acessos e alterações) para segurança e organização do trabalho da equipe.</p>
            <h3>Conta pode ser desativada</h3>
            <p>Se o acesso for usado fora dessas regras, ou quando você sair da equipe, a conta pode ser desativada e o acesso encerrado.</p>
            <h3>Disponibilidade</h3>
            <p>O sistema pode ficar fora do ar para manutenção ou por falha dos serviços de hospedagem, sem aviso prévio. Sem internet, você vê os dados salvos no aparelho e as alterações ficam na fila até a conexão voltar.</p>
            <p>Versão 1 · 18/12/2026.</p>
          </div>
        )}
        <label className="terms-check">
          <input type="checkbox" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
          <span>Declaro que li e concordo com os termos de uso</span>
        </label>
        {error && <div className="notice error" role="alert">{error}</div>}
        <div className="terms-actions">
          <button type="button" className="btn ghost" disabled={busy} onClick={leave}>Sair</button>
          <button type="button" className="btn primary" disabled={!checked || busy} aria-busy={busy || undefined} onClick={accept}>
            {busy ? <><span className="btn-spinner" aria-hidden="true" />Registrando…</> : "Aceitar e continuar"}
          </button>
        </div>
      </section>
    </div>
  );
}
