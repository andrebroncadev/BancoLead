"use client";

/* Botão "Enviar lead" (Andre, 01/01/2027): monta o card do lead em
 * texto puro formatado para WhatsApp. Ao tocar, o modal mostra os
 * imóveis recomendados daquele lead para selecionar 1 (o card sai com
 * o link do anúncio dele); o checkbox "Todos" amplia para o catálogo
 * ativo inteiro, com busca. A prévia é editável e nada sai sozinho:
 * "WhatsApp" abre o WhatsApp dele com o texto pronto para escolher o
 * destino (grupo ou quem for), "Proprietário" abre direto a conversa
 * do proprietário quando há número cadastrado, e "Copiar" copia.
 * Sem telefone/contato do lead no texto; campo faltante omite a linha. */

import { useEffect, useMemo, useRef, useState } from "react";
import { getEnviarLeadCatalogo, type EnviarLeadImovel } from "@/app/actions";
import { anuncioUrl, formatDateBR, whatsappUrl } from "@/lib/consulta";

export type EnviarLeadDados = {
  nome: string;
  checkin: string | null;
  checkout: string | null;
  pessoas: number | null;
  adultos: number | null;
  criancas: number | null;
  orcamento: string | null;
};

export type EnviarLeadRecomendado = {
  propertyId: string;
  availability?: "disponivel" | "a_confirmar" | "indisponivel";
};

const AVAIL_LABEL: Record<string, string> = {
  disponivel: "Livre no período",
  a_confirmar: "A confirmar",
  indisponivel: "Indisponível no período",
};
const AVAIL_ORDEM: Record<string, number> = { disponivel: 0, a_confirmar: 1, indisponivel: 2 };

function noites(checkin: string | null, checkout: string | null): number | null {
  if (!checkin || !checkout) return null;
  const inicio = Date.parse(checkin.slice(0, 10) + "T00:00:00Z");
  const fim = Date.parse(checkout.slice(0, 10) + "T00:00:00Z");
  if (Number.isNaN(inicio) || Number.isNaN(fim) || fim <= inicio) return null;
  return Math.round((fim - inicio) / 86400000);
}

function nomeImovel(imovel: EnviarLeadImovel): string {
  const base = imovel.apelido || imovel.titulo;
  return imovel.proprietario ? `${base} — ${imovel.proprietario}` : base;
}

/** Card em texto puro, negrito de WhatsApp com *asterisco*. */
export function textoEnviarLead(lead: EnviarLeadDados, imovel: EnviarLeadImovel | null): string {
  const linhas: string[] = ["*Lead — locação de temporada*", ""];
  linhas.push(`*Cliente:* ${lead.nome}`);
  const de = formatDateBR(lead.checkin);
  const ate = formatDateBR(lead.checkout);
  if (de || ate) {
    const n = noites(lead.checkin, lead.checkout);
    const periodo = de && ate ? `${de} a ${ate}` : de ? `a partir de ${de}` : `até ${ate}`;
    linhas.push(`*Período:* ${periodo}${n ? ` · ${n} noite${n === 1 ? "" : "s"}` : ""}`);
  }
  if (lead.pessoas != null) {
    const detalhe = lead.adultos != null
      ? ` (${lead.adultos} adulto${lead.adultos === 1 ? "" : "s"}${lead.criancas ? ` + ${lead.criancas} criança${lead.criancas === 1 ? "" : "s"}` : ""})`
      : "";
    linhas.push(`*Pessoas:* ${lead.pessoas} pessoa${lead.pessoas === 1 ? "" : "s"}${detalhe}`);
  }
  if (lead.orcamento) linhas.push(`*Orçamento:* ${lead.orcamento}`);
  if (imovel) {
    linhas.push("", `*Imóvel:* ${nomeImovel(imovel)}${imovel.codigo ? ` (cód. ${imovel.codigo})` : ""}`);
    linhas.push(`*Anúncio:* ${anuncioUrl(imovel.id)}`);
    const waProprietario = whatsappUrl(imovel.proprietarioWhatsapp);
    if (imovel.proprietario && waProprietario) {
      linhas.push(`*Proprietário:* ${imovel.proprietario} — ${waProprietario}`);
    }
  }
  linhas.push("", "Você tem disponibilidade nesse período?");
  return linhas.join("\n");
}

const IconWhatsApp = () => (
  <svg className="menu-ico wa" viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.2 14.2c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.4-.7-2.9-1.2-4.7-4.1-4.9-4.3-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .6l-.4.6-.4.5c-.1.1-.3.3-.1.6.2.3.8 1.4 1.8 2.2 1.2 1.1 2.3 1.5 2.6 1.6.3.1.5.1.7-.1l1-1.2c.2-.3.4-.2.7-.1l2.1 1c.3.2.5.3.6.4 0 .1 0 .7-.2 1.2Z"/></svg>
);

export function EnviarLeadModal({ lead, recomendados, onClose }: {
  lead: EnviarLeadDados;
  recomendados: EnviarLeadRecomendado[];
  onClose: () => void;
}) {
  const [catalogo, setCatalogo] = useState<EnviarLeadImovel[] | null>(null);
  const [erro, setErro] = useState("");
  const [todos, setTodos] = useState(false);
  const [busca, setBusca] = useState("");
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  const [copiado, setCopiado] = useState(false);
  const textoRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    let vivo = true;
    getEnviarLeadCatalogo()
      .then((resultado) => {
        if (!vivo) return;
        if (resultado.error || !resultado.imoveis) { setErro(resultado.error || "Não consegui ler o catálogo agora."); return; }
        setCatalogo(resultado.imoveis);
      })
      .catch(() => { if (vivo) setErro("Não consegui ler o catálogo agora. Tente de novo."); });
    return () => { vivo = false; };
  }, []);

  const disponibilidadePorId = useMemo(() => {
    const mapa = new Map<string, string>();
    recomendados.forEach((item) => mapa.set(item.propertyId, item.availability || "a_confirmar"));
    return mapa;
  }, [recomendados]);

  const recomendadosOrdenados = useMemo(() => {
    if (!catalogo) return [];
    const porId = new Map(catalogo.map((imovel) => [imovel.id, imovel]));
    return recomendados
      .map((item) => porId.get(item.propertyId))
      .filter((imovel): imovel is EnviarLeadImovel => !!imovel)
      .sort((a, b) => (AVAIL_ORDEM[disponibilidadePorId.get(a.id) || "a_confirmar"] ?? 1)
        - (AVAIL_ORDEM[disponibilidadePorId.get(b.id) || "a_confirmar"] ?? 1));
  }, [catalogo, recomendados, disponibilidadePorId]);

  /* Seleção inicial: primeiro recomendado livre no período. */
  useEffect(() => {
    if (!catalogo || selecionadoId) return;
    const primeiro = recomendadosOrdenados[0];
    if (primeiro) setSelecionadoId(primeiro.id);
  }, [catalogo, recomendadosOrdenados, selecionadoId]);

  const selecionado = useMemo(
    () => catalogo?.find((imovel) => imovel.id === selecionadoId) || null,
    [catalogo, selecionadoId],
  );

  /* Trocar o imóvel regenera o card (o link precisa acompanhar);
   * edição manual vale até a próxima troca de imóvel. */
  useEffect(() => {
    if (!catalogo) return;
    setTexto(textoEnviarLead(lead, selecionado));
    setCopiado(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogo, selecionadoId]);

  const lista = useMemo(() => {
    if (!catalogo) return [];
    if (!todos) return recomendadosOrdenados;
    const termo = busca.trim().toLowerCase();
    const filtrados = termo
      ? catalogo.filter((imovel) => [imovel.codigo, imovel.apelido, imovel.titulo, imovel.proprietario, imovel.bairro, imovel.cidade]
        .filter(Boolean).join(" ").toLowerCase().includes(termo))
      : catalogo;
    return [...filtrados].sort((a, b) => {
      const ordemA = disponibilidadePorId.has(a.id) ? AVAIL_ORDEM[disponibilidadePorId.get(a.id)!] : 3;
      const ordemB = disponibilidadePorId.has(b.id) ? AVAIL_ORDEM[disponibilidadePorId.get(b.id)!] : 3;
      return ordemA - ordemB || String(a.codigo || "").localeCompare(String(b.codigo || ""), "pt-BR", { numeric: true });
    });
  }, [catalogo, todos, busca, recomendadosOrdenados, disponibilidadePorId]);

  const waProprietario = selecionado ? whatsappUrl(selecionado.proprietarioWhatsapp) : null;
  const textoCodificado = encodeURIComponent(texto);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
    } catch {
      textoRef.current?.focus();
      textoRef.current?.select();
      document.execCommand("copy");
      setCopiado(true);
    }
  }

  return (
    <div className="info-backdrop enviar-lead-backdrop" role="presentation" onClick={onClose}>
      <section className="info-modal enviar-lead-modal" role="dialog" aria-modal="true" aria-label={`Enviar lead ${lead.nome}`} onClick={(e) => e.stopPropagation()}>
        <div className="info-head">
          <div><small className="kicker">WHATSAPP</small><h2>Enviar lead</h2></div>
          <button type="button" className="info-close" aria-label="Fechar" onClick={onClose}>×</button>
        </div>

        <div className="enviar-lead-topo">
          <h3>Imóveis recomendados</h3>
          <label className="enviar-lead-todos">
            <input type="checkbox" checked={todos} onChange={(e) => setTodos(e.currentTarget.checked)} />
            Todos
          </label>
        </div>
        {todos && (
          <input className="enviar-lead-busca" type="search" inputMode="search" autoComplete="off"
            aria-label="Buscar imóvel no catálogo" placeholder="Buscar por código, apelido, proprietário…"
            value={busca} onChange={(e) => setBusca(e.currentTarget.value)} />
        )}

        {erro && <p className="tunnel-error" role="alert">{erro}</p>}
        {!catalogo && !erro && <p className="info-text" aria-busy="true">Carregando imóveis…</p>}
        {catalogo && (
          <div className="enviar-lead-lista" role="radiogroup" aria-label="Imóvel do card">
            {lista.map((imovel) => {
              const disponibilidade = disponibilidadePorId.get(imovel.id);
              const ativo = imovel.id === selecionadoId;
              return (
                <button key={imovel.id} type="button" role="radio" aria-checked={ativo}
                  className={`enviar-lead-item${ativo ? " is-selected" : ""}${disponibilidade === "indisponivel" ? " is-unavailable" : ""}`}
                  onClick={() => setSelecionadoId(imovel.id)}>
                  <span className="enviar-lead-radio" aria-hidden="true" />
                  <span className="enviar-lead-item-texto">
                    <strong>{imovel.codigo ? `Cód. ${imovel.codigo} · ` : ""}{nomeImovel(imovel)}</strong>
                    <small>{[imovel.bairro || imovel.cidade,
                      imovel.capacidade != null ? `${imovel.capacidade} pessoas` : null,
                      imovel.suites != null ? `${imovel.suites} suítes` : null,
                      imovel.distanciaPraia == null ? null : imovel.distanciaPraia === 0 ? "Pé na areia" : `${imovel.distanciaPraia} m do mar`,
                    ].filter(Boolean).join(" · ")}</small>
                  </span>
                  {disponibilidade && <span className={`budget-badge avail-${disponibilidade}`}>{AVAIL_LABEL[disponibilidade]}</span>}
                </button>
              );
            })}
            {!lista.length && (
              <p className="info-text">{todos
                ? "Nenhum imóvel com essa busca."
                : "Nenhum recomendado para este lead agora — marque “Todos” para escolher no catálogo."}</p>
            )}
          </div>
        )}

        <label className="enviar-lead-texto">
          <span>Texto</span>
          <textarea ref={textoRef} rows={11} value={texto}
            onChange={(e) => { setTexto(e.currentTarget.value); setCopiado(false); }} />
        </label>

        <div className="enviar-lead-acoes">
          <a className="btn primary" href={`https://wa.me/?text=${textoCodificado}`} target="_blank" rel="noreferrer">
            <IconWhatsApp />WhatsApp
          </a>
          {waProprietario && selecionado?.proprietario && (
            <a className="btn secondary" href={`${waProprietario}?text=${textoCodificado}`} target="_blank" rel="noreferrer">
              Proprietário
            </a>
          )}
          <button type="button" className="btn secondary" onClick={() => void copiar()}>
            {copiado ? "Copiado ✓" : "Copiar"}
          </button>
        </div>
      </section>
    </div>
  );
}
