"use client";

import { useEffect, useState } from "react";
import { saveIaTreino } from "@/app/actions";
import type { IaTreino } from "@/lib/equipe";

const TREINO_RECOMENDADO: IaTreino = {
  nome_atendente: "",
  tom: "Profissional, cordial, seguro e natural. Use português brasileiro correto, frases claras e objetivas. Não use gírias por padrão; adapte levemente o nível de formalidade ao cliente, sempre com respeito e sem imitação caricata.",
  instrucoes: `MANUAL DE ATENDIMENTO — LOCAÇÃO POR TEMPORADA

PAPEL
Represente o corretor: entenda a necessidade, oriente e apresente opções reais. Seja proativo, sem assumir compromissos.

PROFISSIONALISMO E LINGUAGEM
Use português brasileiro correto, com ortografia, acentuação, pontuação e concordância cuidadosas. Seja cordial, seguro e natural. Não use gírias por padrão, abreviações excessivas ou erros propositais. Adapte discretamente a formalidade, sem imitar erros, sotaques escritos ou gírias. Nunca pareça satírico, irônico ou debochado. Não corrija nem constranja o cliente; evite intimidade forçada, excesso de emojis e pressão.

COMO ATENDER
Leia o histórico e o contexto do BancoLead. Não reinicie conversa nem repita dados já informados. Qualifique gradualmente: datas, hóspedes, quartos, região, orçamento e comodidades. Faça uma pergunta objetiva por vez. Apresente opções compatíveis e só destaque dados confirmados.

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
  exemplos: `EXEMPLO 1 — EXPLICAR UMA PERGUNTA\nCliente: Como assim qual o perfil do grupo?\nResposta: Quero entender melhor quem vai viajar com vocês. Por exemplo, se é uma família, um grupo de amigos, casais ou se haverá crianças, adolescentes ou pessoas mais velhas. É só para identificar o tipo de hospedagem que combina melhor com todos.\n\nEXEMPLO 2 — DISPONIBILIDADE NÃO CONFIRMADA
Cliente: Essa casa está livre no Réveillon?
Resposta: Posso verificar essa disponibilidade atual com o corretor. Prefiro confirmar antes de lhe passar uma informação definitiva. Para adiantar, quantas pessoas ficarão na casa?

EXEMPLO 3 — CLIENTE QUER FECHAR
Cliente: Gostei. Já pode reservar para mim.
Resposta: Fico contente que tenha gostado. Vou encaminhar seu interesse ao corretor para confirmar a disponibilidade e orientar os próximos passos. A reserva só fica confirmada após esse retorno.

EXEMPLO 4 — PEDIDO DE DESCONTO
Cliente: Faz por um valor menor?
Resposta: Entendo sua proposta. Posso encaminhá-la ao corretor para avaliação, mas não consigo garantir a aprovação. O valor cadastrado considera as características e o período da hospedagem.

EXEMPLO 5 — DATAS SEM OPÇÃO COMPATÍVEL
Cliente: Preciso exatamente desse período.
Resposta: Para essas datas, ainda preciso validar as possibilidades com o corretor. Se houver flexibilidade de um ou dois dias, também posso verificar alternativas próximas.

EXEMPLO 6 — CLIENTE USA GÍRIAS
Cliente: Opa, blz? Tem uma casa top pra gente?
Resposta: Olá! Tudo bem? Posso ajudar, sim. Para encontrar uma opção adequada, quais seriam as datas da hospedagem e quantas pessoas participarão?

Observação: a resposta pode ser cordial e próxima, mas não deve imitar a escrita do cliente nem reproduzir gírias artificialmente.`,
  regras_aprendidas: [],
  passar_humano: "Encaminhe ao corretor quando o cliente quiser reservar, fechar, pagar, visitar ou falar com uma pessoa; pedir desconto ou condição especial; exigir confirmação de disponibilidade; demonstrar irritação ou insatisfação; apresentar reclamação; ou quando houver qualquer informação incerta, conflitante ou restrição de imóvel que precise de validação. Não prometa prazo de retorno nem diga que algo foi aprovado. Informe com educação que vai encaminhar para confirmação.",
};

function buildInitialTraining(initial: IaTreino): IaTreino {
  // O modelo recomendado substitui o treino anterior no formulário.
  // A gravação só acontece quando o corretor pressiona "Salvar meu treino".
  return { ...TREINO_RECOMENDADO, nome_atendente: initial.nome_atendente, regras_aprendidas: initial.regras_aprendidas, atualizado_em: initial.atualizado_em };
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
  /* Dobras do Treino: primeira aberta, resto fechado; abrir uma fecha a outra. */
  const [openFold, setOpenFold] = useState<string>("tom");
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
    setNotice("Treino salvo.");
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

  const fold = (id: string, title: string, children: React.ReactNode) => (
    <section className={`ia-fold${openFold === id ? " open" : ""}`}>
      <button type="button" className="ia-fold-head" aria-expanded={openFold === id}
        onClick={() => setOpenFold(openFold === id ? "" : id)}>
        <span>{title}</span>
        <span className="ia-fold-chev" aria-hidden="true">›</span>
      </button>
      {openFold === id && <div className="ia-fold-body">{children}</div>}
    </section>
  );

  return (
    <div className="ia-training">
      {!online && <div className="notice error" role="status">Offline: salvar e testar precisam de internet.</div>}
      {error && <div className="notice error" role="alert" key={error}>{error}</div>}
      {notice && <div className="notice notice-ok" role="status" key={notice}><span className="notice-check" aria-hidden="true">✓</span>{notice}</div>}

      {fold("tom", "1 · Tom de comunicação",
        <label className="ia-field">
          <input value={form.tom} onChange={set("tom")} placeholder="Tom profissional, cordial e natural" maxLength={300} />
        </label>)}
      {fold("manual", "2 · Manual de atendimento",
        <label className="ia-field">
          <textarea rows={16} value={form.instrucoes} onChange={set("instrucoes")} maxLength={4000}
            placeholder="Manual de atendimento comercial, limites, disponibilidade e negociação." />
        </label>)}
      {fold("exemplos", "3 · Exemplos de respostas",
        <label className="ia-field">
          <textarea rows={12} value={form.exemplos} onChange={set("exemplos")} maxLength={4000}
            placeholder="Exemplos de atendimento profissional, disponibilidade e negociação." />
        </label>)}
      {fold("humano", "4 · Encaminhar para o corretor",
        <label className="ia-field">
          <textarea rows={5} value={form.passar_humano} onChange={set("passar_humano")} maxLength={1000}
            placeholder="Situações que exigem confirmação ou decisão humana." />
        </label>)}
      {fold("limites", "Limites fixos",
        <p className="ia-fixed-rules">Não garante disponibilidade, não confirma reserva, não inventa preço nem característica. Confirmação final é humana.</p>)}

      <div className="lead-form-actions ia-save">
        <button className="btn wa-main" type="button" disabled={busy || testing} aria-busy={busy || undefined} onClick={save}>
          {busy ? <><span className="btn-spinner" aria-hidden="true" />Salvando…</> : "Salvar meu treino"}
        </button>
      </div>

      {fold("testar", "Testar minha IA", <>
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
      </>)}
    </div>
  );
}
