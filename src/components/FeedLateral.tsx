"use client";

import { useEffect, useMemo, useRef } from "react";
import { maisNovosPrimeiro } from "@/lib/filtros";
import type { Evento } from "@/lib/eventos";
import { CartaoOcorrencia } from "./CartaoOcorrencia";
import { Icone } from "./icones";

interface Props {
  eventos: readonly Evento[];
  agora: Date | null;
  selecionadoId: string | null;
  carregando: boolean;
  exemplo: boolean;
  onVerNoMapa: (evento: Evento) => void;
  onAbrirFeed: () => void;
}

/** Feed ao lado do mapa (telas largas): as mesmas ocorrências do mapa, mais novas primeiro. */
export function FeedLateral({ eventos, agora, selecionadoId, carregando, exemplo, onVerNoMapa, onAbrirFeed }: Props) {
  const lista = useMemo(() => maisNovosPrimeiro(eventos), [eventos]);
  const refs = useRef(new Map<string, HTMLLIElement>());

  // Tocar num balão do mapa leva o cartão dele para a vista, na lista ao lado.
  useEffect(() => {
    if (selecionadoId) refs.current.get(selecionadoId)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [selecionadoId]);

  return (
    <aside className="mapa-lateral" aria-label="Feed de ocorrências, ao lado do mapa">
      <div className="mapa-lateral__topo">
        <div>
          <h2 className="mapa-lateral__titulo">Feed ao vivo</h2>
          <p className="mapa-lateral__resumo" role="status">
            {carregando && lista.length === 0 ? "Carregando…" : `${lista.length} ${lista.length === 1 ? "ocorrência" : "ocorrências"}${exemplo ? " · exemplos" : ""}`}
          </p>
        </div>
        <button type="button" className="botao botao--escuro botao--pequeno" onClick={onAbrirFeed}>
          <Icone id="feed" />
          Abrir feed
        </button>
      </div>
      {lista.length === 0 && !carregando ? (
        <p className="apoio mapa-lateral__vazio">Nenhuma ocorrência ativa com os filtros de agora.</p>
      ) : (
        <ul className="mapa-lateral__lista">
          {lista.map((e) => (
            <li
              key={e.id}
              data-selecionado={e.id === selecionadoId}
              ref={(el) => {
                if (el) refs.current.set(e.id, el);
                else refs.current.delete(e.id);
              }}
            >
              <CartaoOcorrencia
                evento={e}
                agora={agora}
                compacto
                acoes={
                  <button type="button" className="botao botao--contorno botao--pequeno" onClick={() => onVerNoMapa(e)}>
                    Ver no mapa
                  </button>
                }
              />
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
