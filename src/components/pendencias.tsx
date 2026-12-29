"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  addPendencia,
  addPromise,
  markPromiseDone,
  scanPromises,
  setPendenciaStatus,
  setPromiseDone,
  setQualifyDismissed,
} from "@/app/actions";

type Item = { leadId: string; leadName: string; profileId: string; texto: string; em: string | null };
type Qualify = { leadId: string; leadName: string; profileId: string; missing: string[] };
type Manual = { id: string; texto: string; leadId: string | null; leadName: string | null; em: string };
type LeadOption = { leadId: string; leadName: string; profileId: string };
type Toast = { id: number; message: string; undo: () => Promise<void> };

const rowStyle = {
  display: "flex", gap: 12, alignItems: "center",
  justifyContent: "space-between", flexWrap: "wrap",
} as const;
const when = (em: string | null) => em
  ? new Date(em).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
  : "";

export function Pendencias({
  items = [], phones = [], qualify = [], manuais = [], leads = [], section = "tudo",
}: {
  items?: Item[]; phones?: string[]; qualify?: Qualify[]; manuais?: Manual[]; leads?: LeadOption[];
  /* dashboard = promessas/manuais (Fiz/Descartar); revisao = só a
   * qualificação rápida, ferramenta de ADM (Andre 28/12/2026). */
  section?: "tudo" | "dashboard" | "revisao";
}) {
  const [list, setList] = useState(items);
  const [qualifyList, setQualifyList] = useState(qualify);
  const [manualList, setManualList] = useState(manuais);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<number | null>(null);

  /* Aviso com Desfazer: dispensou sem querer, revoga na hora. */
  function showToast(message: string, undo: () => Promise<void>) {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    const id = Date.now();
    setToast({ id, message, undo });
    toastTimer.current = window.setTimeout(() => {
      setToast((cur) => (cur && cur.id === id ? null : cur));
    }, 10000);
  }
  useEffect(() => () => { if (toastTimer.current) window.clearTimeout(toastTimer.current); }, []);

  async function runUndo() {
    if (!toast) return;
    const current = toast;
    setToast(null);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    await current.undo();
  }

  /* --- Promessas (bot + manuais) --- */
  async function resolvePromise(item: Item, verb: "Fiz" | "Descartar") {
    const key = item.profileId + item.texto;
    if (busy) return;
    setBusy(key); setError("");
    const r = await markPromiseDone(item.profileId, item.texto);
    setBusy("");
    if (r.error) { setError(r.error); return; }
    setList((cur) => cur.filter((x) => !(x.profileId === item.profileId && x.texto === item.texto)));
    showToast(
      verb === "Fiz" ? `Promessa de ${item.leadName} marcada como feita.` : `Promessa de ${item.leadName} descartada.`,
      async () => {
        const back = await setPromiseDone(item.profileId, item.texto, false);
        if (back.error) { setError(back.error); return; }
        setList((cur) => [item, ...cur]);
      },
    );
  }

  const [promiseLead, setPromiseLead] = useState("");
  const [promiseText, setPromiseText] = useState("");
  const [addingPromise, setAddingPromise] = useState(false);
  async function submitPromise(e: React.FormEvent) {
    e.preventDefault();
    const lead = leads.find((l) => l.profileId === promiseLead);
    const texto = promiseText.trim();
    if (!lead || !texto || addingPromise) return;
    setAddingPromise(true); setError("");
    const r = await addPromise(lead.profileId, texto);
    setAddingPromise(false);
    if (r.error) { setError(r.error); return; }
    setList((cur) => [{ leadId: lead.leadId, leadName: lead.leadName, profileId: lead.profileId, texto, em: r.em || new Date().toISOString() }, ...cur]);
    setPromiseText("");
  }

  /* --- Pendências manuais --- */
  const [manualLead, setManualLead] = useState("");
  const [manualText, setManualText] = useState("");
  const [addingManual, setAddingManual] = useState(false);
  async function submitManual(e: React.FormEvent) {
    e.preventDefault();
    const texto = manualText.trim();
    if (!texto || addingManual) return;
    setAddingManual(true); setError("");
    const r = await addPendencia(texto, manualLead || undefined);
    setAddingManual(false);
    if (r.error || !r.pendencia) { setError(r.error || "Não consegui adicionar a pendência."); return; }
    const leadName = leads.find((l) => l.leadId === r.pendencia!.leadId)?.leadName || null;
    setManualList((cur) => [{ id: r.pendencia!.id, texto: r.pendencia!.texto, leadId: r.pendencia!.leadId, leadName, em: r.pendencia!.em }, ...cur]);
    setManualText("");
  }

  async function resolveManual(item: Manual, status: "feita" | "dispensada") {
    if (busy) return;
    setBusy(item.id); setError("");
    const r = await setPendenciaStatus(item.id, status);
    setBusy("");
    if (r.error) { setError(r.error); return; }
    setManualList((cur) => cur.filter((x) => x.id !== item.id));
    showToast(
      status === "feita" ? "Pendência marcada como feita." : "Pendência dispensada.",
      async () => {
        const back = await setPendenciaStatus(item.id, "aberta");
        if (back.error) { setError(back.error); return; }
        setManualList((cur) => [item, ...cur]);
      },
    );
  }

  /* --- A qualificar (automático, dispensável) --- */
  async function dismissQualify(item: Qualify) {
    if (busy || !item.profileId) return;
    setBusy(item.leadId); setError("");
    const r = await setQualifyDismissed(item.profileId, item.missing, true);
    setBusy("");
    if (r.error) { setError(r.error); return; }
    setQualifyList((cur) => cur.filter((x) => x.leadId !== item.leadId));
    showToast(
      `Pendência de qualificação de ${item.leadName} dispensada.`,
      async () => {
        const back = await setQualifyDismissed(item.profileId, item.missing, false);
        if (back.error) { setError(back.error); return; }
        setQualifyList((cur) => [item, ...cur]);
      },
    );
  }

  const [scanning, setScanning] = useState(false);
  const scanButton = (
    <button type="button" className="btn secondary" disabled={scanning} onClick={() => { setScanning(true); void scanPromises(phones).then(() => window.location.reload()); }}>
      {scanning ? "Varrendo WhatsApp…" : "Buscar promessas no WhatsApp (7 dias)"}
    </button>
  );

  return (
    <div>
      {error && <div className="notice error" role="alert">{error}</div>}

      {section !== "revisao" && <>
      <h2 className="pendencias-title">Minhas pendências ({manualList.length})</h2>
      <form className="pendencia-add" onSubmit={submitManual}>
        <input type="text" value={manualText} maxLength={500}
          placeholder="Nova pendência… ex.: mandar vídeo da casa pro grupo"
          aria-label="Texto da nova pendência"
          onChange={(e) => setManualText(e.target.value)} />
        <select value={manualLead} aria-label="Lead da pendência (opcional)" onChange={(e) => setManualLead(e.target.value)}>
          <option value="">Sem lead</option>
          {leads.map((l) => <option key={l.leadId} value={l.leadId}>{l.leadName}</option>)}
        </select>
        <button type="submit" className="btn primary" disabled={addingManual || !manualText.trim()}>
          {addingManual ? "Adicionando…" : "＋ Adicionar pendência"}
        </button>
      </form>
      {manualList.length ? manualList.map((item) => (
        <div key={item.id} className="notice" role="status" style={rowStyle}>
          <span>📌 {item.leadName ? <><strong>{item.leadName}:</strong> </> : null}{item.texto}
            <small> · {when(item.em)}</small>
          </span>
          <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {item.leadId && <Link className="btn secondary" href={"/?lead=" + encodeURIComponent(item.leadId) + "&card=1"}>Ver cartão</Link>}
            <button type="button" className="btn primary" disabled={busy === item.id} onClick={() => void resolveManual(item, "feita")}>Fiz</button>
            <button type="button" className="btn secondary" disabled={busy === item.id} onClick={() => void resolveManual(item, "dispensada")}>Dispensar</button>
          </span>
        </div>
      )) : <div className="notice notice-ok" role="status">Nenhuma pendência sua aberta. Adicione acima o que não pode esquecer.</div>}

      </>}
      {section !== "dashboard" && <>
      <h2 className="pendencias-title">A qualificar ({qualifyList.length})</h2>
      {qualifyList.length ? qualifyList.map((q) => (
        <div key={q.leadId} className="notice" role="status" style={rowStyle}>
          <span>❓ <strong>{q.leadName}</strong> — falta perguntar: {q.missing.join(", ")}.</span>
          <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Link className="btn secondary" href={"/?lead=" + encodeURIComponent(q.leadId) + "&card=1"}>Ver cartão</Link>
            <button type="button" className="btn secondary" disabled={busy === q.leadId || !q.profileId}
              onClick={() => void dismissQualify(q)}>Dispensar</button>
          </span>
        </div>
      )) : <div className="notice notice-ok" role="status">Todo mundo qualificado: período, pessoas e orçamento em dia.</div>}

      </>}
      {section !== "revisao" && <>
      <h2 className="pendencias-title">Promessas ({list.length})</h2>
      <form className="pendencia-add" onSubmit={submitPromise}>
        <select value={promiseLead} aria-label="Lead da promessa" required onChange={(e) => setPromiseLead(e.target.value)}>
          <option value="">Escolha o lead…</option>
          {leads.filter((l) => l.profileId).map((l) => <option key={l.leadId} value={l.profileId}>{l.leadName}</option>)}
        </select>
        <input type="text" value={promiseText} maxLength={500}
          placeholder="O que foi prometido… ex.: enviar vídeo da casa hoje"
          aria-label="Texto da nova promessa"
          onChange={(e) => setPromiseText(e.target.value)} />
        <button type="submit" className="btn primary" disabled={addingPromise || !promiseLead || !promiseText.trim()}>
          {addingPromise ? "Adicionando…" : "＋ Adicionar promessa"}
        </button>
      </form>
      <div style={{ marginBottom: 12 }}>{scanButton}</div>
      {list.length ? list.map((item) => (
        <div key={item.profileId + item.texto} className="notice aviso-qualificado" role="status" style={rowStyle}>
          <span>📌 <strong>{item.leadName}:</strong> {item.texto}
            {item.em ? <small> · {when(item.em)}</small> : null}
          </span>
          <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <Link className="btn secondary" href={"/?lead=" + encodeURIComponent(item.leadId) + "&card=1"}>Ver cartão</Link>
            <button type="button" className="btn primary" disabled={busy === item.profileId + item.texto} onClick={() => void resolvePromise(item, "Fiz")}>Fiz</button>
            <button type="button" className="btn secondary" disabled={busy === item.profileId + item.texto} onClick={() => void resolvePromise(item, "Descartar")}>Descartar</button>
          </span>
        </div>
      )) : <div className="notice notice-ok" role="status">Nenhuma promessa pendente. Quando o bot prometer algo a um lead, aparece aqui — ou adicione na mão acima.</div>}

      </>}
      {toast && (
        <div className="undo-toast" role="status" aria-live="polite">
          <span>{toast.message}</span>
          <button type="button" onClick={() => void runUndo()}>Desfazer</button>
        </div>
      )}
    </div>
  );
}
