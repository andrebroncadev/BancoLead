"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createLead } from "@/app/actions";
import { BudgetInput, PeoplePicker } from "@/components/people-budget-inputs";

export function LeadForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [adultos, setAdultos] = useState(2);
  const [criancas, setCriancas] = useState(0);
  const [orcamento, setOrcamento] = useState("");
  const closeTimerRef = useRef<number | undefined>(undefined);
  const closeForm = () => {
    if (!open || closing) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setOpen(false); return; }
    setClosing(true);
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => { setOpen(false); setClosing(false); }, 185);
  };
  const toggleForm = () => {
    if (open) { closeForm(); return; }
    window.clearTimeout(closeTimerRef.current); setClosing(false); setOpen(true);
  };

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return; // trava duplo clique
    if (!navigator.onLine) { setMessage("Cadastro de lead novo precisa de internet. Sem conexão, nada foi salvo."); return; }
    const form = event.currentTarget;
    setBusy(true);
    setMessage("");
    let result: Awaited<ReturnType<typeof createLead>>;
    try { result = await createLead(new FormData(form)); }
    catch { setBusy(false); setMessage("Cadastro de lead novo precisa de internet. Sem conexão com o servidor, nada foi salvo."); return; }
    setBusy(false);
    if (result.success) {
      form.reset();
      setMessage("Lead cadastrado.");
      closeForm();
      router.refresh();
    } else {
      setMessage(result.error || "Não foi possível cadastrar.");
    }
  }

  return <section className="new-tenant-wrap">{open&&<button type="button" className={`menu-scrim fab-scrim${closing?" closing":""}`} aria-label="Fechar cadastro manual" onClick={closeForm}/>}<button className={`fab-new${open?" open":""}`} type="button" aria-label={open?"Fechar cadastro manual":"Cadastro manual"} title="Cadastro manual" onClick={toggleForm}><span className="fab-ico" aria-hidden="true">+</span></button>{open&&<form className={`tenant-form lead-fab-form${closing?" closing":""}`} onSubmit={submit}><div className="swipe-dismiss-handle" aria-hidden="true"/>
    <div className="tenant-form-section">
      <div className="form-section-title"><span>01</span><div><strong>Dados do locatário</strong><small>Quem está procurando o imóvel?</small></div></div>
      <label className="field"><span>Nome completo *</span><input name="name" autoComplete="name" required placeholder="Nome do cliente"/></label>
      <div className="field-grid">
        <label className="field"><span>Telefone</span><input name="phone" type="tel" autoComplete="tel" inputMode="tel" placeholder="(12) 99999-9999"/></label>
        <label className="field"><span>E-mail</span><input name="email" type="email" autoComplete="email" inputMode="email" placeholder="cliente@email.com"/></label>
      </div>
      <label className="field"><span>Profissão / perfil</span><input name="title" placeholder="Empresário, executivo, família…"/></label>
    </div>

    <div className="tenant-form-section">
      <div className="form-section-title"><span>02</span><div><strong>O que procura?</strong><small>Critérios para cruzar com os imóveis do BancoImob</small></div></div>
      <label className="field"><span>Praias / bairros de interesse</span><input name="localizacoes" placeholder="Juquehy, Barra do Sahy, Camburi"/></label>
      <div className="field-grid">
        <label className="field"><span>Orçamento máximo</span><BudgetInput value={orcamento} onChange={setOrcamento}/><input type="hidden" name="orcamento_max" value={orcamento}/></label>
        <div className="field"><span>Quantidade de pessoas</span>
          <PeoplePicker adultos={adultos} criancas={criancas} onChange={(a,c)=>{setAdultos(a);setCriancas(c);}}/>
          <input type="hidden" name="hospedes" value={adultos+criancas}/>
          <input type="hidden" name="adultos" value={adultos}/><input type="hidden" name="criancas" value={criancas}/>
        </div>
        <label className="field"><span>Dormitórios mínimos</span><input name="dormitorios_min" type="number" inputMode="numeric" min="0" placeholder="Qualquer"/></label>
        <label className="field"><span>Suítes mínimas</span><input name="suites_min" type="number" inputMode="numeric" min="0" placeholder="Qualquer"/></label>
        <label className="field"><span>Check-in</span><input name="data_checkin" type="date"/></label>
        <label className="field"><span>Check-out</span><input name="data_checkout" type="date"/></label>
        <label className="field"><span>Distância máxima da praia (m)</span><input name="distancia_praia_max_m" type="number" inputMode="numeric" min="0" placeholder="0 = pé na areia"/></label>
      </div>
      <div className="amenities-field"><span>Preferências importantes</span><div className="amenities-grid">
        <label><input type="checkbox" name="piscina"/> Piscina</label>
        <label><input type="checkbox" name="churrasqueira"/> Churrasqueira</label>
        <label><input type="checkbox" name="area_gourmet"/> Área gourmet</label>
        <label><input type="checkbox" name="servico_praia"/> Serviço de praia</label>
      </div></div>
      <label className="field"><span>Observações / detalhes da conversa</span><textarea name="preferencias" rows={3} placeholder="Flexibilidade de datas, crianças, pets, preferência por pé na areia, contexto do cliente…"/></label>
    </div>
    <div className="tenant-form-footer"><p role="status" key={message} className={message?"form-message":""}>{message}</p><button className="primary-button" disabled={busy} aria-busy={busy||undefined}>{busy ? <><span className="btn-spinner" aria-hidden="true"/>Salvando…</> : <>Cadastrar locatário <span>＋</span></>}</button></div>
  </form>}</section>;
}
