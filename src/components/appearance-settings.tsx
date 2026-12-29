"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BancoImobSsoLink } from "@/components/bottom-nav";
import { PushToggle } from "@/components/push-toggle";
import { ProfilePhotoEditor } from "@/components/profile-avatar";
import { APPEARANCE_EVENT, navChoices, readAppearance, setAppearance, themeChoices, type NavPosition, type ThemeChoice } from "@/lib/appearance";

export function AppearanceSettings({ email, photo, fallbackPhoto, accountId, isAdmin }: { email: string; photo: string | null; fallbackPhoto: string | null; accountId: string; isAdmin: boolean }) {
  const [scale, setScale] = useState("1");
  const [appearance, setLocal] = useState<{ theme: ThemeChoice; nav: NavPosition }>({ theme: "system", nav: "auto" });
  useEffect(() => {
    const sync = () => {
      setLocal(readAppearance());
      try { setScale(localStorage.getItem("bronca-ui-scale-v2") || "1"); } catch { /* padrão */ }
    };
    sync();
    window.addEventListener(APPEARANCE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => { window.removeEventListener(APPEARANCE_EVENT, sync); window.removeEventListener("storage", sync); };
  }, []);
  const choose = (choice: { theme?: ThemeChoice; nav?: NavPosition }) => {
    setLocal(old => ({ ...old, ...choice }));
    setAppearance(choice);
  };
  const changeScale = (value: string) => {
    if (!["0.9","0.95","1","1.05","1.1"].includes(value)) return;
    setScale(value);
    document.body.style.zoom = value === "1" ? "" : value;
    try { localStorage.setItem("bronca-ui-scale-v2", value); } catch { /* segue neste dispositivo */ }
  };
  /* Perfil igual ao BI: grupos Eu / Tela / Ajudas e permissões / ADM
   * em dobra, ações grandes na zona do polegar (Andre 28/12/2026). */
  return <div className="appearance-settings">
    <details className="settings-group" open>
      <summary>Eu</summary>
      <section className="settings-section settings-profile">
        <div><h2>Sua conta</h2><p>{email}</p></div>
        <ProfilePhotoEditor photo={photo} fallbackPhoto={fallbackPhoto} accountId={accountId} email={email} />
      </section>
      <section className="settings-section">
        <button type="button" className="settings-action" onClick={() => window.dispatchEvent(new Event("bancolead:account-info"))}>Informações da conta e saída <span aria-hidden="true">›</span></button>
        <BancoImobSsoLink className="settings-action">Abrir BancoImob <span aria-hidden="true">↗</span></BancoImobSsoLink>
      </section>
    </details>
    <details className="settings-group">
      <summary>Tela</summary>
      <section className="settings-section">
        <fieldset className="settings-themes"><legend className="sr-only">Tema da interface</legend>
          {themeChoices.map(item => <label key={item.id} className={appearance.theme === item.id ? "selected" : ""}>
            <input type="radio" name="theme" value={item.id} checked={appearance.theme === item.id} onChange={() => choose({ theme: item.id })} />
            <span className={"theme-swatch swatch-" + item.id} aria-hidden="true"><i/><i/><i/></span>
            <span><strong>{item.label}</strong></span>
          </label>)}
        </fieldset>
        <label className="settings-scale">Tamanho da interface
          <select value={scale} onChange={event => changeScale(event.target.value)}>
            {[["0.9","90%"],["0.95","95%"],["1","100%"],["1.05","105%"],["1.1","110%"]].map(([value,label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <fieldset className="settings-nav"><legend>Posição do menu</legend>
          {navChoices.map(item => <label key={item.id} className={appearance.nav === item.id ? "selected" : ""}>
            <input type="radio" name="nav" value={item.id} checked={appearance.nav === item.id} onChange={() => choose({ nav: item.id })}/>
            <span className={"nav-preview preview-" + item.id} aria-hidden="true"><i/></span><strong>{item.label}</strong>
          </label>)}
        </fieldset>
      </section>
    </details>
    <details className="settings-group">
      <summary>Ajudas e permissões</summary>
      <section className="settings-section">
        <PushToggle />
      </section>
    </details>
    {isAdmin && <details className="settings-group">
      <summary>ADM</summary>
      <section className="settings-section">
        <Link className="settings-action" href="/?view=atribuir">Atribuição de leads <span aria-hidden="true">›</span></Link>
        <Link className="settings-action" href="/?view=revisao">Revisão rápida <span aria-hidden="true">›</span></Link>
        <Link className="settings-action" href="/?view=minha-ia">LLM <span aria-hidden="true">›</span></Link>
      </section>
    </details>}
  </div>;
}
