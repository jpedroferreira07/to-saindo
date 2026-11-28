"use client";

import { useState } from "react";
import { calcularRota, type Lugar, type Rota } from "@/lib/api";
import type { Evento } from "@/lib/eventos";
import { horaDoRio } from "@/lib/eventos";
import type { LatLng } from "@/lib/geo";
import { Icone } from "../icones";
import { Busca } from "./Busca";
import { IconeDoTipo, Selo } from "./Cartao";

interface Props {
  eventos: readonly Evento[];
  rota: Rota | null;
  onRota: (r: Rota | null) => void;
  pegarLocalizacao: () => Promise<LatLng | null>;
  onAbrir: (e: Evento) => void;
  onFechar: () => void;
}

/** Como chegar: origem e destino, rota no mapa, tempo sem trânsito e as ocorrências a até ~500 m do caminho. */
export function ComoChegar({ eventos, rota, onRota, pegarLocalizacao, onAbrir, onFechar }: Props) {
  const [origem, setOrigem] = useState<LatLng | null>(null);
  const [destino, setDestino] = useState<LatLng | null>(null);
  const [calculando, setCalculando] = useState(false);
  const [erro, setErro] = useState("");

  async function tracar(o: LatLng | null, d: LatLng | null) {
    if (!o || !d) return;
    setCalculando(true);
    setErro("");
    try {
      const r = await calcularRota(o, d, eventos);
      onRota(r.dados);
    } catch {
      setErro("Não deu para traçar a rota agora. Tente de novo.");
    } finally {
      setCalculando(false);
    }
  }

  function escolherOrigem(l: Lugar) {
    const p: LatLng = [l.lat, l.lng];
    setOrigem(p);
    void tracar(p, destino);
  }
  function escolherDestino(l: Lugar) {
    const p: LatLng = [l.lat, l.lng];
    setDestino(p);
    void tracar(origem, p);
  }
  async function minhaLocalizacao() {
    const p = await pegarLocalizacao();
    if (p) {
      setOrigem(p);
      void tracar(p, destino);
    }
  }

  return (
    <div className="cel-folha cel-folha--rota" role="dialog" aria-modal="false" aria-labelledby="rota-titulo">
      <div className="cel-folha__alca" aria-hidden="true" />
      <div className="cel-folha__cabecalho">
        <h2 id="rota-titulo" className="cel-titulo">
          Como chegar
        </h2>
        <button
          type="button"
          className="cel-botao-icone"
          aria-label="Fechar"
          onClick={() => {
            onRota(null);
            onFechar();
          }}
        >
          <Icone id="fechar" />
        </button>
      </div>
      <div className="cel-campos-rota">
        <Busca rotulo="Origem" placeholder="De onde você sai?" onEscolher={escolherOrigem} atalho={{ rotulo: "Minha localização", acao: minhaLocalizacao }} />
        <Busca rotulo="Destino" placeholder="Para onde você vai?" onEscolher={escolherDestino} />
      </div>
      {calculando && (
        <p className="cel-apoio" role="status">
          Traçando a rota…
        </p>
      )}
      {erro && (
        <p className="cel-aviso" role="alert">
          {erro}
        </p>
      )}
      {rota && !calculando && (
        <>
          <div className="cel-resumo-rota" role="status">
            <p>
              <strong className="cel-numero">{Math.max(1, Math.round(rota.duracaoS / 60))} min</strong>
              <span className="cel-apoio"> · {(rota.distanciaM / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km</span>
            </p>
            <p className="cel-apoio">
              De carro · tempo sem trânsito em tempo real{rota.aproximada ? " · rota aproximada (servidor de rotas fora do ar)" : ""}
            </p>
          </div>
          <h3 className="cel-subtitulo">
            No caminho: {rota.ocorrencias.length} {rota.ocorrencias.length === 1 ? "ocorrência" : "ocorrências"}
          </h3>
          {rota.ocorrencias.length === 0 ? (
            <p className="cel-apoio">Nada registrado a até 500 m do caminho agora.</p>
          ) : (
            <ul className="cel-lista-rota">
              {rota.ocorrencias.map((e) => (
                <li key={e.id}>
                  <button type="button" className="cel-linha-ocorrencia" onClick={() => onAbrir(e)}>
                    <IconeDoTipo tipo={e.tipo} tamanho="pequeno" />
                    <span className="cel-linha-ocorrencia__texto">
                      <strong>{e.titulo}</strong>
                      <span className="cel-apoio">
                        registrado às {horaDoRio(e.inicio)} · {e.fonte}
                      </span>
                      <Selo confianca={e.confianca} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
