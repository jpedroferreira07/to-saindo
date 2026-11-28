"use client";

import { useCallback, useSyncExternalStore } from "react";
import { CHAVE_TEMA } from "./tema-script";

/** Tema do app. Segue o sistema até a pessoa escolher; a escolha fica guardada e vale em todas as telas (inclusive o celular da landing). */
export type Tema = "escuro" | "claro";

const EVENTO_TEMA = "tosaindo-tema-mudou";

function ehTema(v: unknown): v is Tema {
  return v === "claro" || v === "escuro";
}

function guardado(): Tema | null {
  try {
    const v = window.localStorage.getItem(CHAVE_TEMA);
    return ehTema(v) ? v : null;
  } catch {
    return null; // armazenamento bloqueado: segue o sistema
  }
}

function doSistema(): Tema {
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "claro" : "escuro";
}

function aplicar(tema: Tema) {
  document.documentElement.dataset.tema = tema;
  window.dispatchEvent(new Event(EVENTO_TEMA));
}

function assinar(avisar: () => void): () => void {
  const sistema = window.matchMedia("(prefers-color-scheme: light)");
  const aoMudarSistema = () => {
    // Só acompanha o sistema enquanto a pessoa não escolheu.
    if (!guardado()) aplicar(doSistema());
  };
  // Outra janela do mesmo site (o app dentro do celular da landing) mudou o tema.
  const aoMudarArmazenamento = (e: StorageEvent) => {
    if (e.key === CHAVE_TEMA) aplicar(ehTema(e.newValue) ? e.newValue : doSistema());
  };
  window.addEventListener(EVENTO_TEMA, avisar);
  window.addEventListener("storage", aoMudarArmazenamento);
  sistema.addEventListener("change", aoMudarSistema);
  return () => {
    window.removeEventListener(EVENTO_TEMA, avisar);
    window.removeEventListener("storage", aoMudarArmazenamento);
    sistema.removeEventListener("change", aoMudarSistema);
  };
}

function lerAplicado(): Tema {
  const v = document.documentElement.dataset.tema;
  return ehTema(v) ? v : "escuro";
}

/** Tema atual e a função que troca entre claro e escuro (e guarda a escolha). */
export function useTema(): readonly [Tema, () => void] {
  const tema = useSyncExternalStore(assinar, lerAplicado, () => "escuro" as Tema);
  const alternar = useCallback(() => {
    const novo: Tema = lerAplicado() === "claro" ? "escuro" : "claro";
    try {
      window.localStorage.setItem(CHAVE_TEMA, novo);
    } catch {
      // sem armazenamento: o tema vale só nesta visita
    }
    aplicar(novo);
  }, []);
  return [tema, alternar] as const;
}
