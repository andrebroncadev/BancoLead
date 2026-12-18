"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { ElasticRoot } from "@/components/elastic";

// ─── FLIP DO LOGIN SOCIAL ─────────────────────────────────────────────
// Google: fluxo PKCE pronto (callback em /auth/callback). Para ligar,
// depois de confirmar o provider Google ativo no Supabase
// (Authentication > Providers) e as Redirect URLs com
// https://bancolead-bronca.vercel.app/auth/callback, troque só isto:
const GOOGLE_ATIVO = false;
// Apple segue só visual com aviso honesto (exigiria conta paga).
const APPLE_ATIVO = false;
// ──────────────────────────────────────────────────────────────────────

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [legal, setLegal] = useState<"privacidade" | "termos" | null>(null);
  const [notice, setNotice] = useState("");
  const [legalClosing, setLegalClosing] = useState(false);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  const closeLegal = () => {
    if (!legal || legalClosing) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setLegal(null); return; }
    setLegalClosing(true);
    window.setTimeout(() => { setLegal(null); setLegalClosing(false); }, 185);
  };

  // Trava pós-login social: 3 e-mails da equipe (lib/equipe.ts) +
  // corretor criado pelo admin (membership) — conta de fora é barrada
  // no callback e de novo na página inicial.
  async function handleOAuth(provider: "google" | "apple") {
    if (loading) return; // trava duplo clique
    if (!navigator.onLine) { setNotice("Login novo precisa de internet. Conecte-se e tente de novo."); return; }
    const nome = provider === "google" ? "Google" : "Apple";
    const ativo = provider === "google" ? GOOGLE_ATIVO : APPLE_ATIVO;
    if (!ativo) { setNotice(`Login com ${nome} ainda não ativado — usa e-mail por enquanto.`); return; }
    const { error: oauthError } = await createSupabaseBrowserClient().auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: window.location.origin + "/auth/callback",
        // Aparelho compartilhado da equipe: sempre deixar escolher a conta.
        ...(provider === "google" ? { queryParams: { prompt: "select_account" } } : {}),
      },
    });
    if (oauthError) setNotice(`Não foi possível entrar com ${nome}. Usa e-mail por enquanto.`);
  }

  // Passe de uso único vindo do BancoImob (mesmo login): ?sso=<token_hash>
  useEffect(() => {
    const erroOAuth = new URLSearchParams(window.location.search).get("erro");
    if (erroOAuth === "sem-acesso") {
      setError("Essa conta não está liberada no BancoLead. Entra com o e-mail da equipe ou pede liberação ao admin.");
    } else if (erroOAuth === "cancelado") {
      setError("Login social cancelado. Tenta de novo ou usa e-mail e senha.");
    } else if (erroOAuth) {
      setError("Não foi possível concluir o login social. Usa e-mail por enquanto.");
    }
    const tokenHash = new URLSearchParams(window.location.search).get("sso");
    if (!tokenHash) return;
    if (!navigator.onLine) { setError("Entrar pelo BancoImob precisa de internet. Conecte-se e tente de novo."); return; }
    setLoading(true);
    setNotice("Entrando pelo BancoImob…");
    createSupabaseBrowserClient().auth.verifyOtp({ token_hash: tokenHash, type: "magiclink" })
      .then(({ error: otpError }) => {
        if (otpError) { setError("Esse passe de entrada expirou. Entre com e-mail e senha."); setLoading(false); return; }
        router.replace("/"); router.refresh();
      })
      .catch(() => { setError("Esse passe de entrada expirou. Entre com e-mail e senha."); setLoading(false); });
  }, [router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return; // trava duplo clique
    if (!navigator.onLine) { setError("Login novo precisa de internet. Conecte-se e tente de novo."); return; }
    setLoading(true);
    setError("");
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
      if (authError) throw authError;
      router.replace("/");
      router.refresh();
    } catch {
      setError("Não foi possível entrar. Confira e-mail e senha e tente de novo.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="bronca-login">
      <div className="bronca-card" data-elastic-content>
        <div className="bronca-brand"><span className="mark" aria-hidden="true">≈</span><span><b>BancoLead</b><small>LOCAÇÃO DE TEMPORADA</small></span></div>
        <p className="bronca-sub">Área da equipe. Entre para cuidar dos clientes e atendimentos.</p>
        {!online && <p className="bronca-feedback error" role="status">Você está offline. Login novo precisa de internet — quem já estava logado neste aparelho continua vendo os dados salvos.</p>}
        <button type="button" className="soc-btn soc-apple" disabled={loading} onClick={() => handleOAuth("apple")}><svg viewBox="0 0 384 512" aria-hidden="true"><path fill="currentColor" d="M318.7 268.7c-.2-36.7 16.4-64.4 50-84.8-18.8-26.9-47.2-41.7-84.7-44.6-35.5-2.8-74.3 20.7-88.5 20.7-15 0-49.4-19.7-76.4-19.7C63.3 141.2 4 184.8 4 273.5q0 39.3 14.4 81.2c12.8 36.7 59 126.7 107.2 125.2 25.2-.6 43-17.9 75.8-17.9 31.8 0 48.3 17.9 76.4 17.9 48.6-.7 90.4-82.5 102.6-119.3-65.2-30.7-61.7-90-61.7-91.9zm-56.6-164.2c27.3-32.4 24.8-61.9 24-72.5-24.1 1.4-52 16.4-67.9 34.9-17.5 19.8-27.8 44.3-25.6 71.9 26.1 2 49.9-11.4 69.5-34.3z"/></svg>Continuar com Apple</button>
        <button type="button" className="soc-btn soc-google" disabled={loading} onClick={() => handleOAuth("google")}><svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg>Continuar com Google</button>
        <button type="button" className="bronca-email-toggle" aria-expanded={emailOpen} disabled={loading} onClick={() => setEmailOpen(!emailOpen)}>Continuar com e-mail</button>
        <div className={"bronca-form-wrap" + (emailOpen ? " open" : "")}>
          <form onSubmit={handleSubmit}>
            <label className="login-label">E-mail</label>
            <input className="login-input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            <label className="login-label">Senha</label>
            <input className="login-input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            <button disabled={loading} aria-busy={loading || undefined} className="btn primary login-btn">{loading ? <><span className="btn-spinner" aria-hidden="true" />Entrando…</> : "Entrar"}</button>
          </form>
        </div>
        {(error || notice) && <p className={"bronca-feedback" + (error ? " error" : "")} aria-live="polite" key={error || notice}>{loading && notice && !error ? <><span className="btn-spinner" aria-hidden="true" />{notice}</> : (error || notice)}</p>}
        <div className="bronca-legal">
          <button type="button" onClick={() => setLegal("privacidade")}>Política de privacidade</button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => setLegal("termos")}>Termos de uso</button>
        </div>
      </div>
      {legal && (
        <div className={`bronca-legal-modal${legalClosing ? " closing" : ""}`} role="dialog" aria-modal="true" onClick={closeLegal}>
          <div className={`bronca-legal-panel${legalClosing ? " closing" : ""}`} onClick={(e) => e.stopPropagation()}>
            {legal === "privacidade" ? <><h2>Política de privacidade</h2><p>O BancoLead é um sistema interno de trabalho do corretor André Bronca, usado só pela equipe autorizada. Esta página explica, de forma simples, como os dados são tratados, seguindo a LGPD.</p>
<h3>Quais dados ficam aqui</h3><p>Dados de clientes interessados em locação (nome, telefone, e-mail, datas, nº de pessoas e orçamento declarados), histórico de atendimento no WhatsApp e o treino de atendimento de cada corretor da equipe.</p>
<h3>Para que servem</h3><p>Só para o trabalho de corretagem e locação por temporada: atender clientes e proprietários, organizar imóveis, datas, valores e contratos. Nada é vendido nem usado para publicidade de terceiros.</p>
<h3>Com quem são compartilhados</h3><p>Com os serviços que fazem o sistema funcionar: Supabase (banco de dados e login), Vercel (hospedagem) e, quando a equipe usa, WhatsApp e Clicksign para atendimento e assinatura. Cada um trata os dados só para prestar o serviço.</p>
<h3>Segurança e acesso</h3><p>O acesso é restrito à equipe, com login individual. Quem não é da equipe não entra nem vê dados de clientes.</p>
<h3>Seus direitos</h3><p>Você pode pedir para ver, corrigir ou apagar seus dados falando direto com o André pelo WhatsApp ou e-mail que você já usa para falar com ele. O pedido é atendido no prazo da LGPD.</p>
<p>Última atualização: 18/12/2026.</p></> : <><h2>Termos de uso</h2><p>O BancoLead é uma ferramenta interna de trabalho do corretor André Bronca. Ao entrar, você concorda com o seguinte:</p>
<h3>Uso só da equipe</h3><p>O acesso é pessoal e só para quem foi autorizado. Não compartilhe seu login nem os dados que você vê aqui.</p>
<h3>Dados de clientes e proprietários</h3><p>Use as informações só para o atendimento e a locação. Não copie, divulgue ou use para outro fim.</p>
<h3>Valores e disponibilidade</h3><p>Preços e datas exibidos são referência de trabalho e podem mudar. Reserva só vale depois de confirmada pelo corretor com o proprietário e, quando for o caso, com contrato assinado.</p>
<h3>Bot no WhatsApp e responsabilidade</h3><p>Quando você ativa o bot num lead, ele responde em seu nome. Você responde pelo que aprova e pelo que envia: valores, datas e confirmações para o cliente.</p>
<h3>Registro e desativação</h3><p>O sistema registra a atividade das contas para segurança. Conta usada fora das regras, ou de quem sair da equipe, pode ser desativada.</p>
<h3>Disponibilidade do sistema</h3><p>O sistema pode ficar fora do ar para manutenção ou por falha dos serviços de hospedagem, sem aviso prévio. Sem internet, você vê os dados salvos no aparelho e as alterações ficam na fila até a conexão voltar.</p>
<p>Última atualização: 18/12/2026.</p></>}
            <button type="button" className="bronca-legal-close" onClick={closeLegal}>Fechar</button>
          </div>
        </div>
      )}
      <ElasticRoot />
    </main>
  );
}
