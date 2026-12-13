import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BancoLead | Leads de temporada",
  description: "Leads qualificados pelo robô no WhatsApp e imóveis recomendados do BancoImob.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
