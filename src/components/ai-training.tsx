"use client";

import { useState } from "react";
import { saveIaTreino } from "@/app/actions";
import type { IaTreino } from "@/lib/equipe";

/**
 * "Minha IA": cada corretor treina a própria IA a partir do BancoLead.
 * O treino fica guardado na conta dele (user_metadata.ia_treino) e o bot
 * do WhatsApp usa esse treino nos leads que são dele.
 */
export function AiTraining({ initial, accountLabel }: { initial: IaTreino; accountLabel: string }) {
  const [form, setForm] = useState<IaTreino>(initial);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [testMessage, setTestMessage] = useState("");
  const [testReply, setTestReply] = useState("");
  const [testing, setTesting] = useState(false);

  const set = (key: keyof IaTreino) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm((prev) => ({ ...prev, [key]: event.target.value }));
    setNotice("");
  };

  async function save() {
    setBusy(true); setError(""); setNotice("");
    const result = await saveIaTreino(form);
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    setNotice("Treino salvo. A partir de agora, o bot responde os seus leads do WhatsApp seguindo esse treino.");
  }

  async function test() {
    const mensagem = testMessage.trim();
    if (!mensagem) { setError("Escreva uma mensagem de cliente fictícia para testar."); return; }
    setTesting(true); setError(""); setTestReply("");
    try {
      const response = await fetch("/api/ai-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mensagem, treino: form }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Não foi possível testar agora.");
      setTestReply(String(payload.resposta || ""));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível testar agora.");
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="ia-training">
      <p className="ia-intro">
        Este treino é só da sua conta ({accountLabel}). Quando o bot responder no WhatsApp um cliente
        cadastrado por você, ele fala do seu jeito, seguindo o que você escrever aqui. O treino dos
        outros corretores não se mistura com o seu.
      </p>
      {error && <div className="notice error" role="alert">{error}</div>}
      {notice && <div className="notice" role="status">{notice}</div>}

      <div className="lead-form-grid ia-form">
        <label className="wide">Como a IA se apresenta (nome)
          <input value={form.nome_atendente} onChange={set("nome_atendente")} placeholder="Ex.: Érica, da E. Bronca Corretora" maxLength={80} />
        </label>
        <label className="wide">Tom / jeito de falar
          <input value={form.tom} onChange={set("tom")} placeholder="Ex.: acolhedor e direto, mensagens curtas, sem emoji" maxLength={300} />
        </label>
        <label className="wide">Instruções e regras do seu atendimento
          <textarea rows={6} value={form.instrucoes} onChange={set("instrucoes")} maxLength={4000}
            placeholder={"Ex.: sempre pergunte as datas e quantas pessoas antes de mostrar imóveis.\nSe o cliente pedir desconto, diga que vai verificar e não prometa nada.\nNunca passe meu telefone pessoal."} />
        </label>
        <label className="wide">Exemplos de respostas boas (do seu jeito)
          <textarea rows={6} value={form.exemplos} onChange={set("exemplos")} maxLength={4000}
            placeholder={"Ex.:\nCliente: tem casa pra janeiro?\nVocê: Oi! Tenho sim. Me conta: quais as datas certinhas e quantas pessoas vêm? Aí já te mostro as opções livres."} />
        </label>
        <label className="wide">Quando passar para você (humano)
          <textarea rows={3} value={form.passar_humano} onChange={set("passar_humano")} maxLength={1000}
            placeholder="Ex.: se o cliente quiser fechar, negociar valor ou pedir para falar comigo." />
        </label>
      </div>

      <p className="ia-fixed-rules">
        Regras que o treino não muda: a IA nunca inventa preço nem disponibilidade, nunca confirma
        reserva e só responde quem você ativar no BancoLead. Conversa pessoal continua fora.
      </p>

      <div className="lead-form-actions">
        <button className="btn wa-main" type="button" disabled={busy} onClick={save}>
          {busy ? "Salvando…" : "Salvar meu treino"}
        </button>
      </div>

      <section className="ia-test">
        <h2>Testar minha IA</h2>
        <p>Escreva como se fosse um cliente e veja como ela responderia com o treino acima (vale também antes de salvar). É só um teste de estilo — aqui ela não consulta imóveis nem preços.</p>
        <label className="ia-test-label">Mensagem do cliente (fictícia)
          <textarea rows={3} value={testMessage} onChange={(e) => setTestMessage(e.target.value)} maxLength={1000}
            placeholder="Ex.: Oi, procuro casa em Juquehy pra janeiro, somos 6 pessoas. Quanto fica?" />
        </label>
        <div className="lead-form-actions">
          <button className="btn ghost" type="button" disabled={testing} onClick={test}>
            {testing ? "Pensando…" : "Testar resposta"}
          </button>
        </div>
        {testReply && (
          <div className="wa-messages ia-test-reply">
            <small>RESPOSTA DA SUA IA</small>
            <ul><li className="msg-agent"><span>{form.nome_atendente.trim() || "Sua IA"}</span><p>{testReply}</p></li></ul>
          </div>
        )}
      </section>
    </div>
  );
}
