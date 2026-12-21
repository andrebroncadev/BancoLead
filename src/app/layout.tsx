import type { Metadata } from "next";
import "./globals.css";
import "./workspace.css";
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
const themeScript = `(function(){try{var t=localStorage.getItem('bronca-unified-theme');if(t!=='dark'&&t!=='light')t='light';document.documentElement.dataset.theme=t;var m=document.querySelector('meta[name="theme-color"]');if(!m){m=document.createElement('meta');m.name='theme-color';document.head.appendChild(m)}m.content=t==='dark'?'#222326':'#f7f5ef'}catch(e){document.documentElement.dataset.theme='light'}})();`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {children}
        <ServiceWorkerRegister />
        <DateModal />
        <FocalModalGuard />
      </body>
    </html>
  );
}
