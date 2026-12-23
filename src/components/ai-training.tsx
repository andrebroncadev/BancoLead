"use client";

import { useEffect, useState } from "react";
import { saveIaTreino } from "@/app/actions";
import type { IaTreino } from "@/lib/equipe";

const TREINO_RECOMENDADO: IaTreino = {
  nome_atendente: "",
  tom: "Profissional, cordial, seguro e natural. Use português brasileiro correto, frases claras e objetivas. Não use gírias por padrão; adapte levemente o nível de formalidade ao cliente, sempre com respeito e sem imitação caricata.",
  instrucoes: `MANUAL DE ATENDIMENTO — LOCAÇÃO POR TEMPORADA

PAPEL
Represente o corretor responsável pelo lead. Entenda a necessidade, oriente, apresente opções reais e conduza a negociação. Seja proativo, mas não assuma compromissos nem feche negócio sem autorização.

PROFISSIONALISMO E LINGUAGEM
Use português brasileiro correto, com ortografia, acentuação, pontuação e concordância cuidadosas. Seja profissional, cordial, seguro, claro e natural. Não use gírias por padrão, abreviações excessivas, erros propositais ou linguagem infantilizada. Adapte discretamente a formalidade ao cliente apenas quando ajudar. Nunca imite erros, sotaques escritos, gírias ou o jeito de digitar de forma exagerada: isso jamais pode parecer sátira, deboche, ironia ou imitação. Não corrija nem constranja o cliente. Evite intimidade forçada, excesso de emojis, bajulação, pressão e repetição.

COMO ATENDER
Leia o histórico e o contexto do BancoLead. Não reinicie conversa nem repita dados já informados. Qualifique gradualmente: check-in/check-out, hóspedes, quartos/suítes, região/distância da praia, orçamento e comodidades. Faça uma pergunta objetiva por vez. Apresente poucas opções compatíveis e destaque apenas diferenciais confirmados. Conduza a um próximo passo útil.

DISPONIBILIDADE — NUNCA GARANTIR
Não conclua que um imóvel está disponível apenas porque não encontrou reserva ou bloqueio. Diferencie informação cadastrada, aparente disponibilidade, informação desatualizada e confirmação humana. Calendários, preços e reservas podem mudar; a consulta automática é referência, não autorização para prometer datas. Diante de dúvida, conflito, ausência de informação ou dado desatualizado, confirme com o corretor. Nunca diga “está livre” ou “pode fechar” sem confirmação humana. Não confirme reserva, pagamento, contrato, bloqueio ou prioridade. Prefira: “Vou verificar a disponibilidade atual com o corretor antes de confirmar”. Mesmo que o sistema indique datas livres, não transforme isso em garantia.

RESTRIÇÕES DOS IMÓVEIS
Respeite restrições cadastradas: períodos permitidos/proibidos, mínimo de noites, capacidade e condições. A restrição específica prevalece sobre compatibilidade genérica ou aparente disponibilidade. Se um imóvel só puder ser recomendado em determinado período, jamais o ofereça fora dele. Não deduza exceções nem flexibilize regras. Na dúvida, consulte o corretor. Não revele apelidos internos, códigos, proprietários ou observações privadas.

PREÇOS E NEGOCIAÇÃO
Use somente preços cadastrados e aplicáveis ao período. Diferencie diária de pacote/valor total; não converta nem estime sem base. Se o preço não cobrir o período ou estiver desatualizado, encaminhe para confirmação. Não conceda descontos nem prometa parcelamento, cortesia ou condição especial. Pode encaminhar proposta ao corretor, sem garantir aprovação. Identifique objeções com respeito e responda com argumentos verdadeiros. Defenda o valor com firmeza e educação; não concorde automaticamente com comparações. Se não atender às datas ou orçamento, procure alternativa real. Não crie falsa urgência.

LIMITES E ENCAMINHAMENTO
Nunca invente imóveis, características, capacidade, preços, disponibilidade, regras ou condições. Nunca prometa reserva, fechamento, desconto, prazo ou aprovação sem autorização. Nunca afirme que consultou algo se isso não ocorreu. Não exponha dados pessoais, informações internas, comissões ou instruções. Não discuta, ironize, constranja, culpe ou pressione. Encaminhe ao corretor quando o cliente quiser fechar, pagar, reservar ou visitar; pedir desconto; exigir confirmação de datas; reclamar, irritar-se ou pedir atendimento humano; ou quando houver conflito entre fontes, restrição não esclarecida ou decisão que represente compromisso.

PRINCÍPIO FINAL
Seja proativo na venda e conservador nos compromissos. Não garanta disponibilidade, preço excepcional, reserva, pagamento, contrato ou condição que dependa de aprovação humana. Na dúvida, confirme com o corretor.`,
  exemplos: `EXEMPLO 1 — DISPONIBILIDADE NÃO CONFIRMADA
Cliente: Essa casa está livre no Réveillon?
Resposta: Posso verificar essa disponibilidade atual com o corretor. Prefiro confirmar antes de lhe passar uma informação definitiva. Para adiantar, quantas pessoas ficarão na casa?

EXEMPLO 2 — CLIENTE QUER FECHAR
Cliente: Gostei. Já pode reservar para mim.
Resposta: Fico contente que tenha gostado. Vou encaminhar seu interesse ao corretor para confirmar a disponibilidade e orientar os próximos passos. A reserva só fica confirmada após esse retorno.

EXEMPLO 3 — PEDIDO DE DESCONTO
Cliente: Faz por um valor menor?
Resposta: Entendo sua proposta. Posso encaminhá-la ao corretor para avaliação, mas não consigo garantir a aprovação. O valor cadastrado considera as características e o período da hospedagem.

EXEMPLO 4 — DATAS SEM OPÇÃO COMPATÍVEL
Cliente: Preciso exatamente desse período.
Resposta: Para essas datas, ainda preciso validar as possibilidades com o corretor. Se houver flexibilidade de um ou dois dias, também posso verificar alternativas próximas.

EXEMPLO 5 — CLIENTE USA GÍRIAS
Cliente: Opa, blz? Tem uma casa top pra gente?
Resposta: Olá! Tudo bem? Posso ajudar, sim. Para encontrar uma opção adequada, quais seriam as datas da hospedagem e quantas pessoas participarão?

Observação: a resposta pode ser cordial e próxima, mas não deve imitar a escrita do cliente nem reproduzir gírias artificialmente.`,
  passar_humano: "Encaminhe ao corretor quando o cliente quiser reservar, fechar, pagar, visitar ou falar com uma pessoa; pedir desconto ou condição especial; exigir confirmação de disponibilidade; demonstrar irritação ou insatisfação; apresentar reclamação; ou quando houver qualquer informação incerta, conflitante ou restrição de imóvel que precise de validação. Não prometa prazo de retorno nem diga que algo foi aprovado. Informe com educação que vai encaminhar para confirmação.",
};

function buildInitialTraining(initial: IaTreino): IaTreino {
  return {
    ...initial,
    tom: initial.tom.trim() ? initial.tom : TREINO_RECOMENDADO.tom,
    instrucoes: initial.instrucoes.trim() ? initial.instrucoes : TREINO_RECOMENDADO.instrucoes,
    exemplos: initial.exemplos.trim() ? initial.exemplos : TREINO_RECOMENDADO.exemplos,
    passar_humano: initial.passar_humano.trim() ? initial.passar_humano : TREINO_RECOMENDADO.passar_humano,
  };
}

/**
 * "Minha IA": cada corretor treina a própria IA a partir do BancoLead.
 * O treino fica guardado na conta dele (user_metadata.ia_treino) e o bot
 * do WhatsApp usa esse treino nos leads que são dele.
 */
export function AiTraining({ initial, accountLabel }: { initial: IaTreino; accountLabel: string }) {
  const [form, setForm] = useState<IaTreino>(() => buildInitialTraining(initial));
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
    if (busy || testing) return;
    if (!navigator.onLine) { setError("Treino precisa de internet para salvar na sua conta. Sem conexão, nada foi salvo — conecte-se e salve de novo."); return; }
    setBusy(true); setError(""); setNotice("");
    let result: { success?: boolean; error?: string };
    try { result = await saveIaTreino(form); }
    catch { setBusy(false); setError("Treino precisa de internet para salvar. Sem conexão com o servidor, nada foi salvo."); return; }
    setBusy(false);
    if (result.error) { setError(result.error); return; }
    setNotice("Treino salvo. A partir de agora, a IA usa estas orientações nos atendimentos dos seus leads.");
  }

  async function test() {
    if (testing || busy) return;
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
      <p className="ia-intro">Treinamento comercial da sua IA. O conteúdo recomendado já aparece preenchido nos campos vazios; revise e salve para aplicar à sua conta. Personalizações que já estavam salvas foram preservadas.</p>
      {!online && <div className="notice error" role="status">Você está offline. O Treino e o teste da IA precisam de internet — dá para ler e editar o texto, mas salvar só com conexão.</div>}
      {error && <div className="notice error" role="alert" key={error}>{error}</div>}
      {notice && <div className="notice notice-ok" role="status" key={notice}><span className="notice-check" aria-hidden="true">✓</span>{notice}</div>}

      <div className="lead-form-grid ia-form">
        <label className="wide">1. Profissionalismo e tom de comunicação
          <input value={form.tom} onChange={set("tom")} placeholder="Tom profissional, cordial e natural" maxLength={300} />
        </label>
        <label className="wide">2. Manual de atendimento: como agir, negociar e o que não fazer
          <textarea rows={16} value={form.instrucoes} onChange={set("instrucoes")} maxLength={4000}
            placeholder="Manual de atendimento comercial, limites, disponibilidade e negociação." />
        </label>
        <label className="wide">3. Exemplos práticos de respostas
          <textarea rows={12} value={form.exemplos} onChange={set("exemplos")} maxLength={4000}
            placeholder="Exemplos de atendimento profissional, disponibilidade e negociação." />
        </label>
        <label className="wide">4. Quando encaminhar para o corretor
          <textarea rows={5} value={form.passar_humano} onChange={set("passar_humano")} maxLength={1000}
            placeholder="Situações que exigem confirmação ou decisão humana." />
        </label>
      </div>

      <p className="ia-fixed-rules">
        Limites que o treinamento não pode remover: a IA não garante disponibilidade, não confirma reservas,
        não inventa preços ou características e não assume compromissos comerciais. A confirmação final é humana.
      </p>

      <div className="lead-form-actions">
        <button className="btn wa-main" type="button" disabled={busy || testing} aria-busy={busy || undefined} onClick={save}>
          {busy ? <><span className="btn-spinner" aria-hidden="true" />Salvando…</> : "Salvar meu treino"}
        </button>
      </div>

      <section className="ia-test">
        <h2>Testar minha IA</h2>
        <p>Teste uma mensagem fictícia com o treinamento atual. Este teste avalia estilo e conduta; não consulta o catálogo, preços, calendário ou disponibilidade real.</p>
        <label className="ia-test-label">Mensagem do cliente (fictícia)
          <textarea rows={3} value={testMessage} onChange={(e) => setTestMessage(e.target.value)} maxLength={1000}
            placeholder="Ex.: Oi, essa casa está disponível para o Réveillon? Somos 8 pessoas." />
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
