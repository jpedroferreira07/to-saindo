"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { assinarTempoReal, listarOcorrencias, mesclar, type OrigemDosDados } from "./api";
import { estaAtivo, type Evento } from "./eventos";
import { quandoOcioso } from "./ocioso";
import { guardarUltimaLista, lerUltimaLista, type UltimaLista } from "./ultima-lista";

const RECARGA_SEM_TEMPO_REAL_MS = 30_000;
const RECARGA_COM_TEMPO_REAL_MS = 120_000;
const RELOGIO_MS = 30_000;

export interface EstadoOcorrencias {
  /** Só as ativas (as expiradas saem sozinhas a cada 30 s). */
  eventos: Evento[];
  /** "sem-servidor": a última tentativa falhou e `eventos` é a última lista real (ou nada, se nunca houve uma). */
  origem: OrigemDosDados | null;
  /** Quando o servidor respondeu pela última vez (nesta visita ou, sem conexão, numa anterior). */
  recebidaEm: Date | null;
  carregando: boolean;
  /** O Supabase Realtime está ligado? Se não, a lista é recarregada a cada 30 s. */
  tempoReal: boolean;
  agora: Date | null;
  recarregar: () => Promise<void>;
}

type Busca = { hora: Date } & ({ origem: "servidor"; eventos: Evento[] } | { origem: "sem-servidor"; anterior: UltimaLista | null });

/** Pede a lista ao servidor e guarda uma cópia; se ele não responder, traz a última lista real guardada neste aparelho. */
async function buscar(): Promise<Busca> {
  try {
    const eventos = await listarOcorrencias();
    const hora = new Date();
    guardarUltimaLista(eventos, hora);
    return { origem: "servidor", eventos, hora };
  } catch {
    const hora = new Date();
    return { origem: "sem-servidor", anterior: lerUltimaLista(hora), hora };
  }
}

/** Ocorrências de agora: carga inicial, tempo real (Supabase) e recarga periódica como plano B. */
export function useOcorrencias(): EstadoOcorrencias {
  const [lista, setLista] = useState<Evento[]>([]);
  const [origem, setOrigem] = useState<OrigemDosDados | null>(null);
  const [recebidaEm, setRecebidaEm] = useState<Date | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [tempoReal, setTempoReal] = useState(false);
  const [agora, setAgora] = useState<Date | null>(null);
  const vivo = useRef(true);

  const aplicar = useCallback((r: Busca) => {
    if (!vivo.current) return;
    if (r.origem === "servidor") {
      setLista(r.eventos);
      setRecebidaEm(r.hora);
    } else if (r.anterior) {
      const { eventos: guardados, recebidaEm: quando } = r.anterior;
      // O que já está na tela vale mais que o guardado (o tempo real pode ter entregue algo mais novo).
      setLista((l) => l.reduce(mesclar, guardados));
      setRecebidaEm((atual) => atual ?? quando);
    }
    setOrigem(r.origem);
    setAgora(r.hora);
    setCarregando(false);
  }, []);

  // Carga silenciosa: não liga o "carregando" (usada pelos efeitos).
  const carregar = useCallback(() => buscar().then(aplicar), [aplicar]);

  const recarregar = useCallback(async () => {
    setCarregando(true);
    await carregar();
  }, [carregar]);

  useEffect(() => {
    vivo.current = true;
    void carregar();
    let cancelar: (() => void) | null = null;
    // O Realtime (e o cliente do Supabase, que pesa) só liga com o navegador sossegado; até lá a recarga periódica mantém a lista em dia.
    const cancelarEspera = quandoOcioso(() => void assinarTempoReal(
      (e) => {
        // Um aviso avulso não prova que a lista está completa: quem define a origem é a carga.
        if (vivo.current) setLista((l) => mesclar(l, e));
      },
      (s) => {
        if (vivo.current) setTempoReal(s === "ligado");
      },
    ).then((fn) => {
      if (vivo.current) cancelar = fn;
      else fn();
    }));
    return () => {
      vivo.current = false;
      cancelarEspera();
      cancelar?.();
    };
  }, [carregar]);

  useEffect(() => {
    const t = setInterval(() => void carregar(), tempoReal ? RECARGA_COM_TEMPO_REAL_MS : RECARGA_SEM_TEMPO_REAL_MS);
    return () => clearInterval(t);
  }, [tempoReal, carregar]);

  useEffect(() => {
    const t = setInterval(() => setAgora(new Date()), RELOGIO_MS);
    return () => clearInterval(t);
  }, []);

  const eventos = useMemo(() => (agora ? lista.filter((e) => estaAtivo(e, agora)) : []), [lista, agora]);

  return { eventos, origem, recebidaEm, carregando, tempoReal, agora, recarregar };
}
