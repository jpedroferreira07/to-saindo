"use client";

import dynamic from "next/dynamic";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { Lugar, Rota } from "@/lib/api";
import { localMaisPerto } from "@/lib/api";
import { apagarDadosLocais } from "@/lib/dispositivo";
import type { Evento } from "@/lib/eventos";
import { bairroDoFiltro, cidadeDoFiltro, filtrarEventos, lerFiltros, paraQuery, slugDoBairro, type Aba, type Filtros } from "@/lib/filtros";
import { CAPITAL, type Municipio } from "@/lib/municipios";
import { dentroDoRetanguloDoEstado, type LatLng } from "@/lib/geo";
import { MODOS, modoPorId, type ModoId } from "@/lib/modos";
import { GerenteDeSom } from "@/lib/som";
import { useCidade } from "@/lib/useCidade";
import { useMinhaRegiao } from "@/lib/useMinhaRegiao";
import { useTrechoDaRota } from "@/lib/useRotaAoVivo";
import { avisoSemServidor, SEM_DADOS_DE_AGORA, seloSemServidor } from "@/lib/ultima-lista";
import { useOcorrencias } from "@/lib/useOcorrencias";
import { useTema } from "@/lib/tema";
import { BAIRROS } from "@/lib/bairros";
import { Boasvindas } from "./Boasvindas";
import { PertoDeMim } from "./PertoDeMim";
import { AvisoDaCidade } from "./AvisoDaCidade";
import { BuscaLocal } from "./BuscaLocal";
import { CartaoOcorrencia } from "./CartaoOcorrencia";
import { Assistente } from "./celular/Assistente";
import { Logotipo } from "./celular/Logotipo";
// A conversa do Assistente é a mesma do app de celular (classes .cel-*, só dentro de .cel-embutido aqui).
import "../app/celular/celular.css";
import { Cortina, type Direcao } from "./Cortina";
import { Icone } from "./icones";
import type { MapaHandle, VooPara } from "./MapaRio";
import type { LocalDoReporte } from "./Reportar";
import { SeletorCidade } from "./SeletorCidade";

// O mapa carrega depois do resto da tela: o primeiro desenho não espera o MapLibre.
const MapaRio = dynamic(() => import("./MapaRio").then((m) => m.MapaRio), {
  ssr: false,
  loading: () => <div className="mapa mapa--carregando" role="status">Carregando o mapa…</div>,
});

/** Ao escolher um local o mapa chega perto: bairro mostra as ruas, endereço mostra o quarteirão. */
const ZOOM_BAIRRO = 14;
/** Cidade do interior vista inteira; a capital é bem maior, então aproxima menos. */
const ZOOM_CIDADE = 12;
const ZOOM_CAPITAL = 10.8;
const ZOOM_ENDERECO = 16;
/** Limite de zoom ao enquadrar as ocorrências de um bairro. */
const ZOOM_ENQUADRAR = 14.6;

// Peças que só aparecem depois de uma ação (lista, rota, reporte) carregam sob demanda: a primeira tela fica mais leve.
const Feed = dynamic(() => import("./Feed").then((m) => m.Feed));
const PainelRota = dynamic(() => import("./PainelRota").then((m) => m.PainelRota));
// A conta (login, perfil e rotas) só carrega quando a pessoa abre: o Supabase Auth não pesa no primeiro desenho.
const Conta = dynamic(() => import("./Conta").then((m) => m.Conta), { ssr: false });
const FeedLateral = dynamic(() => import("./FeedLateral").then((m) => m.FeedLateral));
const Reportar = dynamic(() => import("./Reportar").then((m) => m.Reportar), { ssr: false });

/** Tempo total da cortina: bem visível, sem prender quem navega. */
const DURACAO_TRANSICAO_MS = 1800;

/** Sorteia `n` meios de transporte diferentes entre os 8. */
function sortearVeiculos(n: number): ModoId[] {
  const todos = MODOS.map((m) => m.id);
  for (let i = todos.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [todos[i], todos[j]] = [todos[j], todos[i]];
  }
  return todos.slice(0, n);
}

const ABAS: ReadonlyArray<{ id: Aba; rotulo: string }> = [
  { id: "mapa", rotulo: "Mapa" },
  { id: "feed", rotulo: "Feed" },
  { id: "assistente", rotulo: "Assistente" },
];

/**
 * Troca só a URL (filtros e aba), sem pedir a página de novo ao servidor. Com `router.replace` a página (dinâmica) suspendia no meio da
 * cortina: o React escondia o app, o "Carregando o app…" aparecia e a cortina reiniciava, passando duas vezes. O Next já acompanha o
 * `replaceState` e o `useSearchParams` atualiza normalmente.
 */
function trocarUrl(url: string) {
  window.history.replaceState(null, "", url);
}

export function App() {
  const caminho = usePathname();
  const params = useSearchParams();
  const filtros = useMemo(() => lerFiltros(params), [params]);
  const dados = useOcorrencias();

  // Tela de boas-vindas primeiro; o mapa só carrega depois. Só a `aba` na URL entra direto no app (link compartilhado, celular de
  // demonstração, recarregar dentro do app). Bairro e tipos sozinhos não: a localização grava o bairro na URL já na tela inicial.
  const [transicao, setTransicao] = useState<{ chave: number; direcao: Direcao; veiculo: ModoId } | null>(null);
  const sequencia = useRef(0);
  const cortinaAtiva = useRef(false);
  const [entrou, setEntrou] = useState(() => params.has("aba"));
  /** Em que tela a URL deve dizer que a pessoa está. Muda antes de `entrou` (que só vira no meio da cortina). */
  const dentroDoApp = useRef(entrou);
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);
  const [voarPara, setVoarPara] = useState<VooPara | null>(null);
  const [rota, setRota] = useState<Rota | null>(null);
  const [painelRota, setPainelRota] = useState(false);
  const [modo, setModo] = useState<ModoId>("carro");
  const [vista3d, setVista3d] = useState(true);
  const [usuario, setUsuario] = useState<LatLng | null>(null);
  const [mapaFalhou, setMapaFalhou] = useState(false);
  const [mudo, setMudo] = useState(false);
  const [aviso, setAviso] = useState("");
  const [reportar, setReportar] = useState({ aberto: false, escolhendoLocal: false });
  const [localReporte, setLocalReporte] = useState<LocalDoReporte | null>(null);
  const [apagados, setApagados] = useState<number | null>(null);
  const [contaAberta, setContaAberta] = useState(false);
  const [contaMontada, setContaMontada] = useState(false);

  const mapa = useRef<MapaHandle>(null);
  const som = useRef<GerenteDeSom | null>(null);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const vooSeq = useRef(0);

  useEffect(() => {
    let armazenamento: Storage | null = null;
    try {
      armazenamento = window.localStorage;
    } catch {
      armazenamento = null;
    }
    som.current = new GerenteDeSom(undefined, armazenamento);
    setMudo(som.current.estaMudo());
    return () => som.current?.parar();
  }, []);

  const mudarFiltros = useCallback(
    (parcial: Partial<Filtros>) => {
      const q = paraQuery({ ...filtros, ...parcial }, dentroDoApp.current);
      trocarUrl(q ? `${caminho}?${q}` : caminho);
    },
    [filtros, caminho],
  );

  const voar = useCallback((lat: number, lng: number, zoom?: number, limites?: VooPara["limites"]) => {
    setVoarPara({ lat, lng, zoom, limites, chave: ++vooSeq.current });
  }, []);

  /** Chega perto do bairro (da cidade escolhida) já enquadrando as ocorrências dele; sem ocorrências, só aproxima do centro. */
  const voarParaBairro = useCallback(
    (b: { nome: string; lat: number; lng: number }, cidade: string | null = null) => {
      const slug = slugDoBairro(b.nome);
      const nomeCidade = cidadeDoFiltro(cidade).nome;
      const deles = dados.eventos.filter((e) => e.municipio === nomeCidade && slugDoBairro(e.bairro) === slug);
      if (deles.length >= 2) {
        const lats = deles.map((e) => e.lat);
        const lngs = deles.map((e) => e.lng);
        voar(b.lat, b.lng, ZOOM_ENQUADRAR, [
          [Math.min(...lngs), Math.min(...lats)],
          [Math.max(...lngs), Math.max(...lats)],
        ]);
      } else if (deles.length === 1) {
        voar(deles[0].lat, deles[0].lng, ZOOM_ENDERECO);
      } else {
        voar(b.lat, b.lng, ZOOM_BAIRRO);
      }
    },
    [dados.eventos, voar],
  );

  /** Abre o mapa na cidade escolhida: enquadra as ocorrências dela; sem ocorrências, mostra a cidade pelo centro. */
  const voarParaCidade = useCallback(
    (m: Municipio) => {
      const deles = dados.eventos.filter((e) => e.municipio === m.nome);
      const zoom = m.ibge === CAPITAL.ibge ? ZOOM_CAPITAL : ZOOM_CIDADE;
      if (deles.length >= 2 && m.ibge !== CAPITAL.ibge) {
        const lats = deles.map((e) => e.lat);
        const lngs = deles.map((e) => e.lng);
        voar(m.lat, m.lng, zoom, [
          [Math.min(...lngs), Math.min(...lats)],
          [Math.max(...lngs), Math.max(...lats)],
        ]);
      } else {
        voar(m.lat, m.lng, zoom);
      }
    },
    [dados.eventos, voar],
  );

  /* ---- Perto de mim: a região da pessoa, em tempo real, filtra o mapa e o feed (também alimenta o "Para você" da tela inicial) ---- */
  const local = useMinhaRegiao();
  // undefined = ainda sem posição. Fora da capital o filtro vai para a cidade toda; na capital, para o bairro mais perto.
  const regiaoDoFiltro =
    local.regiao?.situacao === "dentro"
      ? local.regiao.municipio.ibge === CAPITAL.ibge
        ? { cidade: null, bairro: local.regiao.slug }
        : { cidade: local.regiao.municipio.slug, bairro: null }
      : local.regiao
        ? { cidade: null, bairro: null }
        : undefined;
  const slugDaRegiao = regiaoDoFiltro ? `${regiaoDoFiltro.cidade ?? ""}|${regiaoDoFiltro.bairro ?? ""}` : undefined;
  // O voo lê sempre a versão mais nova de voarParaBairro (que muda a cada recarga das ocorrências) sem ser motivo para voar de novo.
  const voarParaBairroAtual = useRef(voarParaBairro);
  const voarParaCidadeAtual = useRef(voarParaCidade);
  useEffect(() => {
    voarParaBairroAtual.current = voarParaBairro;
    voarParaCidadeAtual.current = voarParaCidade;
  });
  // Link com cidade (ou bairro) na URL: o mapa abre já nela. Uma vez só, quando as ocorrências chegam.
  const abriuNaCidade = useRef(false);
  useEffect(() => {
    if (abriuNaCidade.current || dados.origem === null) return;
    abriuNaCidade.current = true;
    const atual = lerFiltros(new URLSearchParams(window.location.search));
    if (!atual.cidade && !atual.bairro) return;
    const b = bairroDoFiltro(atual.cidade, atual.bairro, dados.eventos);
    if (b) voarParaBairroAtual.current(b, atual.cidade);
    else voarParaCidadeAtual.current(cidadeDoFiltro(atual.cidade));
  }, [dados.origem, dados.eventos]);
  // O voo espera a primeira carga das ocorrências: assim ele já enquadra os avisos do bairro, em uma única animação.
  const dadosProntos = dados.origem !== null;
  const semServidor = dados.origem === "sem-servidor" ? seloSemServidor(dados.recebidaEm) : null;
  const avisoServidor = semServidor ? avisoSemServidor(dados.recebidaEm, dados.agora) : null;
  useEffect(() => {
    // undefined = ainda sem posição. Só mexe no filtro quando a região muda: a escolha manual do bairro vale até a pessoa mudar de região.
    // Lê os filtros da URL no momento (e não do estado) para não refazer o filtro a cada clique da pessoa.
    if (slugDaRegiao === undefined || !dadosProntos) return;
    const atual = lerFiltros(new URLSearchParams(window.location.search));
    const [cidadeSlug, bairroSlug] = slugDaRegiao.split("|");
    const cidade = cidadeSlug || null;
    const bairroDaRegiao = bairroSlug || null;
    const q = paraQuery({ ...atual, cidade, bairro: bairroDaRegiao }, dentroDoApp.current);
    trocarUrl(q ? `${caminho}?${q}` : caminho);
    const b = bairroDoFiltro(cidade, bairroDaRegiao, []);
    if (b) voarParaBairroAtual.current(b, cidade);
    else if (cidade) voarParaCidadeAtual.current(cidadeDoFiltro(cidade));
  }, [slugDaRegiao, dadosProntos, caminho]);
  // A posição acompanhada (tempo real) vale mais que a "Minha localização" pedida uma vez.
  const posicaoDaPessoa = local.posicao ?? usuario;
  const { trecho: trechoDaRota } = useTrechoDaRota(rota?.caminho ?? null, posicaoDaPessoa);

  const eventosFiltrados = useMemo(() => filtrarEventos(dados.eventos, filtros), [dados.eventos, filtros]);
  // Com uma rota traçada, as ocorrências do caminho viram balões no mapa mesmo fora do filtro de bairro.
  const eventosNoMapa = useMemo(() => {
    if (!rota || rota.ocorrencias.length === 0) return eventosFiltrados;
    const ids = new Set(eventosFiltrados.map((e) => e.id));
    return [...eventosFiltrados, ...rota.ocorrencias.filter((e) => !ids.has(e.id))];
  }, [eventosFiltrados, rota]);
  const selecionado = dados.eventos.find((e) => e.id === selecionadoId) ?? rota?.ocorrencias.find((e) => e.id === selecionadoId) ?? null;
  const cidadeAtual = cidadeDoFiltro(filtros.cidade);
  const bairroAtual = bairroDoFiltro(filtros.cidade, filtros.bairro, dados.eventos);
  // Estágio e calor valem só para a capital: em outra cidade o aviso não aparece nem é consultado.
  const situacaoDaCidade = useCidade(entrou && cidadeAtual.ibge === CAPITAL.ibge);

  /** Mapa fica à esquerda e Feed à direita: ir para o Feed vai para a direita, voltar para o Mapa vai para a esquerda. */
  function trocarAba(aba: Aba) {
    if (aba === filtros.aba) return;
    transitar(aba === "mapa" ? "esq" : "dir", () => mudarFiltros({ aba }));
  }

  function teclasAbas(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    let alvo = -1;
    if (e.key === "ArrowRight") alvo = (i + 1) % ABAS.length;
    else if (e.key === "ArrowLeft") alvo = (i - 1 + ABAS.length) % ABAS.length;
    else if (e.key === "Home") alvo = 0;
    else if (e.key === "End") alvo = ABAS.length - 1;
    if (alvo < 0) return;
    e.preventDefault();
    trocarAba(ABAS[alvo].id);
    tabs.current[alvo]?.focus();
  }

  /** Cidade e bairro mudam juntos (trocar de cidade zera o bairro) e o mapa vai para o que foi escolhido. */
  function escolherLocalDoFiltro(cidade: string | null, bairro: string | null) {
    mudarFiltros({ cidade, bairro });
    setSelecionadoId(null);
    const b = bairroDoFiltro(cidade, bairro, dados.eventos);
    if (b) voarParaBairro(b, cidade);
    else voarParaCidade(cidadeDoFiltro(cidade));
  }

  function escolherLugar(l: Lugar) {
    const local = BAIRROS.find((b) => b.nome === l.bairro && b.nome === l.nome);
    if (local) {
      mudarFiltros({ cidade: null, bairro: slugDoBairro(local.nome) });
      voarParaBairro(local);
    } else {
      voar(l.lat, l.lng, ZOOM_ENDERECO);
      // O filtro acompanha o lugar buscado: sem isso o mapa iria para Macaé e a lista seguiria mostrando a capital.
      void import("@/lib/municipio-do-ponto").then(({ municipioDoPonto }) => {
        const m = municipioDoPonto(l.lat, l.lng);
        if (m) mudarFiltros({ cidade: m.ibge === CAPITAL.ibge ? null : m.slug, bairro: null });
      });
    }
  }

  function verNoMapa(e: Evento) {
    mudarFiltros({ aba: "mapa" });
    setSelecionadoId(e.id);
    voar(e.lat, e.lng, 16);
  }

  /** Escolher o meio de transporte toca o som dele (só por ação da pessoa, nunca sozinho). */
  function escolherModo(id: ModoId) {
    setModo(id);
    const m = modoPorId(id);
    if (m) void som.current?.tocar(m.sons);
  }

  const [tema, alternarTema] = useTema();

  function alternarSom() {
    const g = som.current;
    if (!g) return;
    g.definirMudo(!g.estaMudo());
    setMudo(g.estaMudo());
  }

  const pegarLocalizacao = useCallback((): Promise<LatLng | null> => {
    return new Promise((resolver) => {
      if (!("geolocation" in navigator)) {
        setAviso("Este aparelho não informa a localização.");
        resolver(null);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (p) => {
          const ponto: LatLng = [p.coords.latitude, p.coords.longitude];
          if (!dentroDoRetanguloDoEstado(ponto[0], ponto[1])) {
            setAviso("Você parece estar fora do estado do Rio de Janeiro. O app cobre só o estado.");
            resolver(null);
            return;
          }
          setUsuario(ponto);
          resolver(ponto);
        },
        () => {
          setAviso("Sem permissão de localização. Tudo segue funcionando: escolha o bairro ou busque um lugar.");
          resolver(null);
        },
        { timeout: 8000, maximumAge: 60_000 },
      );
    });
  }, []);

  async function usarMinhaLocalizacaoNoMapa() {
    setAviso("");
    const p = await pegarLocalizacao();
    if (p) {
      voar(p[0], p[1], 15);
      setAviso("");
    }
  }

  async function localizacaoComoLugar(): Promise<Lugar | null> {
    const p = await pegarLocalizacao();
    return p ? { nome: "Minha localização", lat: p[0], lng: p[1] } : null;
  }

  /* ---- Reportar ---- */
  function abrirReporte() {
    setReportar({ aberto: true, escolhendoLocal: false });
    setLocalReporte((atual) => {
      if (atual) return atual;
      const ponto = posicaoDaPessoa ?? (bairroAtual ? ([bairroAtual.lat, bairroAtual.lng] as LatLng) : null);
      return ponto ? { lat: ponto[0], lng: ponto[1], descricao: `Perto de ${localMaisPerto(ponto[0], ponto[1]).bairro}` } : null;
    });
  }

  function escolherLocalNoMapa() {
    mudarFiltros({ aba: "mapa" });
    setPainelRota(false);
    setReportar({ aberto: false, escolhendoLocal: true });
  }

  function confirmarLocal() {
    const c = mapa.current?.centro();
    if (!c) return;
    if (!dentroDoRetanguloDoEstado(c.lat, c.lng)) {
      setAviso("Esse ponto está fora do estado do Rio de Janeiro. Arraste o mapa para dentro do estado.");
      return;
    }
    setAviso("");
    setLocalReporte({ lat: c.lat, lng: c.lng, descricao: `Perto de ${localMaisPerto(c.lat, c.lng).bairro}` });
    setReportar({ aberto: true, escolhendoLocal: false });
  }

  function reportePublicado() {
    void dados.recarregar();
    setLocalReporte(null);
  }

  const resumo = bairroAtual
    ? `${eventosFiltrados.length} ${eventosFiltrados.length === 1 ? "ocorrência ativa" : "ocorrências ativas"} em ${bairroAtual.nome}${bairroAtual.nome === cidadeAtual.nome ? "" : `, ${cidadeAtual.nome}`}`
    : `${eventosFiltrados.length} ${eventosFiltrados.length === 1 ? "ocorrência ativa" : "ocorrências ativas"} em ${cidadeAtual.nome}`;

  /**
   * Troca entre a tela inicial e o app com a cortina do ônibus: a tela muda no meio da animação, quando o painel cobre tudo.
   * Com "reduzir movimento" a troca é direta.
   */
  /**
   * Transição com cortina e veículo sorteado. A tela muda no meio, quando o painel cobre tudo.
   * Direita: tudo vai para a direita (o painel e o veículo). Esquerda: tudo vai para a esquerda.
   */
  function transitar(direcao: Direcao, aoMeio: () => void) {
    if (cortinaAtiva.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      aoMeio();
      return;
    }
    cortinaAtiva.current = true;
    setTransicao({ chave: ++sequencia.current, direcao, veiculo: sortearVeiculos(1)[0] });
    window.setTimeout(aoMeio, DURACAO_TRANSICAO_MS / 2);
    window.setTimeout(() => {
      cortinaAtiva.current = false;
      setTransicao(null);
    }, DURACAO_TRANSICAO_MS);
  }

  /** Entrar no app vai para a direita; voltar para a tela inicial vai para a esquerda. */
  function mudarTela(dentro: boolean) {
    if (cortinaAtiva.current) return;
    // A URL acompanha a tela: com `aba` é o app, sem ela é a tela inicial. Sem isso, quem voltava para a tela inicial e recarregava
    // caía de novo na última aba (o `?aba=feed` ficava na URL).
    const marcarUrl = () => {
      dentroDoApp.current = dentro;
      const q = paraQuery(lerFiltros(new URLSearchParams(window.location.search)), dentro);
      trocarUrl(q ? `${caminho}?${q}` : caminho);
    };
    // Entrar marca já, porque quem chama troca a aba logo em seguida; sair marca no meio da cortina, para o painel não trocar à vista.
    if (dentro) marcarUrl();
    transitar(dentro ? "dir" : "esq", () => {
      if (!dentro) marcarUrl();
      setEntrou(dentro);
    });
  }

  function entrar(aba: Aba) {
    mudarTela(true);
    if (aba !== filtros.aba) mudarFiltros({ aba });
  }

  function abrirConta() {
    setContaMontada(true);
    setContaAberta(true);
  }
  const contaEl = contaMontada ? <Conta aberto={contaAberta} onFechar={() => setContaAberta(false)} /> : null;

  // A cortina é irmã das duas telas, então continua montada quando a tela troca no meio da animação.
  const cortinaEl = transicao ? <Cortina key={transicao.chave} direcao={transicao.direcao} veiculo={transicao.veiculo} /> : null;

  if (!entrou) {
    return (
      <>
      <Suspense fallback={null}>
      <div className="app">
        <Boasvindas
          cidade={filtros.cidade}
          bairro={filtros.bairro}
          onLocal={escolherLocalDoFiltro}
          onEntrar={entrar}
          onBairroRapido={(slug) => {
            const b = bairroDoFiltro(null, slug, []);
            mudarTela(true);
            setSelecionadoId(null);
            mudarFiltros({ cidade: null, bairro: slug, aba: "mapa" });
            if (b) voarParaBairro(b);
          }}
          eventos={dados.eventos}
          agora={dados.agora}
          onVerNoMapa={(e) => {
            mudarTela(true);
            verNoMapa(e);
          }}
          modo={modo}
          onModo={escolherModo}
          localizacao={local}
          onAbrirConta={abrirConta}
          carregando={dados.carregando && dados.eventos.length === 0}
          semServidor={semServidor}
        />
      </div>
      {contaEl}
      </Suspense>
      {cortinaEl}
      </>
    );
  }

  // Os pedaços carregados sob demanda suspendem na primeira vez. O Suspense fica aqui (e não só na página) para que o React não esconda
  // a cortina junto: escondida e reexibida, a animação dela recomeçava e passava duas vezes.
  return (
    <>
    <Suspense fallback={null}>
    <div className="app">
      <a className="pular" href="#conteudo">
        Pular para o conteúdo
      </a>

      <header className="cab">
        <button
          type="button"
          className="marca"
          aria-label="Tô saindo: voltar para a tela inicial"
          onClick={() => {
            // Dentro do celular da tela inicial (iframe) o app não "volta para o site": a tela inicial já está ao lado.
            if (window.self !== window.top) return;
            setSelecionadoId(null);
            setPainelRota(false);
            setRota(null);
            mudarTela(false);
          }}
        >
          <Logotipo className="marca-logo" />
        </button>
        <div role="tablist" aria-label="Seções do app" className="abas">
          {ABAS.map((a, i) => (
            <button
              key={a.id}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`aba-${a.id}`}
              aria-selected={filtros.aba === a.id}
              aria-controls={`painel-${a.id}`}
              tabIndex={filtros.aba === a.id ? 0 : -1}
              className="aba"
              onClick={() => trocarAba(a.id)}
              onKeyDown={(e) => teclasAbas(e, i)}
            >
              <Icone id={a.id === "assistente" ? "chat" : a.id} />
              {a.rotulo}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="botao-icone"
          aria-label="Minha conta e rotas"
          onClick={abrirConta}
        >
          <Icone id="conta" />
        </button>
        <button type="button" className="botao-icone" onClick={alternarTema} aria-label={tema === "claro" ? "Mudar para o tema escuro" : "Mudar para o tema claro"}>
          <Icone id={tema === "claro" ? "lua" : "sol"} />
        </button>
        <button type="button" className="botao-icone" aria-pressed={!mudo} onClick={alternarSom} aria-label="Sons dos meios de transporte">
          <Icone id={mudo ? "som-off" : "som"} />
        </button>
      </header>

      <PertoDeMim local={local} bairroFiltrado={filtros.bairro} />
      <AvisoDaCidade situacao={situacaoDaCidade} variante="faixa" />

      <main id="conteudo" className="principal">
        <section
          id="painel-mapa"
          role="tabpanel"
          aria-labelledby="aba-mapa"
          inert={filtros.aba !== "mapa"}
          className={`painel-mapa painel-troca${filtros.aba === "mapa" ? " painel-troca--ativo" : ""}`}
        >
          {mapaFalhou ? (
            <div className="mapa mapa--erro">
              <p>O mapa não carregou neste aparelho ou rede. As mesmas ocorrências estão na aba Feed.</p>
              <button type="button" className="botao botao--led" onClick={() => trocarAba("feed")}>
                Abrir o Feed
              </button>
            </div>
          ) : (
            <MapaRio
              ref={mapa}
              eventos={eventosNoMapa}
              selecionadoId={selecionadoId}
              onSelecionar={setSelecionadoId}
              voarPara={voarPara}
              rota={rota}
              trecho={trechoDaRota}
              modo={modo}
              escolhendoLocal={reportar.escolhendoLocal}
              vista3d={vista3d}
              visivel={filtros.aba === "mapa"}
              usuario={posicaoDaPessoa}
              tema={tema}
              onErro={() => setMapaFalhou(true)}
            />
          )}

          <FeedLateral
            eventos={eventosNoMapa}
            agora={dados.agora}
            selecionadoId={selecionadoId}
            carregando={dados.carregando}
            semServidor={semServidor}
            onVerNoMapa={verNoMapa}
            onAbrirFeed={() => trocarAba("feed")}
          />

          <div className="mapa-cima">
          <div className="mapa-topo">
            <BuscaLocal rotulo="Buscar bairro, endereço ou lugar" rotuloOculto placeholder="Buscar bairro, endereço ou lugar" onEscolher={escolherLugar} />
            <SeletorCidade cidade={filtros.cidade} bairro={filtros.bairro} eventos={dados.eventos} onMudar={escolherLocalDoFiltro} oculto />
          </div>
          <div className="mapa-acoes">
            <button type="button" className="botao botao--escuro botao--pequeno" aria-expanded={painelRota} onClick={() => setPainelRota((v) => !v)}>
              <Icone id="rota" />
              Como chegar
            </button>
            <button type="button" className="botao botao--escuro botao--pequeno" onClick={usarMinhaLocalizacaoNoMapa}>
              <Icone id="local" />
              Minha localização
            </button>
            <button type="button" className="botao botao--escuro botao--pequeno" aria-pressed={vista3d} onClick={() => setVista3d((v) => !v)}>
              <Icone id="predios" />
              Vista 3D
            </button>
          </div>
          <p className="mapa-resumo" role="status">
            {dados.carregando && dados.eventos.length === 0 ? "Carregando as ocorrências…" : semServidor && eventosFiltrados.length === 0 ? SEM_DADOS_DE_AGORA : resumo}
            {semServidor && !dados.carregando && eventosFiltrados.length > 0 ? ` · ${semServidor}` : ""}
          </p>
          {aviso && (
            <p className="mapa-aviso" role="alert">
              {aviso}
            </p>
          )}
          </div>

          {reportar.escolhendoLocal && (
            <div className="barra-alfinete" role="region" aria-label="Escolher o local do reporte">
              <p>Arraste o mapa para posicionar o alfinete no local.</p>
              <div className="botoes">
                <button type="button" className="botao botao--led botao--pequeno" onClick={confirmarLocal}>
                  Usar este local
                </button>
                <button type="button" className="botao botao--contorno botao--pequeno" onClick={() => setReportar({ aberto: true, escolhendoLocal: false })}>
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {!reportar.escolhendoLocal && painelRota && (
            <PainelRota
              avisoSemServidor={avisoServidor}
              eventos={dados.eventos}
              agora={dados.agora}
              modo={modo}
              onModo={escolherModo}
              onRota={setRota}
              selecionado={selecionado}
              onFecharSelecao={() => setSelecionadoId(null)}
              onVerNoMapa={(e) => {
                setSelecionadoId(e.id);
                voar(e.lat, e.lng, 16);
              }}
              onUsarLocalizacao={localizacaoComoLugar}
              onFechar={() => {
                setPainelRota(false);
                setRota(null);
              }}
            />
          )}
          {!reportar.escolhendoLocal && !painelRota && selecionado && (
            <section className="folha" aria-label="Ocorrência selecionada">
              <button type="button" className="botao-icone folha__fechar" onClick={() => setSelecionadoId(null)} aria-label="Fechar o cartão">
                <Icone id="fechar" />
              </button>
              <CartaoOcorrencia evento={selecionado} agora={dados.agora} titulo="h2" />
            </section>
          )}
        </section>

        <section
          id="painel-feed"
          role="tabpanel"
          aria-labelledby="aba-feed"
          inert={filtros.aba !== "feed"}
          className={`painel-feed painel-troca${filtros.aba === "feed" ? " painel-troca--ativo" : ""}`}
        >
          <Feed
            eventos={dados.eventos}
            agora={dados.agora}
            filtros={filtros}
            onFiltros={(parcial) => {
              mudarFiltros(parcial);
              // Escolher o bairro no Feed também deixa o mapa pronto: ao abrir a aba Mapa ele já está perto das ocorrências.
              if (parcial.cidade !== undefined || parcial.bairro !== undefined) {
                const cidade = parcial.cidade !== undefined ? parcial.cidade : filtros.cidade;
                const bairro = parcial.bairro !== undefined ? parcial.bairro : parcial.cidade !== undefined ? null : filtros.bairro;
                const escolhido = bairroDoFiltro(cidade, bairro, dados.eventos);
                if (escolhido) voarParaBairro(escolhido, cidade);
                else if (parcial.cidade !== undefined) voarParaCidade(cidadeDoFiltro(cidade));
              }
            }}
            origem={dados.origem}
            recebidaEm={dados.recebidaEm}
            carregando={dados.carregando}
            tempoReal={dados.tempoReal}
            onTentarDeNovo={() => void dados.recarregar()}
            onVerNoMapa={verNoMapa}
          />
          <footer className="rodape">
            <p>
              Fontes: Alerta Rio, Centro de Operações Rio (COR), Cemaden, Cemaden-RJ (Defesa Civil), INMET, Fogo Cruzado, notícias com link e reportes de usuários, sempre com horário e confiança. Avisos
              marcados como “exemplo” são fictícios. Mapa: © colaboradores do OpenStreetMap, OpenFreeMap e OpenMapTiles. Rotas:
              OpenRouteService. Em risco real, ligue 190 (polícia) ou 193 (bombeiros).
            </p>
            <p>
              <button type="button" className="link-botao" onClick={() => setApagados(apagarDadosLocais())}>
                Apagar meus dados deste navegador
              </button>
              <span role="status">{apagados !== null && ` Pronto: ${apagados} ${apagados === 1 ? "item apagado" : "itens apagados"}.`}</span>
            </p>
          </footer>
        </section>

        <section
          id="painel-assistente"
          role="tabpanel"
          aria-labelledby="aba-assistente"
          inert={filtros.aba !== "assistente"}
          className={`painel-assistente painel-troca${filtros.aba === "assistente" ? " painel-troca--ativo" : ""}`}
        >
          <div className="cel-embutido">
            <Assistente
              eventos={dados.eventos}
              agora={dados.agora}
              onAbrir={verNoMapa}
              avisoSemServidor={avisoServidor}
            />
          </div>
        </section>
      </main>

      {filtros.aba !== "assistente" && (
        <button type="button" className="fab" onClick={abrirReporte}>
          <Icone id="mais" />
          Reportar
        </button>
      )}

      {contaEl}

      <Reportar
        aberto={reportar.aberto}
        local={localReporte}
        onFechar={() => setReportar((r) => (r.escolhendoLocal ? r : { aberto: false, escolhendoLocal: false }))}
        onEscolherNoMapa={escolherLocalNoMapa}
        onPublicado={reportePublicado}
        onVerNoMapa={verNoMapa}
      />
    </div>
    </Suspense>
    {cortinaEl}
    </>
  );
}
