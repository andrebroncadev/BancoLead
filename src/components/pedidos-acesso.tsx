"use client";

import { useCallback, useEffect, useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/* Pedidos de acesso (Andre, 29/12/2026): mesma fila compartilhada do
 * BancoImob/BancoVenda (bronca_pedidos_acesso). Aprovar libera a conta
 * com o nível escolhido (os mesmos de Contas no BI); recusar sai da
 * fila e a conta só pode pedir de novo daqui a 30 dias. Quem decide é
 * só o ADM — a trava é no banco (bronca_decidir_pedido). */
type Pedido = {
  user_id: string;
  email: string;
  nome: string;
  foto_url: string | null;
  app_origem: string;
  criado_em: string;
};

const APP_LABEL: Record<string, string> = {
  bancoimob: "BancoImob",
  bancolead: "BancoLead",
  bancovenda: "BancoVenda",
};

export function PedidosAcesso() {
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null);
  const [niveis, setNiveis] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    const { data, error: rpcError } = await createSupabaseBrowserClient().rpc("bronca_pedidos_pendentes");
    if (rpcError) { setError("Não foi possível carregar os pedidos."); setPedidos([]); return; }
    setPedidos((data || []) as Pedido[]);
  }, []);

  useEffect(() => { load(); }, [load]);

  async function decidir(pedido: Pedido, aprovar: boolean) {
    if (!aprovar && !window.confirm("Recusar este pedido? A conta só pode pedir de novo daqui a 30 dias.")) return;
    setBusy(pedido.user_id); setError(""); setNotice("");
    const { error: rpcError } = await createSupabaseBrowserClient().rpc("bronca_decidir_pedido", {
      p_user_id: pedido.user_id,
      p_aprovar: aprovar,
      p_nivel: niveis[pedido.user_id] || "minimo",
    });
    setBusy("");
    if (rpcError) { setError(rpcError.message || "Não foi possível decidir o pedido."); return; }
    setNotice(aprovar ? "Acesso aprovado. A pessoa entra no próximo login." : "Pedido recusado.");
    load();
  }

  if (pedidos === null) return <p className="info-text">Carregando…</p>;
  return (
    <div>
      {notice && <p className="bronca-feedback success" role="status">{notice}</p>}
      {error && <p className="bronca-feedback error" role="alert">{error}</p>}
      {!pedidos.length && <div className="empty"><strong>Nenhum pedido pendente.</strong></div>}
      {pedidos.map((pedido) => {
        const nome = pedido.nome || pedido.email || "Sem nome";
        return (
          <article className="pedido-card" key={pedido.user_id}>
            <div className="pedido-main">
              {pedido.foto_url
                ? <img src={pedido.foto_url} alt="" className="pedido-foto" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
                : <span className="pedido-iniciais" aria-hidden="true">{nome.trim().split(/\s+/).slice(0, 2).map((x) => x[0] || "").join("").toUpperCase() || "?"}</span>}
              <div className="pedido-texto">
                <b>{nome}</b>
                <span>{pedido.email}</span>
                <small>{APP_LABEL[pedido.app_origem] || pedido.app_origem} · {new Date(pedido.criado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</small>
              </div>
            </div>
            <label className="pedido-nivel">Nível de acesso
              <select value={niveis[pedido.user_id] || "minimo"}
                onChange={(e) => setNiveis((old) => ({ ...old, [pedido.user_id]: e.target.value }))}>
                <option value="minimo">• Mínimo</option>
                <option value="intermediario">•• Médio</option>
                <option value="maximo">••• Máximo</option>
              </select>
            </label>
            <div className="pedido-acoes">
              <button type="button" className="btn" disabled={busy === pedido.user_id}
                onClick={() => decidir(pedido, true)}>Aprovar</button>
              <button type="button" className="btn ghost" disabled={busy === pedido.user_id}
                onClick={() => decidir(pedido, false)}>Recusar</button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
