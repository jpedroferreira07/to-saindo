"use client";

import { useEffect, useState } from "react";
import { Logotipo } from "./Logotipo";

const CHAVE = "tosaindo:abertura-vista";

/**
 * Abertura do app (uma vez por visita): o ponto (você) aparece, o circunflexo sobe (sair) e o nome entra.
 * Só CSS e temporizadores. Quem pediu menos movimento no aparelho vê a marca parada por meio segundo.
 */
export function Abertura() {
  const [fase, setFase] = useState<"mostrando" | "saindo" | "fim">("mostrando");

  useEffect(() => {
    let jaViu = false;
    try {
      jaViu = window.sessionStorage.getItem(CHAVE) === "1";
    } catch {
      jaViu = false;
    }
    const poucoMovimento = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sair = jaViu ? 0 : poucoMovimento ? 500 : 1900;
    const t1 = window.setTimeout(() => setFase("saindo"), sair);
    const t2 = window.setTimeout(() => {
      setFase("fim");
      // Marca como vista só no fim: se a tela recarregar no meio, a abertura aparece inteira de novo.
      try {
        window.sessionStorage.setItem(CHAVE, "1");
      } catch {
        /* sem armazenamento: a abertura aparece a cada visita */
      }
    }, sair + (jaViu ? 0 : 450));
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, []);

  if (fase === "fim") return null;
  return (
    <div className={fase === "saindo" ? "cel-abertura cel-abertura--saindo" : "cel-abertura"} aria-hidden="true">
      <svg className="cel-abertura__simbolo" viewBox="8 4 48 56">
        <path className="cel-abertura__acento" d="M19 24L32 11L45 24" fill="none" stroke="var(--cor-marca)" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
        <circle className="cel-abertura__ponto" cx="32" cy="43" r="11" fill="var(--cor-marca)" />
      </svg>
      <Logotipo variante="nome" className="cel-abertura__nome" />
      <p className="cel-abertura__frase">Veja como está o caminho antes de sair.</p>
    </div>
  );
}
