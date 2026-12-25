"use client";

import { useRef, useState } from "react";
import { calcularRota, type Lugar, type Rota } from "@/lib/api";
import type { Evento } from "@/lib/eventos";
import { horaDoRio } from "@/lib/eventos";
import type { LatLng } from "@/lib/geo";
import type { ModoRota } from "@/lib/roteamento";
import { Icone } from "../icones";
import { Busca } from "./Busca";
import { IconeDoTipo, Selo } from "./Cartao";

interface Props {
  /** Sem servidor: de quando é a lista usada no trajeto. Sem isto, "nada no caminho" pareceria informação de agora. */
  avisoSemServidor: string | null;
  eventos: readonly Evento[];
  rota: Rota | null;
  onRota: (r: Rota | null) => void;
  pegarLocalizacao: () => Promise<LatLng | null>;
  onAbrir: (e: Evento) => void;
  onFechar: () => void;
  /** Começa o guia ao vivo: o mapa segue a pessoa pela rota. */
  onIniciar: () => void;
}

const MEIOS: ReadonlyArray<{ id: ModoRota; rotulo: string }> = [
  { id: "carro", rotulo: "Carro" },
  { id: "moto", rotulo: "Moto" },
  { id: "bike", rotulo: "Bike" },
  { id: "a_pe", rotulo: "A pé" },
];
const POR_EXTENSO: Record<ModoRota, string> = { carro: "De carro", moto: "De moto", bike: "De bike", a_pe: "A pé" };

interface Ponto {
  nome: string;
  p: LatLng;
}

function duracao(s: number): string {
  const min = Math.max(1, Math.round(s / 60));
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")}`;
}

/** Como chegar: origem, destino e meio; rota pelas ruas no mapa, tempo sem trânsito e as ocorrências a até ~500 m do caminho. */
export function ComoChegar({ avisoSemServidor, eventos, rota, onRota, pegarLocalizacao, onAbrir, onFechar, onIniciar }: Props) {
  const [origem, setOrigem] = useState<Ponto | null>(null);
  const [destino, setDestino] = useState<Ponto | null>(null);
  const [modo, setModo] = useState<ModoRota>("carro");
  const [calculando, setCalculando] = useState(false);
  const [erro, setErro] = useState("");
  // Troca a chave dos campos para eles mostrarem o texto novo depois de inverter origem e destino.
  const [versao, setVersao] = useState(0);
  // Com a rota pronta a folha recolhe para um resumo e o mapa fica livre para mostrar o trajeto.
  const [recolhida, setRecolhida] = useState(false);
  const pedido = useRef(0);

  async function tracar(o: Ponto | null, d: Ponto | null, m: ModoRota) {
    if (!o || !d) return;
    if (Math.abs(o.p[0] - d.p[0]) < 1e-5 && Math.abs(o.p[1] - d.p[1]) < 1e-5) {
      setErro("Origem e destino são o mesmo lugar.");
      onRota(null);
      return;
    }
    const seq = ++pedido.current;
    setCalculando(true);
    setErro("");
    const r = await calcularRota(o.p, d.p, eventos, new Date(), m);
    if (seq !== pedido.current) return; // chegou uma resposta mais nova
    setCalculando(false);
    if (r.dados.aproximada) {
      // Nunca desenhamos linha reta: ela atravessa prédios, morros e a baía.
      onRota(null);
      setErro("O serviço de rotas não respondeu. Confira a internet e tente de novo.");
      return;
    }
    onRota(r.dados);
    setRecolhida(true);
  }

  function escolherOrigem(l: Lugar) {
    const o = { nome: l.nome, p: [l.lat, l.lng] as const };
    setOrigem(o);
    void tracar(o, destino, modo);
  }
  function escolherDestino(l: Lugar) {
    const d = { nome: l.nome, p: [l.lat, l.lng] as const };
    setDestino(d);
    void tracar(origem, d, modo);
  }
  async function minhaLocalizacao() {
    const p = await pegarLocalizacao();
    if (p) {
      const o = { nome: "Minha localização", p };
      setOrigem(o);
      void tracar(o, destino, modo);
    }
  }
  function inverter() {
    setOrigem(destino);
    setDestino(origem);
    setVersao((v) => v + 1);
    void tracar(destino, origem, modo);
  }
  function escolherModo(m: ModoRota) {
    setModo(m);
    void tracar(origem, destino, m);
  }

  function fechar() {
    pedido.current++;
    onRota(null);
    onFechar();
  }

  const n = rota?.ocorrencias.length ?? 0;

  if (rota && recolhida && !calculando) {
    return (
      <div className="cel-folha cel-folha--rota cel-folha--recolhida" role="dialog" aria-modal="false" aria-labelledby="rota-titulo">
        <button type="button" className="cel-folha__alca cel-folha__alca--botao" aria-label="Mostrar detalhes da rota" onClick={() => setRecolhida(false)} />
        <div className="cel-folha__cabecalho">
          <div className="cel-rota-resumo">
            <h2 id="rota-titulo" className="so-leitor">
              Como chegar
            </h2>
            <p>
              <strong className="cel-numero">{duracao(rota.duracaoS)}</strong>
              <span className="cel-apoio"> · {(rota.distanciaM / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km · {POR_EXTENSO[rota.modo]}</span>
            </p>
            <p className="cel-apoio cel-rota-resumo__trajeto">
              {origem?.nome ?? "Origem"} → {destino?.nome ?? "Destino"}
            </p>
          </div>
          <button type="button" className="cel-botao-icone" aria-label="Fechar" onClick={fechar}>
            <Icone id="fechar" />
          </button>
        </div>
        <div className="cel-rota-acoes">
          <button type="button" className="cel-botao cel-botao--iniciar" onClick={onIniciar}>
            Iniciar
          </button>
          <button type="button" className="cel-pilula" onClick={() => setRecolhida(false)}>
            {n === 0 ? (avisoSemServidor ? "Sem dados do caminho" : "Nada no caminho") : `${n} ${n === 1 ? "ocorrência" : "ocorrências"} no caminho`}
          </button>
          <button type="button" className="cel-pilula" onClick={() => setRecolhida(false)}>
            Alterar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="cel-folha cel-folha--rota" role="dialog" aria-modal="false" aria-labelledby="rota-titulo">
      {rota ? (
        <button type="button" className="cel-folha__alca cel-folha__alca--botao" aria-label="Recolher e ver o mapa" onClick={() => setRecolhida(true)} />
      ) : (
        <div className="cel-folha__alca" aria-hidden="true" />
      )}
      <div className="cel-folha__cabecalho">
        <h2 id="rota-titulo" className="cel-titulo">
          Como chegar
        </h2>
        <button type="button" className="cel-botao-icone" aria-label="Fechar" onClick={fechar}>
          <Icone id="fechar" />
        </button>
      </div>
      <div className="cel-campos-rota">
        <div className="cel-campos-rota__campos">
          <Busca
            key={`o-${versao}`}
            rotulo="Origem"
            placeholder="De onde você sai?"
            valorInicial={origem?.nome ?? ""}
            onEscolher={escolherOrigem}
            atalho={{ rotulo: "Minha localização", acao: minhaLocalizacao }}
          />
          <Busca key={`d-${versao}`} rotulo="Destino" placeholder="Para onde você vai?" valorInicial={destino?.nome ?? ""} onEscolher={escolherDestino} />
        </div>
        <button type="button" className="cel-botao-icone cel-inverter" onClick={inverter} disabled={!origem && !destino} aria-label="Inverter origem e destino">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M7 4v16M3 8l4-4 4 4M17 20V4M21 16l-4 4-4-4" />
          </svg>
        </button>
      </div>
      <div className="cel-meios" role="radiogroup" aria-label="Meio de transporte">
        {MEIOS.map((m) => (
          <button key={m.id} type="button" role="radio" aria-checked={modo === m.id} className="cel-meio" onClick={() => escolherModo(m.id)}>
            {m.rotulo}
          </button>
        ))}
      </div>
      {calculando && (
        <p className="cel-apoio" role="status">
          Traçando a rota pelas ruas…
        </p>
      )}
      {erro && !calculando && (
        <p className="cel-aviso" role="alert">
          {erro}
        </p>
      )}
      {!rota && !calculando && !erro && <p className="cel-apoio">Escolha a origem e o destino na lista de sugestões.</p>}
      {rota && !calculando && (
        <>
          <div className="cel-resumo-rota" role="status">
            <p>
              <strong className="cel-numero">{duracao(rota.duracaoS)}</strong>
              <span className="cel-apoio"> · {(rota.distanciaM / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km</span>
            </p>
            <p className="cel-apoio">
              {POR_EXTENSO[rota.modo]} · {rota.modo === "carro" || rota.modo === "moto" ? "tempo sem contar o trânsito agora" : "tempo estimado"}
            </p>
          </div>
          <button type="button" className="cel-botao cel-botao--largo" onClick={onIniciar}>
            Iniciar guia
          </button>
          <h3 className="cel-subtitulo">
            No caminho: {n} {n === 1 ? "ocorrência" : "ocorrências"}
          </h3>
          <button type="button" className="cel-link cel-ver-mapa" onClick={() => setRecolhida(true)}>
            Ver o trajeto no mapa
          </button>
          {avisoSemServidor && <p className="cel-apoio">{avisoSemServidor}</p>}
          {n === 0 ? (
            <p className="cel-apoio">{avisoSemServidor ? "Isso não quer dizer que o caminho esteja livre." : "Nada registrado a até 500 m do caminho agora."}</p>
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
