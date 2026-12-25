"use client";

import { useEffect, useState } from "react";
import { lerSituacao, situacaoRelevante, type SituacaoDaCidade } from "./cidade";
import { quandoOcioso } from "./ocioso";

const RECARGA_MS = 5 * 60_000;
/** Sem resposta há mais que isto, o aviso sai da tela: nível velho é pior que nenhum. */
const VALIDADE_MS = 30 * 60_000;

/** Estágio e calor da capital que valem um aviso, ou null. Só consulta enquanto `ativo` (a pessoa está vendo a capital). */
export function useCidade(ativo: boolean): SituacaoDaCidade | null {
  const [situacao, setSituacao] = useState<SituacaoDaCidade | null>(null);

  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    let lidaEm = 0;
    const carregar = async () => {
      if (document.hidden) return;
      try {
        const r = await fetch("/api/cidade", { signal: AbortSignal.timeout(12_000) });
        const nova = r.ok ? lerSituacao(await r.json()) : null;
        if (!nova || (!nova.estagio && !nova.calor)) throw new Error("sem leitura");
        lidaEm = Date.now();
        if (vivo) setSituacao(nova);
      } catch {
        // É um complemento: falhou, fica a última leitura até vencer. A lista de ocorrências já avisa quando falta conexão.
        if (vivo && Date.now() - lidaEm > VALIDADE_MS) setSituacao(null);
      }
    };
    const cancelarEspera = quandoOcioso(() => void carregar());
    const t = window.setInterval(() => void carregar(), RECARGA_MS);
    // A aba em segundo plano não consulta; ao voltar, atualiza na hora.
    const aoVoltar = () => void carregar();
    document.addEventListener("visibilitychange", aoVoltar);
    return () => {
      vivo = false;
      cancelarEspera();
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", aoVoltar);
    };
  }, [ativo]);

  return ativo ? situacaoRelevante(situacao) : null;
}
