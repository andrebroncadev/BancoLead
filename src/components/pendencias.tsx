"use client";
import { useState } from "react";
import { markPromiseDone, scanPromises } from "@/app/actions";

type Item = { leadId: string; leadName: string; profileId: string; texto: string; em: string | null };

export function Pendencias({ items, phones = [] }: { items: Item[]; phones?: string[] }) {
  const [list, setList] = useState(items);
  const [busy, setBusy] = useState("");
  async function resolve(item: Item) {
    const key = item.profileId + item.texto;
    if (busy) return;
    setBusy(key);
    const r = await markPromiseDone(item.profileId, item.texto);
    setBusy("");
    if (!r.error) setList((cur) => cur.filter((x) => !(x.profileId === item.profileId && x.texto === item.texto)));
  }
  const [scanning, setScanning] = useState(false);
  const scanButton = (
    <button type="button" className="btn secondary" disabled={scanning} onClick={() => { setScanning(true); void scanPromises(phones).then(() => window.location.reload()); }}>
      {scanning ? "Varrendo WhatsApp…" : "Buscar promessas no WhatsApp (7 dias)"}
    </button>
  );
  if (!list.length) return <div><div className="notice notice-ok" role="status">Nenhuma promessa pendente. Quando o bot prometer algo a um lead, aparece aqui.</div>{scanButton}</div>;
  return (
    <div>
      <div style={{ marginBottom: 12 }}>{scanButton}</div>
      {list.map((item) => (
        <div key={item.profileId + item.texto} className="notice aviso-qualificado" role="status" style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
          <span>📌 <strong>{item.leadName}:</strong> {item.texto}
            {item.em ? <small> · {new Date(item.em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</small> : null}
          </span>
          <span style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn primary" disabled={busy === item.profileId + item.texto} onClick={() => void resolve(item)}>Fiz</button>
            <button type="button" className="btn secondary" disabled={busy === item.profileId + item.texto} onClick={() => void resolve(item)}>Descartar</button>
          </span>
        </div>
      ))}
    </div>
  );
}
