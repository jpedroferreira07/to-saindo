"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { calcularRota, type Rota } from "./api";
import type { Evento } from "./eventos";
import type { LatLng } from "./geo";
import { progressoNaRota, RAIO_NA_ROTA_M, trechoDaRota } from "./guia";

/** Quanto tempo (ms) a pessoa precisa seguir fora da rota antes de pedirmos outra, e o intervalo entre tentativas. */
const ESPERA_DESVIO_MS = 8_000;

export interface RotaAoVivo {
  /** A rota que falta, da posição da pessoa até o destino. Null quando não há como recortar (sem posição ou fora da rota). */
  trecho: LatLng[] | null;
  /** Há posição e ela está além de `RAIO_NA_ROTA_M` da rota. */
  foraDaRota: boolean;
}

/**
 * Acompanha a pessoa pela rota: devolve o trecho que falta, que encolhe a cada posição nova.
 * Lembra o segmento em que ela estava para nunca voltar atrás nem saltar para um trecho adiante que passa perto.
 */
export function useTrechoDaRota(caminho: readonly LatLng[] | null, posicao: LatLng | null): RotaAoVivo {
  const [guardado, setGuardado] = useState<{ caminho: readonly LatLng[] | null; indice: number }>({ caminho, indice: 0 });
  const base = guardado.caminho === caminho ? guardado.indice : 0;
  const progresso = useMemo(() => (caminho && posicao ? progressoNaRota(caminho, posicao, base) : null), [caminho, posicao, base]);
  const dentro = progresso !== null && progresso.distanciaM <= RAIO_NA_ROTA_M;

  // Guardar o avanço durante a renderização (e não num efeito) evita um desenho com o trecho velho.
  if (dentro && (guardado.caminho !== caminho || guardado.indice !== progresso.indice)) setGuardado({ caminho, indice: progresso.indice });

  const trecho = useMemo(() => (dentro && caminho && progresso ? trechoDaRota(caminho, progresso) : null), [dentro, caminho, progresso]);
  return { trecho, foraDaRota: progresso !== null && !dentro };
}

/**
 * Com `ativo` (guia ligado) e a pessoa fora da rota há mais de `ESPERA_DESVIO_MS`, pede outra rota da posição atual
 * até o mesmo destino, no mesmo meio de transporte. Falhou ou veio só a linha reta: mantém a rota e tenta de novo no próximo intervalo.
 */
export function useRecalcularAoSair(
  ativo: boolean,
  foraDaRota: boolean,
  rota: Rota | null,
  posicao: LatLng | null,
  eventos: readonly Evento[],
  aoRecalcular: (nova: Rota) => void,
): void {
  const ultimo = useRef({ rota, posicao, eventos, aoRecalcular });
  useEffect(() => {
    ultimo.current = { rota, posicao, eventos, aoRecalcular };
  });

  useEffect(() => {
    if (!ativo || !foraDaRota) return;
    let vivo = true;
    let calculando = false;
    const tentar = async () => {
      const { rota: atual, posicao: aqui, eventos: ocorrencias, aoRecalcular: aplicar } = ultimo.current;
      if (calculando || !atual || !aqui) return;
      calculando = true;
      try {
        const destino = atual.caminho[atual.caminho.length - 1];
        const nova = await calcularRota(aqui, destino, ocorrencias, new Date(), atual.modo);
        if (vivo && !nova.dados.aproximada) aplicar(nova.dados);
      } finally {
        calculando = false;
      }
    };
    const intervalo = window.setInterval(() => void tentar(), ESPERA_DESVIO_MS);
    return () => {
      vivo = false;
      window.clearInterval(intervalo);
    };
  }, [ativo, foraDaRota]);
}
