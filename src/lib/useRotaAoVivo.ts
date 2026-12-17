"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { calcularRota, type Rota } from "./api";
import type { Evento } from "./eventos";
import type { LatLng } from "./geo";
import { deveRecalcular, naRota, progressoNaRota, trechoParaDesenhar, type Progresso } from "./guia";

/** Quanto tempo (ms) a pessoa precisa seguir fora da rota antes de pedirmos outra, e o intervalo entre tentativas. */
const ESPERA_DESVIO_MS = 8_000;

export interface RotaAoVivo {
  /** A rota que falta, da posição da pessoa até o destino. Null enquanto ela não esteve na rota (a linha mostra a rota inteira). */
  trecho: LatLng[] | null;
  /** Há posição e ela está além de `RAIO_NA_ROTA_M` da rota. */
  foraDaRota: boolean;
}

/**
 * Acompanha a pessoa pela rota: devolve o trecho que falta, que encolhe a cada posição nova.
 * Lembra o último ponto dela na rota para nunca voltar atrás, nem saltar para um trecho adiante que passa perto,
 * nem fazer a parte percorrida reaparecer quando o GPS oscila para fora da rota.
 */
export function useTrechoDaRota(caminho: readonly LatLng[] | null, posicao: LatLng | null): RotaAoVivo {
  // Começa sem caminho: `guardado.caminho === caminho` (com caminho) só vale depois de a pessoa ter estado nesta rota.
  const [guardado, setGuardado] = useState<{ caminho: readonly LatLng[] | null; progresso: Progresso | null }>({ caminho: null, progresso: null });
  const ultimo = guardado.caminho === caminho ? guardado.progresso : null;
  const base = ultimo?.indice ?? 0;
  const atual = useMemo(() => (caminho && posicao ? progressoNaRota(caminho, posicao, base) : null), [caminho, posicao, base]);

  // Guardar o avanço durante a renderização (e não num efeito) evita um desenho com o trecho velho. Compara por valor:
  // `atual` só muda quando muda a posição, então isto não entra em laço.
  if (naRota(atual) && (ultimo === null || ultimo.indice !== atual.indice || ultimo.ponto[0] !== atual.ponto[0] || ultimo.ponto[1] !== atual.ponto[1])) {
    setGuardado({ caminho, progresso: atual });
  }

  const trecho = useMemo(() => (caminho ? trechoParaDesenhar(caminho, atual, ultimo) : null), [caminho, atual, ultimo]);
  return { trecho, foraDaRota: atual !== null && !naRota(atual) };
}

/**
 * Com `ativo` (guia ligado) e a pessoa fora da rota há mais de `ESPERA_DESVIO_MS`, pede outra rota da posição atual
 * até o mesmo destino, no mesmo meio de transporte. Falhou ou veio só a linha reta: mantém a rota e tenta de novo no próximo intervalo.
 * Depois de um pedido, só pede outro se a pessoa tiver andado (`deveRecalcular`): parada longe da rua, não fica pedindo sem fim.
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
  // Onde estava a pessoa no último pedido. Sobrevive às idas e vindas de `foraDaRota`; zera quando o guia acaba.
  const origemDoUltimoPedido = useRef<LatLng | null>(null);

  useEffect(() => {
    if (!ativo) {
      origemDoUltimoPedido.current = null;
      return;
    }
    if (!foraDaRota) return;
    let vivo = true;
    let calculando = false;
    const tentar = async () => {
      const { rota: atual, posicao: aqui, eventos: ocorrencias, aoRecalcular: aplicar } = ultimo.current;
      if (calculando || !atual || !aqui || !deveRecalcular(aqui, origemDoUltimoPedido.current)) return;
      origemDoUltimoPedido.current = aqui;
      calculando = true;
      try {
        const destino = atual.caminho[atual.caminho.length - 1];
        const nova = await calcularRota(aqui, destino, ocorrencias, new Date(), atual.modo);
        if (nova.dados.aproximada) origemDoUltimoPedido.current = null; // serviço fora: tenta de novo no próximo intervalo
        else if (vivo) aplicar(nova.dados);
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
