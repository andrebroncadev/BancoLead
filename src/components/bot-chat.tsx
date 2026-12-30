"use client";

import { useEffect, useRef, useState } from "react";
import { deleteBotRule, saveBotRule } from "@/app/actions";

type Mode = "roleplay" | "ensinar";
type Msg = {
  id: number;
  role: "user" | "bot";
  /** roleplay: balões separados como no WhatsApp; ensinar: um texto. */
  balloons: string[];
  regra?: string | null;
  regraEstado?: "pendente" | "salvando" | "salva" | "descartada";
  /** "codigo" = garantido por lógica; "treino" = entra no prompt. */
  garantia?: "codigo" | "treino" | null;
  /** Selo discreto de bastidor (roleplay), nunca balão do cliente. */
  bastidor?: string | null;
};

let nextId = 1;

/**
 * "Falar com o bot" (aba Bot): roleplay como lead e modo Ensinar.
 * Isolado do envio real — nada vai para o WhatsApp nem vira lead.
 * Regra salva entra no treino do corretor e vale nas conversas reais.
 */
export function BotChat({ initialRules }: { initialRules: string[] }) {
  const [mode, setMode] = useState<Mode>("roleplay");
  const [chats, setChats] = useState<Record<Mode, Msg[]>>({ roleplay: [], ensinar: [] });
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [rules, setRules] = useState<string[]>(initialRules);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [contexto, setContexto] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const messages = chats[mode];
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [messages.length, busy]);

  function push(m: Mode, msg: Omit<Msg, "id">) {
    setChats((prev) => ({ ...prev, [m]: [...prev[m], { ...msg, id: nextId++ }] }));
  }

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    if (!navigator.onLine) { setError("Falar com o bot precisa de internet."); return; }
    const m = mode;
    const history = [...chats[m], { id: nextId, role: "user" as const, balloons: [text] }];
    push(m, { role: "user", balloons: [text] });
    setInput("");
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/bot-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: m,
          messages: history.map((x) => ({ role: x.role, content: x.balloons.join("\n") })),
          ...(m === "ensinar" && contexto ? { contexto } : {}),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Não foi possível falar com o bot agora.");
      if (m === "roleplay") {
        const balloons = (Array.isArray(payload.balloons) ? payload.balloons : []).map(String).filter(Boolean);
        if (!balloons.length) throw new Error("O bot não respondeu. Tente de novo.");
        push(m, { role: "bot", balloons, bastidor: typeof payload.bastidor === "string" ? payload.bastidor : null });
      } else {
        push(m, {
          role: "bot",
          balloons: [String(payload.resposta || "")],
          regra: typeof payload.regra === "string" && payload.regra.trim() ? payload.regra.trim() : null,
          regraEstado: "pendente",
          garantia: payload.garantia === "codigo" || payload.garantia === "treino" ? payload.garantia : null,
        });
        setContexto("");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível falar com o bot agora.");
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  function corrigir(msg: Msg) {
    setContexto(msg.balloons.join(" "));
    setMode("ensinar");
    setInput("Nessa resposta, ");
    setError("");
    setTimeout(() => inputRef.current?.focus(), 50);
  }

  async function salvarRegra(msg: Msg) {
    if (!msg.regra || msg.regraEstado === "salvando") return;
    setChats((prev) => ({
      ...prev,
      ensinar: prev.ensinar.map((x) => x.id === msg.id ? { ...x, regraEstado: "salvando" as const } : x),
    }));
    const result = await saveBotRule(msg.regra).catch((): { error: string; regras?: string[] } => ({ error: "Sem conexão com o servidor." }));
    if (result.error) {
      setError(result.error);
      setChats((prev) => ({
        ...prev,
        ensinar: prev.ensinar.map((x) => x.id === msg.id ? { ...x, regraEstado: "pendente" as const } : x),
      }));
      return;
    }
    if (result.regras) setRules(result.regras);
    setChats((prev) => ({
      ...prev,
      ensinar: prev.ensinar.map((x) => x.id === msg.id ? { ...x, regraEstado: "salva" as const } : x),
    }));
  }

  function descartarRegra(msg: Msg) {
    setChats((prev) => ({
      ...prev,
      ensinar: prev.ensinar.map((x) => x.id === msg.id ? { ...x, regraEstado: "descartada" as const } : x),
    }));
  }

  async function apagarRegra(rule: string) {
    const result = await deleteBotRule(rule).catch((): { error: string; regras?: string[] } => ({ error: "Sem conexão com o servidor." }));
    if (result.error) { setError(result.error); return; }
    if (result.regras) setRules(result.regras);
  }

  function recomecar() {
    setChats((prev) => ({ ...prev, [mode]: [] }));
    setContexto("");
    setError("");
    inputRef.current?.focus();
  }

  return (
    <section className="bot-chat" aria-label="Falar com o bot">
      <div className="bot-chat-head">
        <h2>Falar com o bot</h2>
        <button type="button" className="btn ghost bot-chat-restart" onClick={recomecar} disabled={busy || !messages.length}>
          Recomeçar
        </button>
      </div>

      <div className="bot-chat-modes" role="tablist" aria-label="Modo da conversa">
        <button type="button" role="tab" aria-selected={mode === "roleplay"}
          className={`bot-chat-mode${mode === "roleplay" ? " active" : ""}`} onClick={() => setMode("roleplay")}>
          Roleplay
        </button>
        <button type="button" role="tab" aria-selected={mode === "ensinar"}
          className={`bot-chat-mode${mode === "ensinar" ? " active" : ""}`} onClick={() => setMode("ensinar")}>
          Ensinar
        </button>
      </div>

      {error && <div className="notice error" role="alert">{error}</div>}

      <div className="bot-chat-messages" aria-live="polite">
        {!messages.length && (
          <p className="bot-chat-empty">
            {mode === "roleplay"
              ? "Escreva como se fosse o lead. O bot responde como responderia no WhatsApp."
              : "Fale com o bot do seu jeito: corrija, ensine uma regra, pergunte como ele responderia."}
          </p>
        )}
        {messages.map((msg) => (
          <div key={msg.id} className={`bot-chat-turn ${msg.role}`}>
            {msg.balloons.map((b, i) => (
              <div key={i} className={`bot-chat-bubble ${msg.role}`}><p>{b}</p></div>
            ))}
            {mode === "roleplay" && msg.role === "bot" && msg.bastidor && (
              <p className="bot-chat-bastidor">{msg.bastidor}</p>
            )}
            {mode === "roleplay" && msg.role === "bot" && (
              <button type="button" className="bot-chat-fix" onClick={() => corrigir(msg)}>Corrigir</button>
            )}
            {mode === "ensinar" && msg.role === "bot" && msg.regra && msg.regraEstado !== "descartada" && (
              <div className="bot-chat-learned">
                <strong>{msg.regraEstado === "salva" ? "Aprendi ✓" : "Regra nova:"}</strong>
                <p>{msg.regra}</p>
                <p className="bot-chat-garantia">
                  {msg.garantia === "codigo"
                    ? "Garantido no código: salvou, vale já na próxima resposta."
                    : "Entra no treino do bot: ele segue como instrução, sem trava de código — pode falhar."}
                </p>
                {msg.regraEstado === "salva" ? (
                  <span className="bot-chat-saved">Salvo e valendo na próxima resposta ✓</span>
                ) : (
                  <div className="bot-chat-learned-actions">
                    <button type="button" className="btn wa-main" disabled={msg.regraEstado === "salvando"}
                      onClick={() => void salvarRegra(msg)}>
                      {msg.regraEstado === "salvando" ? "Salvando…" : "Salvar no treino"}
                    </button>
                    <button type="button" className="btn ghost" disabled={msg.regraEstado === "salvando"}
                      onClick={() => descartarRegra(msg)}>
                      Descartar
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
        {busy && <div className="bot-chat-turn bot" aria-busy="true"><div className="bot-chat-bubble bot typing"><span /><span /><span /></div></div>}
        <div ref={endRef} />
      </div>

      {mode === "ensinar" && contexto && (
        <div className="bot-chat-context">
          <span>Corrigindo: “{contexto}”</span>
          <button type="button" aria-label="Tirar contexto" onClick={() => setContexto("")}>×</button>
        </div>
      )}

      <div className="bot-chat-compose">
        <textarea ref={inputRef} rows={2} value={input} maxLength={2000}
          placeholder={mode === "roleplay" ? "Mensagem do lead…" : "Ensina o bot…"}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} />
        <button type="button" className="btn wa-main bot-chat-send" disabled={busy || !input.trim()} onClick={() => void send()}>
          {busy ? "…" : "Enviar"}
        </button>
      </div>

      <section className={`ia-fold bot-chat-rules${rulesOpen ? " open" : ""}`}>
        <button type="button" className="ia-fold-head" aria-expanded={rulesOpen} onClick={() => setRulesOpen(!rulesOpen)}>
          <span>Regras aprendidas ({rules.length})</span>
          <span className="ia-fold-chev" aria-hidden="true">›</span>
        </button>
        {rulesOpen && (
          <div className="ia-fold-body">
            {!rules.length && <p className="bot-chat-empty">Nenhuma ainda. Ensine no modo Ensinar e salve a regra.</p>}
            <ul className="bot-chat-rule-list">
              {rules.map((rule) => (
                <li key={rule}>
                  <span>{rule}</span>
                  <button type="button" className="bot-chat-rule-del" aria-label={`Apagar regra: ${rule}`}
                    onClick={() => void apagarRegra(rule)}>
                    Apagar
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </section>
  );
}
