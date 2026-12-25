"use client";

import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, LngLatBoundsLike, Map as MapaGL, MapGeoJSONFeature, MapMouseEvent } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import type { Rota } from "@/lib/api";
import type { Evento } from "@/lib/eventos";
import { ESTADO_BOUNDS, RIO_CENTRO, type LatLng } from "@/lib/geo";
import { svgDoIcone } from "@/lib/icones-dados";
import { ZOOM_MAXIMO_AGRUPAR, caminhoParaLinha, eventosParaPontos, grupoAbreComoLista } from "@/lib/mapa-dados";
import { atualizarHexagonos, instalarHexagonos, mostrarHexagonos } from "../camadaHexagonos";
import { abrirListaDoGrupo, idsUnicos } from "../listaDoGrupo";
import { BEARING_3D, PITCH_3D, PITCH_MAXIMO, SEMPRE_VISIVEL, clarearPredios, erroSoDaVista3d, instalarVista3d, mostrarVista3d } from "../vista3d";
import { aplicarEstiloDoMapa } from "@/lib/mapa-estilo";
import { useTema } from "@/lib/tema";
import { LISTA_TIPOS, categoriaDo, type Categoria, type EventoTipo } from "@/lib/tipos";

maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

const ESTILO = { escuro: "https://tiles.openfreemap.org/styles/dark", claro: "https://tiles.openfreemap.org/styles/positron" };

/** Cores da identidade (tokens.css) para o que não lê CSS: canvas e camadas do mapa. Índice 0 = escuro, 1 = claro. */
const CATEGORIA: Record<Categoria, readonly [string, string]> = {
  seguranca: ["#FF5F57", "#C42B24"],
  mobilidade: ["#FFA23A", "#A35200"],
  clima: ["#4FA8FF", "#1462C4"],
  zeladoria: ["#3FC98A", "#11784C"],
  geral: ["#A3ACB9", "#5B6470"],
};
const MARCA = ["#FF5CB8", "#C0157A"] as const;
const FUNDO = ["#0E1116", "#F6F5F2"] as const;
const TEXTO = ["#ECEFF3", "#15181D"] as const;
const SOBRE_CATEGORIA = ["#0E1116", "#FFFFFF"] as const;

export interface MapaCelularHandle {
  centro: () => LatLng | null;
}
export interface Voo {
  lat: number;
  lng: number;
  zoom?: number;
  chave: number;
  /** Troca de cidade ou bairro: o voo sobe um pouco antes de descer, para a pessoa ver de onde saiu e aonde chegou. */
  cascata?: boolean;
}

/** Guia ao vivo: o mapa segue a pessoa, inclinado e girado para o rumo dela. */
export interface GuiaNoMapa {
  posicao: LatLng;
  rumo: number | null;
  /** Falso quando a pessoa mexeu no mapa: a câmera para de seguir até ela recentralizar. */
  seguindo: boolean;
}
const PITCH_GUIA = 58;
const ZOOM_GUIA = 17.2;

export type VistaDoMapa = "marcadores" | "hexagonos";
const CAMADAS_MARCADORES = ["grupos", "grupos-numero", "selecionado", "pontos"] as const;

interface Props {
  eventos: readonly Evento[];
  selecionadoId: string | null;
  onSelecionar: (id: string | null) => void;
  voo: Voo | null;
  /** Câmera do guia (estilo Waze); null fora da navegação. */
  guia?: GuiaNoMapa | null;
  /** A pessoa arrastou o mapa durante o guia. */
  onSoltarGuia?: () => void;
  /** Balões (padrão) ou contagem em hexágonos. */
  vista?: VistaDoMapa;
  /** Relevo, prédios em 3D e pontos marcantes; libera inclinar e girar com os dedos. */
  vista3d?: boolean;
  rota: Rota | null;
  /** O que falta da rota (da posição da pessoa ao destino). Quando vem, é ele que a linha mostra, no lugar da rota inteira. */
  trecho?: readonly LatLng[] | null;
  usuario: LatLng | null;
  /** Alfinete fixo no centro para escolher o local do reporte. */
  escolhendo: boolean;
  /** Avisa o centro do mapa quando ele para de se mexer (usado para mostrar a rua do alfinete). */
  onCentro?: (c: LatLng) => void;
  onErro: () => void;
  ref?: Ref<MapaCelularHandle>;
}

const vazio = { type: "FeatureCollection" as const, features: [] };

/** Balão: gota na cor da categoria, borda na cor do fundo (tracejada quando não confirmado) e o ícone do tipo. */
async function criarBalao(tipo: EventoTipo, relato: boolean, tema: 0 | 1): Promise<ImageData> {
  const escala = 2;
  const c = document.createElement("canvas");
  c.width = 40 * escala;
  c.height = 50 * escala;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponível");
  ctx.scale(escala, escala);
  ctx.beginPath();
  ctx.moveTo(20, 48);
  ctx.bezierCurveTo(20, 48, 3, 32.5, 3, 20);
  ctx.arc(20, 20, 17, Math.PI, 0, false);
  ctx.bezierCurveTo(37, 32.5, 20, 48, 20, 48);
  ctx.closePath();
  ctx.fillStyle = CATEGORIA[categoriaDo(tipo)][tema];
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = FUNDO[tema];
  ctx.setLineDash(relato ? [4, 3] : []);
  ctx.stroke();
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgDoIcone(tipo, SOBRE_CATEGORIA[tema], 48))}`;
  await img.decode();
  ctx.drawImage(img, 10, 9, 20, 20);
  return ctx.getImageData(0, 0, c.width, c.height);
}

/** Mapa do app de celular: visto de cima, limitado ao Rio, com balões por tipo, grupos, rota e "você" em magenta. */
export function MapaCelular({ eventos, selecionadoId, onSelecionar, voo, guia = null, onSoltarGuia, vista = "marcadores", vista3d = false, rota, trecho = null, usuario, escolhendo, onCentro, onErro, ref }: Props) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaGL | null>(null);
  const [pronto, setPronto] = useState(false);
  const aoSelecionar = useRef(onSelecionar);
  const aoErro = useRef(onErro);
  const aoCentrar = useRef(onCentro);
  const escolhendoAgora = useRef(escolhendo);
  const eventosAgora = useRef(eventos);
  const aoSoltarGuia = useRef(onSoltarGuia);
  const em3d = useRef(vista3d);
  // Tema escolhido no app (data-tema no <html>; sem escolha, o do aparelho). Trocar o tema refaz o mapa com o outro estilo.
  const [temaDoApp] = useTema();
  // Câmera do mapa anterior: ao trocar o tema a pessoa não perde o lugar, o zoom, a inclinação e o giro.
  const camera = useRef<{ center: [number, number]; zoom: number; pitch: number; bearing: number } | null>(null);
  // Com o mapa refeito, os efeitos rodam de novo: o voo já feito e o enquadramento da rota já feito não se repetem.
  const vooFeito = useRef<number | null>(null);
  const rotaEnquadrada = useRef<Rota | null>(null);
  // Bolinha de partida da rota: some quando a linha passa a começar na pessoa.
  const inicioDaRota = useRef<HTMLElement | null>(null);
  useEffect(() => {
    aoSoltarGuia.current = onSoltarGuia;
    em3d.current = vista3d;
    eventosAgora.current = eventos;
    aoSelecionar.current = onSelecionar;
    aoErro.current = onErro;
    aoCentrar.current = onCentro;
    escolhendoAgora.current = escolhendo;
  });

  useImperativeHandle(ref, () => ({
    centro: () => {
      const c = mapa.current?.getCenter();
      return c ? ([c.lat, c.lng] as const) : null;
    },
  }));

  useEffect(() => {
    if (!caixa.current) return;
    let vivo = true;
    const tema: 0 | 1 = temaDoApp === "claro" ? 1 : 0;
    let m: MapaGL;
    try {
      m = new maplibregl.Map({
        container: caixa.current,
        style: tema === 1 ? ESTILO.claro : ESTILO.escuro,
        center: camera.current?.center ?? [RIO_CENTRO[1], RIO_CENTRO[0]],
        zoom: camera.current?.zoom ?? 11.4,
        pitch: camera.current?.pitch ?? 0,
        bearing: camera.current?.bearing ?? 0,
        minZoom: 9.5,
        maxZoom: 18,
        maxPitch: PITCH_MAXIMO,
        maxBounds: ESTADO_BOUNDS as unknown as LngLatBoundsLike,
        // Créditos no alto, à direita: embaixo ficam o painel e as folhas, que cobririam o texto.
        attributionControl: false,
        pitchWithRotate: false,
        dragRotate: false,
        touchPitch: false,
      });
      m.addControl(new maplibregl.AttributionControl({ compact: true }), "top-right");
      m.touchZoomRotate.disableRotation();
    } catch {
      // Sem WebGL2 (aparelho antigo ou navegador restrito): o app segue com o Feed.
      aoErro.current();
      return;
    }
    mapa.current = m;
    m.on("error", (e: unknown) => {
      if (vivo && !m.loaded() && !erroSoDaVista3d(e)) aoErro.current();
    });
    m.on("load", async () => {
      // Créditos começam recolhidos (só o "i"); tocar abre o texto completo.
      m.getContainer().querySelector(".maplibregl-ctrl-attrib")?.classList.remove("maplibregl-compact-show");
      try {
        aplicarEstiloDoMapa(m);
        await Promise.all(
          LISTA_TIPOS.flatMap((tipo) =>
            [false, true].map(async (relato) => {
              const nome = `pin-${tipo}-${relato ? "r" : "f"}`;
              const dados = await criarBalao(tipo, relato, tema);
              if (vivo && !m.hasImage(nome)) m.addImage(nome, dados, { pixelRatio: 2 });
            }),
          ),
        );
        if (!vivo) return;
        instalarVista3d(m, { tema: tema === 1 ? "claro" : "escuro", texto: TEXTO[tema], fundo: FUNDO[tema] });
        m.addSource("rota", { type: "geojson", data: vazio });
        m.addLayer({ id: "rota-borda", type: "line", source: "rota", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": FUNDO[tema], "line-width": 11 } });
        m.addLayer({ id: "rota-linha", type: "line", source: "rota", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": MARCA[tema], "line-width": 6 } });
        m.addSource("ocorrencias", { type: "geojson", data: vazio, cluster: true, clusterRadius: 44, clusterMaxZoom: ZOOM_MAXIMO_AGRUPAR });
        m.addLayer({
          id: "grupos",
          type: "circle",
          source: "ocorrencias",
          filter: ["has", "point_count"],
          paint: { "circle-color": TEXTO[tema], "circle-radius": ["step", ["get", "point_count"], 17, 5, 21, 15, 26], "circle-stroke-width": 3, "circle-stroke-color": FUNDO[tema] },
        });
        m.addLayer({
          id: "grupos-numero",
          type: "symbol",
          source: "ocorrencias",
          filter: ["has", "point_count"],
          layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Regular"], "text-size": 14, "text-allow-overlap": true },
          paint: { "text-color": FUNDO[tema] },
        });
        m.addLayer({
          id: "selecionado",
          type: "circle",
          source: "ocorrencias",
          filter: ["==", ["get", "id"], ""],
          paint: { "circle-radius": 30, "circle-color": MARCA[tema], "circle-opacity": 0.16, "circle-stroke-color": MARCA[tema], "circle-stroke-width": 2, "circle-translate": [0, -24], "circle-translate-anchor": "viewport" },
        });
        m.addLayer({
          id: "pontos",
          type: "symbol",
          source: "ocorrencias",
          filter: ["!", ["has", "point_count"]],
          // A ponta da gota fica 2 px acima da borda da imagem: o offset leva a ponta exatamente ao ponto da ocorrência.
          layout: { "icon-image": ["get", "icone"], "icon-anchor": "bottom", "icon-offset": [0, 2], "icon-allow-overlap": true },
        });
        mostrarVista3d(m, em3d.current);
        instalarHexagonos(m, { tinta: TEXTO[tema], fundo: FUNDO[tema] }, () => eventosAgora.current);
        // Só gesto da pessoa conta (originalEvent): o movimento da própria câmera do guia não solta o guia.
        m.on("dragstart", (e: { originalEvent?: unknown }) => {
          if (e.originalEvent) aoSoltarGuia.current?.();
        });
        m.on("moveend", () => {
          if (!escolhendoAgora.current) return;
          const c = m.getCenter();
          aoCentrar.current?.([c.lat, c.lng]);
        });
        m.on("click", "grupos", async (e: MapMouseEvent & { features?: MapGeoJSONFeature[] }) => {
          const f = e.features?.[0];
          const id = f?.properties?.cluster_id;
          if (f && typeof id === "number" && f.geometry.type === "Point") {
            const fonte = m.getSource("ocorrencias") as GeoJSONSource;
            const centro = f.geometry.coordinates as [number, number];
            const zoom = await fonte.getClusterExpansionZoom(id);
            if (grupoAbreComoLista(zoom, ZOOM_MAXIMO_AGRUPAR)) {
              const ids = idsUnicos(await fonte.getClusterLeaves(id, 50, 0));
              abrirListaDoGrupo(m, centro, eventosAgora.current.filter((x) => ids.includes(x.id)), (x) => aoSelecionar.current(x));
            } else {
              m.easeTo({ center: centro, zoom: zoom + 0.3 });
            }
          }
        });
        m.on("click", "pontos", (e: MapMouseEvent & { features?: MapGeoJSONFeature[] }) => {
          // Balões encostados (mesmo ponto, zoom de bairro): o toque pega todos e abre a lista, para nenhum ficar escondido.
          const ids = idsUnicos(e.features ?? []);
          if (ids.length > 1) abrirListaDoGrupo(m, [e.lngLat.lng, e.lngLat.lat], eventosAgora.current.filter((x) => ids.includes(x.id)), (x) => aoSelecionar.current(x));
          else if (ids.length === 1) aoSelecionar.current(ids[0]);
        });
        m.on("click", (e: MapMouseEvent) => {
          if (escolhendoAgora.current) return;
          if (m.queryRenderedFeatures(e.point, { layers: ["pontos", "grupos"] }).length === 0) aoSelecionar.current(null);
        });
        for (const camada of ["grupos", "pontos"]) {
          m.on("mouseenter", camada, () => (m.getCanvas().style.cursor = "pointer"));
          m.on("mouseleave", camada, () => (m.getCanvas().style.cursor = ""));
        }
        setPronto(true);
      } catch {
        if (vivo) aoErro.current();
      }
    });
    return () => {
      vivo = false;
      const centro = m.getCenter();
      camera.current = { center: [centro.lng, centro.lat], zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing() };
      setPronto(false);
      m.remove();
      mapa.current = null;
    };
  }, [temaDoApp]);

  useEffect(() => {
    if (!pronto || !mapa.current) return;
    (mapa.current.getSource("ocorrencias") as GeoJSONSource | undefined)?.setData(eventosParaPontos(eventos) as never);
    if (vista === "hexagonos") atualizarHexagonos(mapa.current, eventos);
  }, [eventos, pronto, vista]);

  useEffect(() => {
    if (!pronto || !mapa.current) return;
    mostrarHexagonos(mapa.current, vista === "hexagonos", CAMADAS_MARCADORES, eventosAgora.current);
  }, [vista, pronto]);

  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    // Estilo recarregando: o MapLibre lança "Style is not done loading"; tenta de novo quando o mapa terminar de carregar.
    const aplicar = () => {
      try {
        m.setFilter("selecionado", ["==", ["get", "id"], selecionadoId ?? ""]);
      } catch {
        m.once("idle", aplicar);
      }
    };
    aplicar();
    const e = selecionadoId ? eventosAgora.current.find((x) => x.id === selecionadoId) : null;
    if (!e) return;
    // O cartão da ocorrência sobe por cima do mapa: se o balão ficar atrás dele, o mapa desliza para mostrá-lo.
    requestAnimationFrame(() => {
      if (m.isMoving()) return; // "Ver no mapa" já está levando o mapa até lá
      const tela = m.getContainer().getBoundingClientRect();
      const painel = document.querySelector(".cel-painel-mapa")?.getBoundingClientRect();
      if (!painel) return;
      const livreAte = painel.top - tela.top - 24;
      const ponto = m.project([e.lng, e.lat]);
      if (ponto.y > livreAte || ponto.y < 140 || ponto.x < 24 || ponto.x > tela.width - 24) {
        m.easeTo({ center: [e.lng, e.lat], offset: [0, -(tela.bottom - painel.top) / 2 + 20], duration: 500 });
      }
    });
  }, [selecionadoId, pronto]);

  // Ao abrir o modo "escolher local", já informa o centro para a rua aparecer antes de a pessoa mexer no mapa.
  useEffect(() => {
    if (!escolhendo || !pronto || !mapa.current) return;
    const c = mapa.current.getCenter();
    aoCentrar.current?.([c.lat, c.lng]);
  }, [escolhendo, pronto]);

  const guiaAtivo = guia !== null;
  const guiaAtivoAgora = useRef(guiaAtivo);
  useEffect(() => {
    guiaAtivoAgora.current = guiaAtivo;
  });

  // Vista 3D: liga o relevo e libera os gestos de inclinar (dois dedos) e girar; ao desligar, volta para cima e trava de novo.
  // O mapa de cima também vale ao escolher o local do reporte (o alfinete precisa ser preciso).
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    const ligado = vista3d && !escolhendo;
    mostrarVista3d(m, vista3d);
    if (vista3d) {
      m.dragRotate.enable();
      m.touchPitch.enable();
      m.touchZoomRotate.enableRotation();
    } else {
      m.dragRotate.disable();
      m.touchPitch.disable();
      m.touchZoomRotate.disableRotation();
    }
    if (guiaAtivoAgora.current) return; // o guia manda na câmera
    const pitch = ligado ? PITCH_3D : 0;
    const bearing = ligado ? BEARING_3D : 0;
    if (m.getPitch() !== pitch || m.getBearing() !== bearing) m.easeTo({ pitch, bearing, duration: 800 });
  }, [vista3d, escolhendo, pronto]);

  // Com rota, os prédios ficam translúcidos para não esconder a linha.
  const temRota = rota !== null;
  useEffect(() => {
    if (pronto && mapa.current) clarearPredios(mapa.current, temRota);
  }, [temRota, pronto]);

  // Câmera do guia: centro na pessoa (um pouco abaixo do meio da tela, para ver mais da frente), rumo e inclinação.

  const guiaPosicao = guia?.posicao;
  const guiaRumo = guia?.rumo ?? null;
  const guiaSeguindo = guia?.seguindo ?? false;
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    if (!guiaAtivo) {
      // Saiu do guia: volta à vista de antes (de cima, ou inclinada se o 3D está ligado).
      const pitch = em3d.current ? PITCH_3D : 0;
      const bearing = em3d.current ? BEARING_3D : 0;
      if (m.getPitch() !== pitch || m.getBearing() !== bearing) m.easeTo({ pitch, bearing, duration: 700 });
      return;
    }
    if (!guiaSeguindo || !guiaPosicao) return;
    const altura = m.getContainer().getBoundingClientRect().height;
    m.easeTo({
      center: [guiaPosicao[1], guiaPosicao[0]],
      zoom: ZOOM_GUIA,
      pitch: PITCH_GUIA,
      ...(guiaRumo !== null ? { bearing: guiaRumo } : {}),
      offset: [0, altura * 0.22],
      duration: 900,
      easing: (t) => t,
    });
  }, [pronto, guiaAtivo, guiaSeguindo, guiaPosicao, guiaRumo]);

  useEffect(() => {
    if (!pronto || !mapa.current || !voo || vooFeito.current === voo.chave) return;
    vooFeito.current = voo.chave;
    mapa.current.flyTo(
      voo.cascata
        ? { center: [voo.lng, voo.lat], zoom: voo.zoom ?? 15, speed: 1.1, curve: 1.7, maxDuration: 2600 }
        : { center: [voo.lng, voo.lat], zoom: voo.zoom ?? 15, speed: 1.6, curve: 1.2, maxDuration: 1600 },
    );
  }, [voo, pronto]);

  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    (m.getSource("rota") as GeoJSONSource | undefined)?.setData((rota ? caminhoParaLinha(rota.caminho) : vazio) as never);
    if (!rota || rota.caminho.length < 2) return;

    // Início (bolinha) e fim (alfinete) da rota.
    const inicio = document.createElement("div");
    inicio.className = "cel-rota-inicio";
    inicioDaRota.current = inicio;
    const fim = document.createElement("div");
    fim.className = "cel-rota-fim";
    fim.innerHTML =
      '<svg viewBox="0 0 36 44" width="30" height="37" aria-hidden="true"><path d="M18 2C9.2 2 2.5 8.7 2.5 17.2 2.5 28 18 42 18 42S33.5 28 33.5 17.2C33.5 8.7 26.8 2 18 2z" fill="var(--cor-marca)" stroke="var(--cor-fundo)" stroke-width="2.5"/><circle cx="18" cy="17" r="5.5" fill="var(--cor-sobre-marca)"/></svg>';
    const primeiro = rota.caminho[0];
    const ultimo = rota.caminho[rota.caminho.length - 1];
    const marcas = [
      new maplibregl.Marker({ element: inicio, ...SEMPRE_VISIVEL }).setLngLat([primeiro[1], primeiro[0]]).addTo(m),
      new maplibregl.Marker({ element: fim, anchor: "bottom", ...SEMPRE_VISIVEL }).setLngLat([ultimo[1], ultimo[0]]).addTo(m),
    ];

    // Enquadra a rota na parte do mapa que sobra acima da folha "Como chegar".
    // A folha muda de altura (resultado chegando, recolher/abrir, teclado, barra do navegador):
    // a cada mudança o trajeto é enquadrado de novo, para nunca ficar escondido atrás dela.
    const lats = rota.caminho.map((p) => p[0]);
    const lngs = rota.caminho.map((p) => p[1]);
    const limites: [[number, number], [number, number]] = [
      [Math.min(...lngs), Math.min(...lats)],
      [Math.max(...lngs), Math.max(...lats)],
    ];
    const enquadrar = (duracao: number) => {
      if (guiaAtivoAgora.current) return; // rota nova no meio do guia (desvio): a câmera do guia segue a pessoa, não enquadra o trajeto
      const tela = m.getContainer().getBoundingClientRect();
      if (tela.height === 0) return; // aba do Feed aberta: o mapa está escondido
      const folha = document.querySelector(".cel-folha--rota")?.getBoundingClientRect();
      const coberto = folha ? Math.max(0, tela.bottom - folha.top) : 0;
      const margem = 28;
      // Nunca deixa menos de 120 px de mapa livre (senão o MapLibre ignora o enquadramento).
      const bottom = Math.min(coberto + margem, Math.max(margem, tela.height - 120 - margem));
      const top = margem + 8;
      const lados = Math.min(margem, tela.width / 8);
      m.fitBounds(limites, { padding: { top, bottom, left: lados, right: lados }, maxZoom: 16, duration: duracao });
    };
    // Mapa refeito (troca de tema) com a mesma rota: a câmera guardada já mostra o que a pessoa via.
    if (rotaEnquadrada.current !== rota) {
      rotaEnquadrada.current = rota;
      enquadrar(800);
    }

    let quadro = 0;
    let medidaAntes = "";
    const observador = new ResizeObserver(() => {
      const folha = document.querySelector(".cel-folha--rota")?.getBoundingClientRect();
      const tela = m.getContainer().getBoundingClientRect();
      const medida = `${Math.round(folha?.height ?? 0)}:${Math.round(tela.width)}x${Math.round(tela.height)}`;
      if (medida === medidaAntes) return;
      const primeira = medidaAntes === "";
      medidaAntes = medida;
      if (primeira) return; // a primeira leitura é a altura que já foi usada acima
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(() => enquadrar(350));
    });
    const folhaEl = document.querySelector(".cel-folha--rota");
    if (folhaEl) observador.observe(folhaEl);
    observador.observe(m.getContainer());
    return () => {
      observador.disconnect();
      cancelAnimationFrame(quadro);
      for (const marca of marcas) marca.remove();
      inicioDaRota.current = null;
    };
  }, [rota, pronto]);

  // A linha encolhe conforme a pessoa avança. Fica separada do efeito acima de propósito: ele enquadra a câmera
  // e recria os marcadores, o que não pode acontecer a cada posição do GPS. Roda depois dele, então o trecho prevalece.
  useEffect(() => {
    const m = mapa.current;
    if (!pronto || !m) return;
    const caminho = trecho ?? rota?.caminho;
    (m.getSource("rota") as GeoJSONSource | undefined)?.setData((caminho ? caminhoParaLinha(caminho) : vazio) as never);
    if (inicioDaRota.current) inicioDaRota.current.style.display = trecho ? "none" : "";
  }, [trecho, rota, pronto]);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto || !usuario) return;
    const el = document.createElement("div");
    el.className = "cel-voce";
    const marca = new maplibregl.Marker({ element: el, ...SEMPRE_VISIVEL }).setLngLat([usuario[1], usuario[0]]).addTo(m);
    return () => {
      marca.remove();
    };
  }, [usuario, pronto]);

  return (
    <div className="cel-mapa" role="region" aria-label="Mapa do estado do Rio de Janeiro com as ocorrências. A lista completa e acessível está na aba Feed.">
      <div ref={caixa} className="cel-mapa__tela" />
      {escolhendo && (
        <div className="cel-mapa__alfinete" aria-hidden="true">
          <svg viewBox="0 0 36 44" width="40" height="48">
            <path d="M18 2C9.2 2 2.5 8.7 2.5 17.2 2.5 28 18 42 18 42S33.5 28 33.5 17.2C33.5 8.7 26.8 2 18 2z" fill="var(--cor-marca)" stroke="var(--cor-fundo)" strokeWidth="2" />
            <circle cx="18" cy="17" r="5.5" fill="var(--cor-sobre-marca)" />
          </svg>
        </div>
      )}
    </div>
  );
}
