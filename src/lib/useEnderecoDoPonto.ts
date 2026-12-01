"use client";

import { useEffect, useState } from "react";
import { enderecoDoPonto, type EnderecoDoPonto } from "./api";
import type { LatLng } from "./geo";

const ESPERA_MS = 500;
const MAX_CACHE = 50;
const cache = new Map<string, EnderecoDoPonto | null>();

const chaveDe = (p: LatLng) => `${p[0].toFixed(5)}|${p[1].toFixed(5)}`;

export interface EstadoEndereco {
  /** Rua e bairro do ponto atual; `null` quando não achou (ou fora do estado); `undefined` enquanto busca. */
  endereco: EnderecoDoPonto | null | undefined;
  carregando: boolean;
}

/** Texto de "onde está o ponto": rua e bairro quando achou; senão explica o que houve. */
export function descricaoDoLocal({ endereco, carregando }: EstadoEndereco, fora = false): string {
  if (fora) return "Fora do estado do Rio de Janeiro";
  if (carregando) return "Procurando a rua…";
  return [endereco?.rua, endereco?.bairro].filter(Boolean).join(", ") || "Rua não encontrada: o ponto vale como está";
}

/**
 * Resolve a rua do ponto. Espera o ponto parar por 500 ms (o alfinete anda no mapa) e ignora respostas atrasadas.
 * Só devolve o endereço do ponto atual: nunca o de um ponto anterior.
 */
export function useEnderecoDoPonto(ponto: LatLng | null): EstadoEndereco {
  const [resolvido, setResolvido] = useState<{ chave: string; dados: EnderecoDoPonto | null } | null>(null);
  const lat = ponto?.[0];
  const lng = ponto?.[1];
  const chave = lat === undefined || lng === undefined ? null : chaveDe([lat, lng]);

  useEffect(() => {
    if (chave === null || lat === undefined || lng === undefined || cache.has(chave)) return;
    let vivo = true;
    const espera = window.setTimeout(async () => {
      const dados = await enderecoDoPonto(lat, lng);
      if (!vivo) return;
      // Falha de rede também vira null: o app segue sem a rua e a pessoa ainda pode enviar.
      if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value as string);
      cache.set(chave, dados);
      setResolvido({ chave, dados });
    }, ESPERA_MS);
    return () => {
      vivo = false;
      window.clearTimeout(espera);
    };
  }, [chave, lat, lng]);

  if (chave === null) return { endereco: null, carregando: false };
  if (cache.has(chave)) return { endereco: cache.get(chave) ?? null, carregando: false };
  if (resolvido?.chave === chave) return { endereco: resolvido.dados, carregando: false };
  return { endereco: undefined, carregando: true };
}
