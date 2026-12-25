import type { Metadata } from "next";
import localFont from "next/font/local";
import { cookies } from "next/headers";
import { COOKIE_TEMA, lerTema } from "@/lib/tema";
import "./globals.css";

const openSans = localFont({
  src: "../assets/fonts/open-sans.woff2",
  variable: "--font-open-sans",
  weight: "300 800",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Pilar",
  description: "Gerenciador multicanal para vendedores de peça única",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const tema = lerTema((await cookies()).get(COOKIE_TEMA)?.value);

  return (
    <html lang="pt-BR" data-tema={tema} className={openSans.variable}>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
