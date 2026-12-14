import type { Metadata } from "next";
import "./globals.css";
import { GlobalContextMenu } from "@/components/global-context-menu";

export const metadata: Metadata = {
  title: "BancoLead | Leads de temporada",
  description: "Leads qualificados pelo robô no WhatsApp e imóveis recomendados do BancoImob.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body><GlobalContextMenu />{children}</body>
    </html>
  );
}
