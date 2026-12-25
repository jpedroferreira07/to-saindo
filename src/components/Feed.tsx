"use client";

import { useState } from "react";
import type { OrigemDosDados } from "@/lib/api";
import type { Evento } from "@/lib/eventos";
import { bairroDoFiltro, cidadeDoFiltro, filtrarEventos, maisNovosPrimeiro, type Filtros } from "@/lib/filtros";
import { avisoSemServidor } from "@/lib/ultima-lista";
import { COR_CATEGORIA_CSS, LISTA_TIPOS, TIPOS, type EventoTipo } from "@/lib/tipos";
import { CartaoOcorrencia } from "./CartaoOcorrencia";
import { Icone } from "./icones";
import { SeletorCidade } from "./SeletorCidade";

interface Props {
  eventos: readonly Evento[];
  agora: Date | null;
  filtros: Pick<Filtros, "cidade" | "bairro" | "tipos">;
  onFiltros: (f: Partial<Pick<Filtros, "cidade" | "bairro" | "tipos">>) => void;
  origem: OrigemDosDados | null;
  recebidaEm: Date | null;
  carregando: boolean;
  tempoReal: boolean;
  onTentarDeNovo: () => void;
  onVerNoMapa: (e: Evento) => void;
}

/** Feed de alertas em texto: o mais novo primeiro. É também a alternativa acessível ao mapa. */
export function Feed({ eventos, agora, filtros, onFiltros, origem, recebidaEm, carregando, tempoReal, onTentarDeNovo, onVerNoMapa }: Props) {
  const filtrados = maisNovosPrimeiro(filtrarEventos(eventos, filtros));

  // "N novos alertas": a lista que a pessoa está lendo não pula quando chegam itens; ela decide quando atualizar.
  const chave = `${filtros.cidade ?? ""}|${filtros.bairro ?? ""}|${filtros.tipos.join(",")}`;
  const [lida, setLida] = useState<{ chave: string; ids: Set<string> } | null>(null);
  let base = lida;
  // Com a lista vazia não há leitura para proteger: o que chegar (por exemplo, na volta da conexão) aparece direto.
  if ((!base || base.chave !== chave || (base.ids.size === 0 && filtrados.length > 0)) && !carregando) {
    base = { chave, ids: new Set(filtrados.map((e) => e.id)) };
    setLida(base);
  }
  const ids = base?.ids ?? new Set<string>();
  const novos = filtrados.filter((e) => !ids.has(e.id));
  const visiveis = filtrados.filter((e) => ids.has(e.id));
  const cidade = cidadeDoFiltro(filtros.cidade);
  const bairro = bairroDoFiltro(filtros.cidade, filtros.bairro, eventos);
  const onde = bairro && bairro.nome !== cidade.nome ? `${bairro.nome}, ${cidade.nome}` : cidade.nome;
  const semServidor = origem === "sem-servidor";
  const temExemplo = visiveis.some((e) => e.exemplo);

  function alternarTipo(tipo: EventoTipo) {
    const tem = filtros.tipos.includes(tipo);
    onFiltros({ tipos: tem ? filtros.tipos.filter((t) => t !== tipo) : [...filtros.tipos, tipo] });
  }

  return (
    <div className="feed">
      <div className="feed__filtros">
        <SeletorCidade cidade={filtros.cidade} bairro={filtros.bairro} eventos={eventos} onMudar={(c, b) => onFiltros({ cidade: c, bairro: b })} />
        <fieldset className="chips-tipo">
          <legend>Tipo de ocorrência</legend>
          <div className="chips-tipo__lista">
            {LISTA_TIPOS.map((t) => (
              <button
                key={t}
                type="button"
                className="filtro"
                aria-pressed={filtros.tipos.includes(t)}
                style={{ ["--cor" as string]: COR_CATEGORIA_CSS[TIPOS[t].categoria] }}
                onClick={() => alternarTipo(t)}
              >
                <Icone id={t} />
                {TIPOS[t].rotulo}
              </button>
            ))}
            {filtros.tipos.length > 0 && (
              <button type="button" className="filtro filtro--limpar" onClick={() => onFiltros({ tipos: [] })}>
                Limpar tipos
              </button>
            )}
          </div>
        </fieldset>
      </div>

      <p className="feed__estado" role="status">
        {semServidor && !carregando && (
          <span>
            {avisoSemServidor(recebidaEm, agora)}{" "}
            <button type="button" className="link-botao" onClick={onTentarDeNovo}>
              Tentar de novo
            </button>
          </span>
        )}
        {origem === "servidor" && <span>{tempoReal ? "Atualizando em tempo real." : "Atualiza a cada 30 segundos."}</span>}
      </p>
      {temExemplo && (
        <p className="feed__estado">
          Os alertas com o selo <span className="selo-exemplo">exemplo</span> são <strong>fictícios</strong>, só para mostrar como o feed
          funciona. As notícias reais trazem o nome do veículo e o link da fonte.
        </p>
      )}

      {novos.length > 0 && (
        <button type="button" className="botao botao--led feed__novos" onClick={() => setLida({ chave, ids: new Set(filtrados.map((e) => e.id)) })}>
          {novos.length === 1 ? "1 novo alerta" : `${novos.length} novos alertas`}
        </button>
      )}

      <h2 className="so-leitor">
        {visiveis.length} {visiveis.length === 1 ? "ocorrência ativa" : "ocorrências ativas"}
        {` em ${onde}`}
      </h2>

      {carregando && eventos.length === 0 ? (
        <p className="apoio">Carregando as ocorrências…</p>
      ) : visiveis.length === 0 ? (
        <p className="apoio feed__vazio">
          {semServidor
            ? "Sem lista para mostrar aqui. Isso não quer dizer que nada esteja acontecendo."
            : `Nenhuma ocorrência ativa em ${onde} agora. Sem dados, a gente não inventa.`}
        </p>
      ) : (
        <ul className="lista-cartoes">
          {visiveis.map((e) => (
            <li key={e.id}>
              <CartaoOcorrencia
                evento={e}
                agora={agora}
                acoes={
                  <button type="button" className="botao botao--contorno botao--pequeno" onClick={() => onVerNoMapa(e)}>
                    <Icone id="mapa" />
                    Ver no mapa
                  </button>
                }
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
