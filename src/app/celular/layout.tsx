import type { Metadata, Viewport } from "next";
import "../../styles/tokens.css";
import { SCRIPT_INSTALACAO } from "@/lib/instalacao-script";
import "./celular.css";

/** App de celular (PWA): as telas do Figma, com manifesto próprio para instalar na tela de início. */
export const metadata: Metadata = {
  title: "Tô saindo",
  description: "O que está acontecendo no seu bairro e no seu caminho, com fonte, horário e confiança.",
  manifest: "/celular.webmanifest",
  appleWebApp: { capable: true, title: "Tô saindo", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0E1116" },
    { media: "(prefers-color-scheme: light)", color: "#F6F5F2" },
  ],
  colorScheme: "light dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function LayoutCelular({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT_INSTALACAO }} />
      {children}
    </>
  );
}
