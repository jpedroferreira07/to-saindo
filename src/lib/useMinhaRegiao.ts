"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LatLng } from "./geo";
import { mudouDeLugar, regiaoDoPonto, type Regiao } from "./regiao";

const CHAVE = "to-saindo:perto-de-mim";

export type EstadoLocalizacao = "desligado" | "procurando" | "ativo" | "negado" | "indisponivel";

export interface MinhaRegiao {
  estado: EstadoLocalizacao;
  posicao: LatLng | null;
  regiao: Regiao | null;
  /** Liga o acompanhamento. Pede a permissão do navegador (só por ação da pessoa). */
  ligar: () => void;
  desligar: () => void;
}

function guardar(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Acompanha a posição da pessoa em tempo real para filtrar as ocorrências por região.
 * Privacidade: a posição fica só neste aparelho. Nada é enviado ao servidor.
 * A permissão só é pedida quando a pessoa liga o recurso; nas próximas visitas ele religa sozinho
 * apenas se o navegador já tiver a permissão guardada (sem perguntar de novo).
 */
export function useMinhaRegiao(): MinhaRegiao {
  const [estado, setEstado] = useState<EstadoLocalizacao>("desligado");
  const [posicao, setPosicao] = useState<LatLng | null>(null);
  const [regiao, setRegiao] = useState<Regiao | null>(null);
  const observador = useRef<number | null>(null);
  const ultima = useRef<LatLng | null>(null);

  const parar = useCallback(() => {
    if (observador.current !== null && "geolocation" in navigator) navigator.geolocation.clearWatch(observador.current);
    observador.current = null;
    ultima.current = null;
  }, []);

  const ligar = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setEstado("indisponivel");
      return;
    }
    parar();
    setEstado("procurando");
    try {
      guardar()?.setItem(CHAVE, "1");
    } catch {
      // sem armazenamento: vale só nesta visita
    }
    observador.current = navigator.geolocation.watchPosition(
      (p) => {
        const ponto: LatLng = [p.coords.latitude, p.coords.longitude];
        setEstado("ativo");
        if (!mudouDeLugar(ultima.current, ponto)) return;
        ultima.current = ponto;
        setPosicao(ponto);
        // Se a pessoa andou de novo antes da resposta, vale só a leitura mais nova.
        void regiaoDoPonto(ponto[0], ponto[1]).then((r) => {
          if (ultima.current === ponto) setRegiao(r);
        });
      },
      (erro) => {
        // 1 = permissão negada; 2 e 3 = sem sinal ou demorou: tenta de novo sozinho pelo próprio watch.
        if (erro.code === erro.PERMISSION_DENIED) {
          parar();
          setEstado("negado");
          try {
            guardar()?.removeItem(CHAVE);
          } catch {
            // ignora
          }
        } else {
          setEstado((e) => (e === "ativo" ? e : "procurando"));
        }
      },
      { enableHighAccuracy: false, maximumAge: 30_000, timeout: 20_000 },
    );
  }, [parar]);

  const desligar = useCallback(() => {
    parar();
    setEstado("desligado");
    setPosicao(null);
    setRegiao(null);
    try {
      guardar()?.removeItem(CHAVE);
    } catch {
      // ignora
    }
  }, [parar]);

  // Religa sozinho só se a pessoa já ligou antes E o navegador já tem a permissão (nunca abre o pedido por conta própria).
  useEffect(() => {
    let cancelado = false;
    if (guardar()?.getItem(CHAVE) !== "1" || !("permissions" in navigator)) return;
    navigator.permissions
      .query({ name: "geolocation" })
      .then((r) => {
        if (!cancelado && r.state === "granted") ligar();
      })
      .catch(() => undefined);
    return () => {
      cancelado = true;
    };
  }, [ligar]);

  useEffect(() => parar, [parar]);

  return { estado, posicao, regiao, ligar, desligar };
}
