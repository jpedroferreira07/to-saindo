"use client";

import { useEffect, useRef, useState } from "react";
import type { LatLng } from "./geo";
import { rumoDoMovimento, suavizarRumo } from "./guia";

export interface EstadoGuia {
  posicao: LatLng | null;
  /** Para onde o aparelho aponta, em graus (0 = norte). Null até a pessoa andar. */
  rumo: number | null;
  /** Texto pronto para a pessoa quando a localização não está disponível. */
  erro: string | null;
}

/** GPS ao vivo enquanto `ativo`: posição e rumo suavizado. Sem `ativo` não pede localização nenhuma. */
export function useGuia(ativo: boolean): EstadoGuia {
  const [estado, setEstado] = useState<EstadoGuia>({ posicao: null, rumo: null, erro: null });
  const anterior = useRef<LatLng | null>(null);
  const rumoAtual = useRef<number | null>(null);

  useEffect(() => {
    if (!ativo) return;
    if (!("geolocation" in navigator)) {
      const quadro = requestAnimationFrame(() => setEstado({ posicao: null, rumo: null, erro: "Este aparelho não informa a localização." }));
      return () => cancelAnimationFrame(quadro);
    }
    anterior.current = null;
    rumoAtual.current = null;
    const vigia = navigator.geolocation.watchPosition(
      (p) => {
        const atual: LatLng = [p.coords.latitude, p.coords.longitude];
        const novo = rumoDoMovimento({ anterior: anterior.current, atual, headingGps: p.coords.heading, velocidadeMs: p.coords.speed });
        if (novo !== null) rumoAtual.current = suavizarRumo(rumoAtual.current, novo);
        anterior.current = atual;
        setEstado({ posicao: atual, rumo: rumoAtual.current, erro: null });
      },
      (e) =>
        setEstado((antes) => ({
          ...antes,
          erro: e.code === e.PERMISSION_DENIED ? "Libere a localização nas configurações do navegador para o guia funcionar." : "Procurando o sinal de GPS…",
        })),
      { enableHighAccuracy: true, maximumAge: 2_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(vigia);
  }, [ativo]);

  return ativo ? estado : { posicao: null, rumo: null, erro: null };
}
