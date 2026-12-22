import type { Metadata } from "next";
import "./globals.css";
import "./workspace.css";
import "./appearance.css";
import { AppearanceSync } from "@/components/appearance-sync";
import { DateModal, FocalModalGuard } from "@/components/date-modal";
import { ServiceWorkerRegister } from "@/components/sw-register";

export const metadata: Metadata = {
  title: "BancoLead | Leads de temporada",
  description: "Leads qualificados pelo robô no WhatsApp e imóveis recomendados do BancoImob.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "/apple-touch-icon.png",
  },
};

// Tema compartilhado com o BancoImob (mesma chave no navegador): aplica
// antes da primeira pintura para não piscar claro/escuro ao trocar de app.
const themeScript = `(function(){var t='system',n='auto';try{t=localStorage.getItem('bancolead-theme')||localStorage.getItem('bronca-unified-theme')||'system';n=localStorage.getItem('bancolead-nav-position')||'auto'}catch(e){}if(!['system','light','dark','navy'].includes(t))t='system';if(!['auto','bottom','left','right'].includes(n))n='auto';var d=t==='dark'||t==='navy'||(t==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;r.dataset.theme=d?'dark':'light';r.dataset.palette=t==='navy'?'navy':'default';r.dataset.navPosition=n;})();`

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <AppearanceSync />
        {children}
        <ServiceWorkerRegister />
        <DateModal />
        <FocalModalGuard />
      </body>
    </html>
  );
}
