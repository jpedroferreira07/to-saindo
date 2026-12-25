"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Lugar, Rota } from "@/lib/api";
import { BAIRROS } from "@/lib/bairros";
import type { Evento } from "@/lib/eventos";
import { bairroDoFiltro, cidadeDoFiltro, filtrarEventos, maisNovosPrimeiro, slugDoBairro } from "@/lib/filtros";
import { CAPITAL, type Municipio } from "@/lib/municipios";
import { AvisoDaCidade } from "../AvisoDaCidade";
import { SeletorCidade } from "../SeletorCidade";
import { comprimentoKm, dentroDoRetanguloDoEstado, distanciaKm, type LatLng } from "@/lib/geo";
import { contarPorTipo } from "@/lib/hexagonos";
import { LISTA_TIPOS, ROTULO_CATEGORIA, TIPOS, categoriaDo, type Categoria, type EventoTipo } from "@/lib/tipos";
import { descricaoDoLocal, useEnderecoDoPonto } from "@/lib/useEnderecoDoPonto";
import { chegou, restanteDaRota } from "@/lib/guia";
import { useGuia } from "@/lib/useGuia";
import { useTema } from "@/lib/tema";
import { useRecalcularAoSair, useTrechoDaRota } from "@/lib/useRotaAoVivo";
import { useAvisosPerto, type AvisoNaTela } from "@/lib/useAvisosPerto";
import { useCidade } from "@/lib/useCidade";
import { avisoSemServidor, SEM_DADOS_DE_AGORA, seloSemServidor } from "@/lib/ultima-lista";
import { useOcorrencias } from "@/lib/useOcorrencias";
import { Icone } from "../icones";
import { Abertura } from "./Abertura";
import { Assistente } from "./Assistente";
import { Busca } from "./Busca";
import { Cartao, SeloExemplo } from "./Cartao";
import { ComoChegar } from "./ComoChegar";
import { Detalhe } from "./Detalhe";
import { Instalar } from "./Instalar";
import { Logotipo } from "./Logotipo";
import type { MapaCelularHandle, VistaDoMapa, Voo } from "./MapaCelular";
import { Reportar } from "./Reportar";

// O mapa carrega depois do resto: o primeiro desenho não espera o MapLibre.
const MapaCelular = dynamic(() => import("./MapaCelular").then((m) => m.MapaCelular), {
  ssr: false,
  loading: () => (
    <div className="cel-mapa cel-mapa--carregando" role="status">
      Carregando o mapa…
    </div>
  ),
});

type Aba = "mapa" | "feed" | "assistente";
type Folha = null | "reportar" | "rota";
/** O serviço de rotas encaixa a origem na rua mais próxima: até esta distância (m) da pessoa, a rota "sai dela". */
const RAIO_ORIGEM_NA_PESSOA_M = 200;
/** App de celular do Tô saindo (PWA): Mapa e Feed, Reportar, Como chegar e o detalhe da ocorrência. */
export function AppCelular() {
  const dados = useOcorrencias();
  const [aba, setAba] = useState<Aba>("mapa");
  const [cidade, setCidade] = useState<string | null>(null);
  const [bairro, setBairro] = useState<string | null>(null);
  const [tipos, setTipos] = useState<EventoTipo[]>([]);
  /** Balões ou hexágonos; nos hexágonos, a pessoa pode olhar uma categoria só. */
  const [vista, setVista] = useState<VistaDoMapa>("marcadores");
  const [vista3d, setVista3d] = useState(false);
  const [categoriaHex, setCategoriaHex] = useState<Categoria | null>(null);
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null);
  const [detalheId, setDetalheId] = useState<string | null>(null);
  const [folha, setFolha] = useState<Folha>(null);
  const [escolhendoLocal, setEscolhendoLocal] = useState(false);
  const [localReporte, setLocalReporte] = useState<LatLng | null>(null);
  const [centroAlfinete, setCentroAlfinete] = useState<LatLng | null>(null);
  const [rota, setRota] = useState<Rota | null>(null);
  const [usuario, setUsuario] = useState<LatLng | null>(null);
  const [alertaPerto, setAlertaPerto] = useState<AvisoNaTela | null>(null);
  const avisosPerto = useAvisosPerto(dados.eventos, setAlertaPerto);
  // Com os avisos ligados, o ponto "você" no mapa acompanha a localização.
  const localDosAvisos = avisosPerto.local;
  // Guia ao vivo: o GPS só liga enquanto a pessoa está guiando.
  const [guiando, setGuiando] = useState(false);
  const [seguindo, setSeguindo] = useState(true);
  // O GPS ao vivo também liga, mesmo sem apertar "Iniciar", quando a rota sai de onde a pessoa está (origem
  // "Minha localização": a permissão já foi dada). Rota entre dois endereços digitados não liga o GPS à toa.
  const rotaSaiDaPessoa = rota !== null && usuario !== null && distanciaKm(rota.caminho[0], usuario) * 1000 <= RAIO_ORIGEM_NA_PESSOA_M;
  const acompanhando = guiando || rotaSaiDaPessoa;
  const guia = useGuia(acompanhando);
  const [tema, alternarTema] = useTema();
  const usuarioNoMapa = (acompanhando ? guia.posicao : null) ?? localDosAvisos ?? usuario;
  const { trecho, foraDaRota } = useTrechoDaRota(rota?.caminho ?? null, acompanhando ? guia.posicao : null);
  useRecalcularAoSair(guiando, foraDaRota, rota, guia.posicao, dados.eventos, setRota);
  // Com o trecho em mãos, o número e a linha contam a mesma coisa (o trecho só anda para a frente).
  const restante = guiando && rota && guia.posicao ? (trecho ? Math.round(comprimentoKm(trecho) * 1000) : restanteDaRota(rota.caminho, guia.posicao)) : null;
  const chegada = guiando && rota && guia.posicao ? chegou(rota.caminho, guia.posicao) : false;
  useEffect(() => {
    if (!alertaPerto) return;
    const t = window.setTimeout(() => setAlertaPerto(null), 8000);
    return () => window.clearTimeout(t);
  }, [alertaPerto]);
  const [voo, setVoo] = useState<Voo | null>(null);
  const [mapaFalhou, setMapaFalhou] = useState(false);
  const [aviso, setAviso] = useState<{ titulo: string; texto: string } | null>(null);
  const [vistos, setVistos] = useState<ReadonlySet<string> | null>(null);
  const mapa = useRef<MapaCelularHandle>(null);
  const seqVoo = useRef(0);
  const lista = useRef<HTMLDivElement>(null);

  const voar = useCallback(
    (lat: number, lng: number, zoom?: number, cascata = false) => setVoo({ lat, lng, zoom, cascata, chave: ++seqVoo.current }),
    [],
  );
  const filtrados = useMemo(() => maisNovosPrimeiro(filtrarEventos(dados.eventos, { cidade, bairro, tipos })), [dados.eventos, cidade, bairro, tipos]);
  const noMapa = useMemo(
    () => (vista === "hexagonos" && categoriaHex ? filtrados.filter((e) => categoriaDo(e.tipo) === categoriaHex) : filtrados),
    [filtrados, vista, categoriaHex],
  );
  const porTipo = useMemo(() => contarPorTipo(noMapa).slice(0, 3), [noMapa]);
  const cidadeAtual = cidadeDoFiltro(cidade);
  const bairroAtual = bairroDoFiltro(cidade, bairro, dados.eventos);
  // Estágio e calor valem só para a capital: em outra cidade o aviso não aparece nem é consultado.
  const situacaoDaCidade = useCidade(cidadeAtual.ibge === CAPITAL.ibge);
  const selecionado = dados.eventos.find((e) => e.id === selecionadoId) ?? null;
  const detalhe = dados.eventos.find((e) => e.id === detalheId) ?? null;
  // Enquanto a pessoa arrasta o alfinete vale o centro do mapa; depois, o local já escolhido.
  const pontoDoReporte = escolhendoLocal ? (centroAlfinete ?? localReporte) : localReporte;
  const enderecoDoReporte = useEnderecoDoPonto(pontoDoReporte);
  const alfineteFora = escolhendoLocal && centroAlfinete !== null && !dentroDoRetanguloDoEstado(centroAlfinete[0], centroAlfinete[1]);

  // Alertas novos: o que chegou depois que a pessoa abriu o Feed (a lista não pula enquanto ela lê).
  const novos = vistos ? filtrados.filter((e) => !vistos.has(e.id)).length : 0;
  const listaVisivel = vistos ? filtrados.filter((e) => vistos.has(e.id)) : filtrados;

  function iniciarGuia() {
    setGuiando(true);
    setSeguindo(true);
    setFolha(null);
    setSelecionadoId(null);
  }

  /** Fecha o guia e a rota: a folha "Como chegar" guarda origem e destino por conta própria e não sobrevive a ser fechada. */
  function encerrarGuia() {
    setGuiando(false);
    setRota(null);
  }

  function abrirFeed() {
    setAba("feed");
    // Sem nada na tela não há leitura para proteger: o que chegar (a carga ou a volta da conexão) aparece direto.
    setVistos(dados.eventos.length > 0 ? new Set(dados.eventos.map((e) => e.id)) : null);
  }

  function mostrarNovos() {
    setVistos(new Set(dados.eventos.map((e) => e.id)));
    lista.current?.scrollTo({ top: 0, behavior: "smooth" });
  }

  /** Abre o mapa na cidade: enquadra o centro dela (a capital é maior, então aproxima menos). */
  function voarParaCidade(m: Municipio) {
    voar(m.lat, m.lng, m.ibge === CAPITAL.ibge ? 10.8 : 12, true);
  }

  /** Cidade e bairro mudam juntos (trocar de cidade zera o bairro) e o mapa vai para o que foi escolhido. */
  function escolherLocalDoFiltro(novaCidade: string | null, slug: string | null) {
    setCidade(novaCidade);
    setBairro(slug);
    setSelecionadoId(null);
    const b = bairroDoFiltro(novaCidade, slug, dados.eventos);
    if (b) voar(b.lat, b.lng, 13.6, true);
    else voarParaCidade(cidadeDoFiltro(novaCidade));
  }

  function escolherLugar(l: Lugar) {
    const b = BAIRROS.find((x) => x.nome === l.nome);
    if (b) {
      setCidade(null);
      setBairro(slugDoBairro(b.nome));
    } else {
      // O filtro acompanha o lugar buscado: sem isso o mapa iria para Macaé e a lista seguiria mostrando a capital.
      void import("@/lib/municipio-do-ponto").then(({ municipioDoPonto }) => {
        const m = municipioDoPonto(l.lat, l.lng);
        if (!m) return;
        setCidade(m.ibge === CAPITAL.ibge ? null : m.slug);
        setBairro(null);
      });
    }
    voar(l.lat, l.lng, b ? 13.6 : 15.5);
  }

  const pegarLocalizacao = useCallback((): Promise<LatLng | null> => {
    return new Promise((resolver) => {
      if (!("geolocation" in navigator)) {
        setAviso({ titulo: "Sem acesso à sua localização", texto: "Este aparelho não informa a localização. Busque um bairro ou endereço." });
        resolver(null);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (p) => {
          const ponto: LatLng = [p.coords.latitude, p.coords.longitude];
          if (!dentroDoRetanguloDoEstado(ponto[0], ponto[1])) {
            setAviso({ titulo: "Você está fora do estado do Rio", texto: "O app cobre só o estado do Rio de Janeiro. Busque uma cidade ou bairro para ver o que está acontecendo." });
            resolver(null);
            return;
          }
          setAviso(null);
          setUsuario(ponto);
          resolver(ponto);
        },
        () => {
          setAviso({ titulo: "Sem acesso à sua localização", texto: "Tudo continua funcionando: busque um bairro ou endereço no campo acima." });
          resolver(null);
        },
        { timeout: 8000, maximumAge: 60_000 },
      );
    });
  }, []);

  async function minhaLocalizacaoNoMapa() {
    const p = await pegarLocalizacao();
    if (p) voar(p[0], p[1], 15);
  }

  function verNoMapa(e: Evento) {
    setDetalheId(null);
    setFolha(null);
    setAba("mapa");
    setSelecionadoId(e.id);
    voar(e.lat, e.lng, 17);
  }

  function abrirReporte() {
    if (!localReporte) {
      const ponto = usuario ?? (bairroAtual ? ([bairroAtual.lat, bairroAtual.lng] as const) : null);
      if (ponto) setLocalReporte(ponto);
      else {
        // Sem localização nem bairro: a pessoa coloca o alfinete primeiro, em vez de abrir a folha sem local.
        ajustarNoMapa();
        return;
      }
    }
    setFolha("reportar");
  }

  function ajustarNoMapa() {
    setAba("mapa");
    setFolha(null);
    setEscolhendoLocal(true);
    if (localReporte) voar(localReporte[0], localReporte[1], 16);
  }

  function usarEsteLocal() {
    const c = mapa.current?.centro();
    if (c) setLocalReporte(c);
    setEscolhendoLocal(false);
    setFolha("reportar");
  }

  async function localReporteDoAparelho() {
    const p = await pegarLocalizacao();
    if (p) setLocalReporte(p);
  }

  function reportePublicado() {
    void dados.recarregar();
    setLocalReporte(null);
  }

  const resumo = `${noMapa.length} ${noMapa.length === 1 ? "ocorrência ativa" : "ocorrências ativas"}${bairroAtual && bairroAtual.nome !== cidadeAtual.nome ? ` em ${bairroAtual.nome}, ${cidadeAtual.nome}` : ` em ${cidadeAtual.nome}`}`;
  const semServidor = dados.origem === "sem-servidor" && !dados.carregando;
  const avisoServidor = semServidor ? avisoSemServidor(dados.recebidaEm, dados.agora) : null;

  const botaoReportar = (
    <button type="button" className="cel-fab" onClick={abrirReporte}>
      <Icone id="mais" />
      Reportar
    </button>
  );

  const seletorBairro = (somenteCidade: boolean) => (
    <div className="cel-seletor">
      <SeletorCidade cidade={cidade} bairro={bairro} eventos={dados.eventos} onMudar={escolherLocalDoFiltro} oculto variante="celular" somenteCidade={somenteCidade} />
    </div>
  );

  return (
    <div className="cel" data-aba={aba} data-aviso-cidade={situacaoDaCidade ? "" : undefined}>
      <Abertura />

      {/* ---------- Mapa ---------- */}
      <section className="cel-aba" hidden={aba !== "mapa"} aria-label="Mapa">
        {mapaFalhou ? (
          <div className="cel-estado">
            <span className="cel-estado__icone">
              <Icone id="mapa" />
            </span>
            <h2 className="cel-subtitulo">O mapa não carregou neste aparelho</h2>
            <p className="cel-apoio">As mesmas ocorrências estão no Feed, em lista.</p>
            <button type="button" className="cel-botao" onClick={abrirFeed}>
              Abrir o Feed
            </button>
          </div>
        ) : (
          <MapaCelular
            ref={mapa}
            eventos={noMapa}
            vista={vista}
            vista3d={vista3d}
            selecionadoId={selecionadoId}
            onSelecionar={setSelecionadoId}
            voo={voo}
            guia={guiando && guia.posicao ? { posicao: guia.posicao, rumo: guia.rumo, seguindo } : null}
            onSoltarGuia={() => setSeguindo(false)}
            rota={rota}
            trecho={trecho}
            usuario={usuarioNoMapa}
            escolhendo={escolhendoLocal}
            onCentro={setCentroAlfinete}
            onErro={() => setMapaFalhou(true)}
          />
        )}

        {!escolhendoLocal && folha !== "rota" && !guiando && (
          <div className="cel-topo">
            <div className="cel-topo__linha">
              <span className="cel-topo__marca">
                <Logotipo variante="simbolo" />
              </span>
              <Busca rotulo="Buscar bairro, endereço ou lugar" placeholder="Bairro, endereço ou lugar" onEscolher={escolherLugar} />
            </div>
            <div className="cel-topo__botoes">
              {seletorBairro(true)}
              <button type="button" className="cel-pilula" onClick={() => setFolha("rota")}>
                <Icone id="rota" />
                <span className="cel-pilula__texto">Como chegar</span>
              </button>
              <button type="button" className="cel-pilula cel-pilula--icone" onClick={minhaLocalizacaoNoMapa} aria-label="Minha localização">
                <Icone id="local" />
              </button>
              <button
                type="button"
                className="cel-pilula cel-pilula--icone cel-sino"
                aria-pressed={avisosPerto.ligado}
                aria-label={avisosPerto.ligado ? "Desligar avisos de ocorrências perto de mim" : "Avisar quando algo acontecer perto de mim"}
                onClick={() => (avisosPerto.ligado ? avisosPerto.desligar() : void avisosPerto.ligar())}
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10.3 21a1.94 1.94 0 0 0 3.4 0" />
                  {!avisosPerto.ligado && <path d="M3 3l18 18" />}
                </svg>
              </button>
            </div>
            <AvisoDaCidade situacao={situacaoDaCidade} variante="cartao" />
            <Instalar compacto />
            {aviso && (
              <div className="cel-aviso-card" role="alert">
                <Icone id="local" />
                <div>
                  <strong>{aviso.titulo}</strong>
                  <p>{aviso.texto}</p>
                </div>
                <button type="button" className="cel-link" onClick={() => setAviso(null)}>
                  Entendi
                </button>
              </div>
            )}
          </div>
        )}

        {/* Tema: flutuante no mapa, abaixo do "i" dos créditos (a fileira do topo já está cheia). Some junto com o topo. */}
        {!mapaFalhou && !escolhendoLocal && folha !== "rota" && !guiando && (
          <button
            type="button"
            className="cel-pilula cel-pilula--icone cel-tema"
            onClick={alternarTema}
            aria-label={tema === "claro" ? "Mudar para o tema escuro" : "Mudar para o tema claro"}
          >
            <Icone id={tema === "claro" ? "lua" : "sol"} />
          </button>
        )}

        {escolhendoLocal && (
          <div className="cel-barra-alfinete" role="region" aria-label="Escolher o local do reporte">
            <p>Arraste o mapa para colocar o alfinete no local.</p>
            <p className="cel-rua" aria-live="polite">
              <Icone id="pin" />
              <span>{descricaoDoLocal(enderecoDoReporte, alfineteFora)}</span>
            </p>
            <div className="cel-linha-botoes">
              <button type="button" className="cel-botao" onClick={usarEsteLocal} disabled={alfineteFora}>
                Usar este local
              </button>
              <button
                type="button"
                className="cel-botao cel-botao--secundario"
                onClick={() => {
                  setEscolhendoLocal(false);
                  setFolha("reportar");
                }}
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {guiando && rota && (
          <div className="cel-guia" role="region" aria-label="Guia ao vivo">
            <p className="cel-guia__resumo" role="status" aria-live="polite">
              {chegada ? (
                <strong className="cel-numero">Você chegou</strong>
              ) : restante !== null ? (
                <>
                  <strong className="cel-numero">{restante >= 1000 ? `${(restante / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} km` : `${restante} m`}</strong>
                  <span className="cel-apoio">
                    restantes · cerca de {Math.max(1, Math.round((rota.duracaoS * restante) / Math.max(rota.distanciaM, 1) / 60))} min
                  </span>
                </>
              ) : (
                <span className="cel-apoio">{guia.erro ?? "Procurando o sinal de GPS…"}</span>
              )}
            </p>
            {guia.erro && restante !== null && <p className="cel-apoio">{guia.erro}</p>}
            <div className="cel-guia__acoes">
              {!seguindo && (
                <button type="button" className="cel-botao" onClick={() => setSeguindo(true)}>
                  <Icone id="local" /> Recentralizar
                </button>
              )}
              <button type="button" className="cel-botao cel-botao--secundario" onClick={encerrarGuia}>
                {chegada ? "Concluir" : "Encerrar"}
              </button>
            </div>
          </div>
        )}

        {!escolhendoLocal && !folha && !guiando && (
          <div className="cel-painel-mapa">
            {botaoReportar}
            {selecionado ? (
              <>
                <Cartao evento={selecionado} agora={dados.agora} onAbrir={(e) => setDetalheId(e.id)} compacto />
                <button type="button" className="cel-link cel-link--direita" onClick={() => setDetalheId(selecionado.id)}>
                  Ver detalhes
                </button>
              </>
            ) : (
              <>
                <p className="cel-resumo" role="status">
                  {dados.carregando && dados.eventos.length === 0 ? (
                    "Carregando as ocorrências…"
                  ) : semServidor && noMapa.length === 0 ? (
                    SEM_DADOS_DE_AGORA
                  ) : (
                    <>
                      <strong className="cel-numero">{noMapa.length}</strong>
                      <span className="cel-resumo__texto">{resumo.replace(/^\d+ /, "")}</span>
                      {semServidor && <span className="cel-selo cel-selo--exemplo">{seloSemServidor(dados.recebidaEm)}</span>}
                    </>
                  )}
                </p>
                {porTipo.length > 0 && (
                  <ul className="cel-resumo__tipos" aria-label="Tipos mais frequentes">
                    {porTipo.map(({ tipo, n }) => (
                      <li key={tipo}>
                        <span data-tipo={tipo} className="cel-chip__icone">
                          <Icone id={tipo} />
                        </span>
                        <strong>{n}</strong> {TIPOS[tipo].rotulo}
                      </li>
                    ))}
                  </ul>
                )}
                <div className="cel-vista__linha">
                <div className="cel-vista" role="group" aria-label="Como mostrar as ocorrências no mapa">
                  <button type="button" aria-pressed={vista === "marcadores"} onClick={() => setVista("marcadores")}>
                    <Icone id="pin" /> Marcadores
                  </button>
                  <button type="button" aria-pressed={vista === "hexagonos"} onClick={() => setVista("hexagonos")}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 2.5 20.2 7.25v9.5L12 21.5l-8.2-4.75v-9.5z" />
                    </svg>
                    Hexágonos
                  </button>
                </div>
                  <div className="cel-vista">
                    <button type="button" aria-pressed={vista3d} onClick={() => setVista3d(!vista3d)} aria-label="Vista 3D: relevo, prédios e pontos marcantes">
                      <Icone id="predios" /> 3D
                    </button>
                  </div>
                </div>
                {vista === "hexagonos" && (
                  <p className="cel-apoio cel-vista__legenda">Cor: quantidade de ocorrências, em relação ao ponto mais cheio da tela. O número é o dado.</p>
                )}
                {vista === "hexagonos" && (
                  <div className="cel-vista__categorias" role="group" aria-label="Categoria nos hexágonos">
                    <button type="button" className="cel-chip" aria-pressed={categoriaHex === null} onClick={() => setCategoriaHex(null)}>
                      Todas
                    </button>
                    {(Object.keys(ROTULO_CATEGORIA) as Categoria[]).map((c) => (
                      <button key={c} type="button" className="cel-chip" aria-pressed={categoriaHex === c} onClick={() => setCategoriaHex(categoriaHex === c ? null : c)}>
                        {ROTULO_CATEGORIA[c]}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {folha === "rota" && (
          <ComoChegar avisoSemServidor={avisoServidor} eventos={dados.eventos} rota={rota} onRota={setRota} pegarLocalizacao={pegarLocalizacao} onAbrir={(e) => setDetalheId(e.id)} onFechar={() => setFolha(null)} onIniciar={iniciarGuia} />
        )}
      </section>

      {/* ---------- Feed ---------- */}
      <section className="cel-aba cel-feed" hidden={aba !== "feed"} aria-label="Feed">
        <header className="cel-cabecalho">
          <Logotipo className="cel-logo" />
          {seletorBairro(false)}
        </header>
        <fieldset className="cel-filtros">
          <legend className="so-leitor">Filtrar por tipo</legend>
          {LISTA_TIPOS.map((t) => {
            const ativo = tipos.includes(t);
            return (
              <button key={t} type="button" className="cel-chip" aria-pressed={ativo} onClick={() => setTipos(ativo ? tipos.filter((x) => x !== t) : [...tipos, t])}>
                <span data-tipo={t} className="cel-chip__icone">
                  <Icone id={t} />
                </span>
                {TIPOS[t].rotulo}
              </button>
            );
          })}
        </fieldset>
        <div className="cel-lista" ref={lista}>
          <AvisoDaCidade situacao={situacaoDaCidade} variante="cartao" />
          <Instalar />
          {novos > 0 && (
            <button type="button" className="cel-novos" onClick={mostrarNovos}>
              ↑ {novos} {novos === 1 ? "novo alerta" : "novos alertas"}
            </button>
          )}
          {semServidor && (
            <p className="cel-faixa" role="status">
              {avisoSemServidor(dados.recebidaEm, dados.agora)}{" "}
              <button type="button" className="cel-link" onClick={() => void dados.recarregar()}>
                Tentar de novo
              </button>
            </p>
          )}
          {listaVisivel.some((e) => e.exemplo) && (
            <p className="cel-faixa">
              Alertas com o selo <SeloExemplo /> são fictícios, só para mostrar como o feed funciona. As notícias reais trazem o nome do
              veículo e o link da fonte.
            </p>
          )}
          {dados.carregando && dados.eventos.length === 0 ? (
            <div role="status" aria-label="Carregando alertas">
              {[0, 1, 2].map((i) => (
                <div key={i} className="cel-esqueleto" />
              ))}
            </div>
          ) : listaVisivel.length === 0 ? (
            <div className="cel-estado">
              <span className="cel-estado__icone">
                <Icone id={semServidor ? "conf-relato" : "conf-oficial"} />
              </span>
              <h2 className="cel-subtitulo">
                {semServidor ? "Sem lista para mostrar aqui." : `Nenhuma ocorrência ativa em ${bairroAtual ? bairroAtual.nome : cidadeAtual.nome} agora.`}
              </h2>
              <p className="cel-apoio">
                {semServidor
                  ? "Estamos sem conexão com o servidor. Isso não quer dizer que nada esteja acontecendo."
                  : "Quando algo for registrado, aparece aqui com fonte e horário."}
              </p>
              {(!semServidor || dados.eventos.length > 0) && (
                <button
                  type="button"
                  className="cel-botao cel-botao--secundario"
                  onClick={() => {
                    setTipos([]);
                    escolherLocalDoFiltro(cidade, null);
                  }}
                >
                  Ver a cidade toda
                </button>
              )}
            </div>
          ) : (
            <ul className="cel-cartoes">
              {listaVisivel.map((e) => (
                <li key={e.id}>
                  <Cartao evento={e} agora={dados.agora} onAbrir={(x) => setDetalheId(x.id)} onVerNoMapa={verNoMapa} />
                </li>
              ))}
            </ul>
          )}
          <p className="cel-creditos">
            Fontes: Alerta Rio, Centro de Operações Rio (COR), Cemaden, Cemaden-RJ (Defesa Civil), INMET, Fogo Cruzado, notícias com link e reportes de usuários. Avisos marcados como “exemplo” são fictícios. Mapa: © OpenStreetMap, OpenFreeMap. Em
            risco real, ligue 190 (polícia) ou 193 (bombeiros).
          </p>
        </div>
        {folha !== "reportar" && !detalhe && botaoReportar}
      </section>

      {/* ---------- Assistente ---------- */}
      <section className="cel-aba" hidden={aba !== "assistente"} aria-label="Assistente">
        <Assistente
          eventos={dados.eventos}
          agora={dados.agora}
          onAbrir={(e) => setDetalheId(e.id)}
          avisoSemServidor={avisoServidor}
        />
      </section>

      <nav className="cel-abas" aria-label="Seções do app">
        <button type="button" className="cel-abas__item" aria-current={aba === "mapa" ? "page" : undefined} onClick={() => setAba("mapa")}>
          <Icone id="mapa" />
          Mapa
        </button>
        <button type="button" className="cel-abas__item" aria-current={aba === "feed" ? "page" : undefined} onClick={abrirFeed}>
          <Icone id="feed" />
          Feed
        </button>
        <button type="button" className="cel-abas__item" aria-current={aba === "assistente" ? "page" : undefined} onClick={() => setAba("assistente")}>
          <Icone id="chat" />
          Assistente
        </button>
      </nav>

      {folha === "reportar" && (
        <>
          <div className="cel-veu" aria-hidden="true" onClick={() => setFolha(null)} />
          <Reportar
            local={localReporte}
            endereco={enderecoDoReporte}
            onFechar={() => setFolha(null)}
            onAjustarNoMapa={ajustarNoMapa}
            onUsarLocalizacao={localReporteDoAparelho}
            onPublicado={reportePublicado}
            onVerNoMapa={verNoMapa}
          />
        </>
      )}

      {alertaPerto && (
        <div className="cel-alerta-perto" role="alert">
          <span className="cel-alerta-perto__icone" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10.3 21a1.94 1.94 0 0 0 3.4 0" />
            </svg>
          </span>
          <div className="cel-alerta-perto__texto">
            <strong>{alertaPerto.titulo}</strong>
            <p>{alertaPerto.texto}</p>
            {alertaPerto.evento && (
              <button
                type="button"
                className="cel-link"
                onClick={() => {
                  if (alertaPerto.evento) verNoMapa(alertaPerto.evento);
                  setAlertaPerto(null);
                }}
              >
                Ver no mapa
              </button>
            )}
          </div>
          <button type="button" className="cel-alerta-perto__fechar" aria-label="Fechar aviso" onClick={() => setAlertaPerto(null)}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
      )}

      {detalhe && <Detalhe evento={detalhe} agora={dados.agora} onVoltar={() => setDetalheId(null)} onVerNoMapa={verNoMapa} onConfirmado={() => void dados.recarregar()} />}
    </div>
  );
}
