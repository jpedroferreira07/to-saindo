import type { Metadata, Viewport } from "next";
import { Doto, Sora } from "next/font/google";
import "./globals.css";
import { SITE } from "@/lib/site";
import { SCRIPT_TEMA_INICIAL } from "@/lib/tema-script";

// Doto: letreiro de LED (marca e trajeto). Sora: títulos, textos e botões.
const doto = Doto({ subsets: ["latin", "latin-ext"], weight: "900", variable: "--fonte-led", display: "swap" });
const sora = Sora({ subsets: ["latin", "latin-ext"], weight: ["400", "600", "800"], variable: "--fonte-texto", display: "swap" });

const TITULO = "Tô saindo: o que está acontecendo no estado do Rio agora, no mapa e no feed";
const DESCRICAO =
  "Mapa colaborativo do estado do Rio de Janeiro (capital, Baixada, Niterói, interior e litoral): trânsito, chuva, tiroteio, assalto, árvore caída, luz queimada e mais, com rota de A até B e reportes conferidos por um agente de IA. Toda ocorrência vem com fonte, horário e confiança.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: TITULO,
  description: DESCRICAO,
  applicationName: "Tô saindo",
  manifest: "/manifest.webmanifest",
  openGraph: {
    title: "Tô saindo: o que está acontecendo no estado do Rio agora",
    description: DESCRICAO,
    locale: "pt_BR",
    type: "website",
    siteName: "Tô saindo",
  },
  twitter: { card: "summary_large_image", title: "Tô saindo: o que está acontecendo no estado do Rio agora", description: DESCRICAO },
  robots: { index: true, follow: true },
};

/**
 * Fundo da página antes de o CSS chegar. Sem isto o navegador pinta a tela de BRANCO até baixar o stylesheet
 * (o piscar que aparecia ao abrir o link no celular). Cores iguais às de tokens.css; constante do código, nunca entrada de usuário.
 */
const ESTILO_INICIAL =
  "html{background:#0e1116;color-scheme:dark light}" +
  "@media (prefers-color-scheme:light){html{background:#f6f5f2}}" +
  "html[data-tema=escuro]{background:#0e1116}html[data-tema=claro]{background:#f6f5f2}";

export const viewport: Viewport = {
  // Com o aparelho no escuro, a tela em branco antes do primeiro desenho já nasce escura.
  colorScheme: "dark light",
  // Barra do navegador na cor de fundo de cada tema (tokens.css).
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0e1116" },
    { media: "(prefers-color-scheme: light)", color: "#f6f5f2" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // suppressHydrationWarning: o script abaixo escolhe o tema (data-tema) antes de o React assumir a página.
    <html lang="pt-BR" className={`${doto.variable} ${sora.variable}`} suppressHydrationWarning>
      <head>
        <style dangerouslySetInnerHTML={{ __html: ESTILO_INICIAL }} />
        <script dangerouslySetInnerHTML={{ __html: SCRIPT_TEMA_INICIAL }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
