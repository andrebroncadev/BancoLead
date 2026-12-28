"use client";

import { useMemo, useRef, useState } from "react";
import { reassignLeadOwner } from "@/app/actions";
import { haptic } from "@/components/elastic";
import { budgetLabel, formatPeriodBR } from "@/lib/consulta";

type Lead = {
  id: string; name: string; source: string | null; createdAt: string | null;
  ownerLabel?: string | null; atribuido?: boolean;
  guests: number | null; people?: { adultos: number; criancas: number };
  checkin: string | null; checkout: string | null; budget: number | null;
};
type Owner = "andre" | "erica";
type Override = { ownerLabel: string; atribuido: boolean };

const ownerOf = (lead: Lead, override?: Override): Owner =>
  (override?.ownerLabel || lead.ownerLabel || "").includes("Érica") ? "erica" : "andre";
const labelOf = (owner: Owner) => owner === "erica" ? "da Érica" : "do André";

/* Aba exclusiva de atribuição (ADM): o lead do e-mail nasce "Olá Erica"
 * porque a conta do TemporadaLivre é dela; aqui o Andre desliza para a
 * esquerda (fica com ele) ou para a direita (vai para a Érica). A aba
 * Leads e o deslize dela não mudam. */
export function Atribuicao({ leads }: { leads: Lead[] }) {
  const [mode, setMode] = useState<"esperando" | "todos" | "atribuidos">("esperando");
  const [overrides, setOverrides] = useState<Record<string, Override>>({});
  const [exiting, setExiting] = useState<string | null>(null);
  const [dxState, setDxState] = useState<{ id: string; dx: number } | null>(null);
  const [open, setOpen] = useState<{ id: string; dir: 1 | -1 } | null>(null);
  const [notice, setNotice] = useState<{ text: string; undo?: () => void } | null>(null);
  const [error, setError] = useState("");
  const dragRef = useRef<{ id: string; pointerId: number; sx: number; sy: number; dx: number; active: boolean; decided: boolean } | null>(null);
  const noticeTimer = useRef<number | undefined>(undefined);

  const visible = useMemo(() => {
    const sorted = [...leads].sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
    const atribuidoDe = (l: Lead) => overrides[l.id] ? overrides[l.id].atribuido : !!l.atribuido;
    if (mode === "todos") return sorted;
    if (mode === "atribuidos") return sorted.filter(atribuidoDe);
    return sorted.filter(l => exiting === l.id
      || (l.source === "temporadalivre_email" && !atribuidoDe(l)));
  }, [leads, mode, overrides, exiting]);

  const showNotice = (text: string, undo?: () => void) => {
    window.clearTimeout(noticeTimer.current);
    setNotice({ text, undo });
    noticeTimer.current = window.setTimeout(() => setNotice(null), 10000);
  };

  async function assign(lead: Lead, owner: Owner, opts?: { undoOf?: { prevOwner: Owner; prevAtribuido: boolean } }) {
    const override = overrides[lead.id];
    const prevOwner = opts?.undoOf?.prevOwner ?? ownerOf(lead, override);
    const prevAtribuido = opts?.undoOf?.prevAtribuido ?? (override ? override.atribuido : !!lead.atribuido);
    const targetAtribuido = opts?.undoOf ? prevAtribuido : true;
    setOpen(null); setError(""); haptic(10);
    setOverrides(prev => ({ ...prev, [lead.id]: { ownerLabel: labelOf(owner), atribuido: targetAtribuido } }));
    if (mode === "esperando" && targetAtribuido) {
      setExiting(lead.id);
      window.setTimeout(() => {
        setExiting(cur => cur === lead.id ? null : cur);
      }, 280);
    }
    try {
      const r = await reassignLeadOwner(lead.id, owner, targetAtribuido, !opts?.undoOf);
      if (r.error) throw new Error(r.error);
    } catch (e) {
      setOverrides(prev => {
        const next = { ...prev };
        if (override) next[lead.id] = override; else delete next[lead.id];
        return next;
      });
      setExiting(cur => cur === lead.id ? null : cur);
      setError(e instanceof Error ? e.message : "Não foi possível atribuir o lead. Tente de novo.");
      return;
    }
    if (opts?.undoOf) { showNotice(`Atribuição de ${lead.name} desfeita.`); return; }
    showNotice(
      owner === "erica" ? `${lead.name} foi para a Érica.` : `${lead.name} foi para você.`,
      () => { void assign(lead, prevOwner, { undoOf: { prevOwner, prevAtribuido } }); },
    );
  }

  const rubber = (dx: number) => { const lim = 120; return Math.abs(dx) <= lim ? dx : Math.sign(dx) * (lim + (Math.abs(dx) - lim) * 0.32); };
  function handlers(lead: Lead) {
    const endDrag = (execute: boolean) => {
      const d = dragRef.current; dragRef.current = null; setDxState(null);
      if (!execute || !d || !d.decided) return;
      const w = window.innerWidth || 360;
      if (Math.abs(d.dx) > w * 0.42) { void assign(lead, d.dx > 0 ? "erica" : "andre"); return; }
      if (d.dx > 64) setOpen({ id: lead.id, dir: 1 });
      else if (d.dx < -64) setOpen({ id: lead.id, dir: -1 });
      else setOpen(null);
    };
    return {
      onPointerDown: (e: React.PointerEvent) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        if (dragRef.current) return;
        dragRef.current = { id: lead.id, pointerId: e.pointerId, sx: e.clientX, sy: e.clientY, dx: 0, active: true, decided: false };
      },
      onPointerMove: (e: React.PointerEvent) => {
        const d = dragRef.current;
        if (!d || !d.active || d.id !== lead.id || d.pointerId !== e.pointerId) return;
        const mx = e.clientX - d.sx, my = e.clientY - d.sy;
        if (!d.decided) {
          if (Math.abs(my) >= 10 && Math.abs(my) >= Math.abs(mx)) { d.active = false; setDxState(null); return; }
          if (Math.abs(mx) < 14 || Math.abs(mx) <= Math.abs(my) * 1.6) return;
          d.decided = true;
          try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ok */ }
        }
        d.dx = mx; setDxState({ id: lead.id, dx: rubber(mx) });
      },
      onPointerUp: (e: React.PointerEvent) => { if (dragRef.current?.pointerId === e.pointerId) endDrag(true); },
      onPointerCancel: (e: React.PointerEvent) => { if (dragRef.current?.pointerId === e.pointerId) endDrag(false); },
    };
  }

  return (
    <div className="atribuicao">
      <div className="atribuicao-dirs" aria-hidden="true"><span>← André</span><span>Érica →</span></div>
      <div className="atribuicao-toggle" role="group" aria-label="Fila de atribuição">
        <button type="button" className={`sort-chip${mode === "esperando" ? " active" : ""}`} aria-pressed={mode === "esperando"} onClick={() => setMode("esperando")}>Esperando</button>
        <button type="button" className={`sort-chip${mode === "todos" ? " active" : ""}`} aria-pressed={mode === "todos"} onClick={() => setMode("todos")}>Todos os ativos</button>
        <button type="button" className={`sort-chip${mode === "atribuidos" ? " active" : ""}`} aria-pressed={mode === "atribuidos"} onClick={() => setMode("atribuidos")}>Já atribuídos</button>
      </div>
      {error && <div className="notice error" role="alert">{error}</div>}
      {notice && (
        <div className="notice atribuicao-notice" role="status">
          <span>{notice.text}</span>
          {notice.undo && <button type="button" className="atribuicao-undo" onClick={() => { const u = notice.undo; setNotice(null); u?.(); }}>Desfazer</button>}
        </div>
      )}
      {visible.length === 0 ? (
        <div className="empty compact"><strong>{mode === "esperando" ? "Nenhum lead esperando atribuição." : mode === "atribuidos" ? "Nenhum lead já atribuído." : "Nenhum lead ativo."}</strong></div>
      ) : (
        <div className="atribuicao-list">
          {visible.map(lead => {
            const override = overrides[lead.id];
            const dxNow = dxState?.id === lead.id ? dxState.dx : (open?.id === lead.id ? open.dir * 92 : 0);
            const isOpen = open?.id === lead.id;
            const period = formatPeriodBR(lead.checkin, lead.checkout);
            const people = lead.people ? lead.people.adultos + lead.people.criancas : lead.guests;
            const budget = budgetLabel(lead.budget, null);
            const meta = [period, people ? `${people} pessoas` : null, budget].filter(Boolean).join(" · ");
            return (
              <div key={lead.id} className={`swipe-wrap atribuicao-wrap${dxNow > 10 ? " show-erica" : ""}${dxNow < -10 ? " show-andre" : ""}${isOpen ? " is-open" : ""}${exiting === lead.id ? " is-exiting" : ""}`}>
                <button type="button" className="swipe-bg atribuicao-bg-erica" tabIndex={isOpen && open.dir === 1 ? 0 : -1}
                  aria-hidden={!(isOpen && open.dir === 1)} aria-label={`Atribuir ${lead.name} à Érica`}
                  onClick={() => void assign(lead, "erica")}>Da Érica</button>
                <button type="button" className="swipe-bg atribuicao-bg-andre" tabIndex={isOpen && open.dir === -1 ? 0 : -1}
                  aria-hidden={!(isOpen && open.dir === -1)} aria-label={`Atribuir ${lead.name} ao André`}
                  onClick={() => void assign(lead, "andre")}>Do André</button>
                <article className="tenant-item atribuicao-card"
                  style={{ transform: dxNow ? `translateX(${dxNow}px)` : "none", transition: dxState?.id === lead.id ? "none" : "transform .3s cubic-bezier(.22,1.18,.36,1)" }}
                  {...handlers(lead)}>
                  <span className="tenant-avatar" aria-hidden="true">{(lead.name || "?").trim().slice(0, 1).toUpperCase()}</span>
                  <span className="tenant-summary">
                    <strong>{lead.name}</strong>
                    {meta && <small>{meta}</small>}
                    <span className="tenant-badges"><span className="owner-badge">Cliente {override?.ownerLabel || lead.ownerLabel || "sem dono"}</span></span>
                  </span>
                </article>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
