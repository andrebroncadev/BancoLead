"use client";

import { useEffect, useState } from "react";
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
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);

  const set = (key: keyof IaTreino) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm((prev) => ({ ...prev, [key]: event.target.value }));
    setNotice("");
  };

  async function save() {
    if (busy || testing) return; // trava duplo clique
    if (!navigator.onLine) { setError("Treino precisa de internet para salvar na sua conta. Sem conexão, nada foi salvo — conecte-se e salve de novo."); return; }
    setBusy(true); setError(""); setNotice("");
    let result: { success?: boolean; error?: string };
    try { result = await saveIaTreino(form); }
    catch { setBusy(false); setError("Treino precisa de internet para salvar. Sem conexão com o servidor, nada foi salvo."); return; }
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    setNotice("Treino salvo. A partir de agora, a IA atende os seus leads do WhatsApp como você, seguindo esse treino.");
  }

  async function test() {
    if (testing || busy) return; // trava duplo clique
    if (!navigator.onLine) { setError("Testar a IA precisa de internet. Sem conexão, o teste não roda."); return; }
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
      {!online && <div className="notice error" role="status">Você está offline. O Treino e o teste da IA precisam de internet — dá para ler e editar o texto, mas salvar só com conexão.</div>}
      {error && <div className="notice error" role="alert" key={error}>{error}</div>}
      {notice && <div className="notice notice-ok" role="status" key={notice}><span className="notice-check" aria-hidden="true">✓</span>{notice}</div>}

      <div className="lead-form-grid ia-form">
        <label className="wide">Tom / jeito de falar
          <input value={form.tom} onChange={set("tom")} placeholder="Ex.: acolhedor e direto, mensagens curtas, sem emoji" maxLength={300} />
        </label>
        <label className="wide">Instruções e regras do seu atendimento
          <textarea rows={6} value={form.instrucoes} onChange={set("instrucoes")} maxLength={4000}
            placeholder={"Ex.: sempre pergunto as datas e quantas pessoas antes de mostrar imóveis.\nSe o cliente pedir desconto, digo que vou verificar e não prometo nada.\nNunca passo meu telefone pessoal."} />
        </label>
        <label className="wide">Exemplos de respostas boas (do seu jeito)
          <textarea rows={6} value={form.exemplos} onChange={set("exemplos")} maxLength={4000}
            placeholder={"Ex.:\nCliente: tem casa pra janeiro?\nEu: Tenho sim! Me conta as datas certinhas e quantas pessoas vêm, que já te mostro as opções livres pra você."} />
        </label>
        <label className="wide">Quando passar para você (humano)
          <textarea rows={3} value={form.passar_humano} onChange={set("passar_humano")} maxLength={1000}
            placeholder="Ex.: se o cliente quiser fechar, negociar valor ou pedir para falar comigo." />
        </label>
      </div>

      <p className="ia-fixed-rules">
        Regras que o treino não muda: a IA atende como você, sem se apresentar; nunca inventa preço
        nem disponibilidade, nunca confirma reserva e só responde quem você ativar no BancoLead.
        Conversa pessoal continua fora.
      </p>

      <div className="lead-form-actions">
        <button className="btn wa-main" type="button" disabled={busy || testing} aria-busy={busy || undefined} onClick={save}>
          {busy ? <><span className="btn-spinner" aria-hidden="true" />Salvando…</> : "Salvar meu treino"}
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
          <button className="btn ghost" type="button" disabled={testing || busy} aria-busy={testing || undefined} onClick={test}>
            {testing ? <><span className="btn-spinner" aria-hidden="true" />Pensando…</> : "Testar resposta"}
          </button>
        </div>
        {testing && (
          <div className="wa-messages ia-test-reply" aria-busy="true" aria-label="Gerando resposta de teste">
            <small>RESPOSTA DA SUA IA</small>
            <div className="skeleton skeleton-msg" /><div className="skeleton skeleton-msg short" />
          </div>
        )}
        {!testing && testReply && (
          <div className="wa-messages ia-test-reply reply-enter">
            <small>RESPOSTA DA SUA IA</small>
            <ul><li className="msg-agent"><span>Você</span><p>{testReply}</p></li></ul>
          </div>
        )}
      </section>
    </div>
  );
}
