import { Suspense } from "react";
import { App } from "@/components/App";
import { Logotipo } from "@/components/celular/Logotipo";

/**
 * Renderizada no servidor a cada visita: os filtros e a aba vêm da URL (useSearchParams). Como página estática o HTML saía só com o
 * esqueleto "Carregando o app…" e o título da abertura (o LCP) só aparecia depois de todo o JavaScript, o que no celular custava ~3 s.
 */
export const dynamic = "force-dynamic";

/** Esqueleto mínimo enquanto o navegador lê a URL (filtros e aba ficam nela). */
function Esqueleto() {
  return (
    <div className="app">
      <header className="cab">
        <Logotipo className="marca-logo" />
      </header>
      <p className="apoio" style={{ padding: 16 }} role="status">
        Carregando o app…
      </p>
    </div>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<Esqueleto />}>
      <App />
    </Suspense>
  );
}
