"use client";

import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, LngLatBoundsLike, Map as MapaGL, Marker, MapMouseEvent, MapGeoJSONFeature } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

// O bundler reescreve o caminho do worker; aponta para a cópia estática em public/maplibre (versão 6.20.0).
maplibregl.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
import { BEARING_3D, PITCH_3D, PITCH_MAXIMO, SEMPRE_VISIVEL, clarearPredios, erroSoDaVista3d, instalarVista3d, mostrarVista3d } from "./vista3d";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { ESTADO_BOUNDS, RIO_CENTRO, type LatLng } from "@/lib/geo";
import { svgDoIcone } from "@/lib/icones-dados";
import { ZOOM_MAXIMO_AGRUPAR, caminhoParaLinha, eventosParaPontos, grupoAbreComoLista, pontoNoCaminho, rumoEntre } from "@/lib/mapa-dados";
import { abrirListaDoGrupo, idsUnicos } from "./listaDoGrupo";
import type { Evento } from "@/lib/eventos";
import type { ModoId } from "@/lib/modos";
import type { Rota } from "@/lib/api";
import { aplicarEstiloDoMapa } from "@/lib/mapa-estilo";
import type { Tema } from "@/lib/tema";
import { LISTA_TIPOS, categoriaDo, type Categoria, type EventoTipo } from "@/lib/tipos";

// "liberty" é o estilo que o mapa-estilo.ts sabe recolorir com os tokens do tema (água e parque neutros, sem comércio).
const ESTILO = "https://tiles.openfreemap.org/styles/liberty";

/** Cores do tema atual lidas dos tokens (CSS), porque o canvas e o MapLibre não entendem var(). */
interface CoresDoMapa {
  marca: string;
  fundo: string;
  texto: string;
  sobreCategoria: string;
  sobreMarca: string;
  categoria: Record<Categoria, string>;
}
function lerCores(): CoresDoMapa {
  const css = getComputedStyle(document.documentElement);
  const v = (nome: string) => css.getPropertyValue(nome).trim();
  return {
    marca: v("--cor-marca"),
    fundo: v("--cor-fundo"),
    texto: v("--cor-texto"),
    sobreCategoria: v("--cor-sobre-categoria"),
    sobreMarca: v("--cor-sobre-marca"),
    categoria: { seguranca: v("--cat-seguranca"), mobilidade: v("--cat-mobilidade"), clima: v("--cat-clima"), zeladoria: v("--cat-zeladoria"), geral: v("--cat-geral") },
  };
}
/** Tempo de uma volta do veículo pela rota, por meio. */
const VOLTA_MS: Record<ModoId, number> = { carro: 7000, moto: 6000, bike: 12000, onibus: 9000, metro: 6000, vlt: 10000, trem: 8000, barca: 11000 };

export interface MapaHandle {
  /** Centro do mapa agora (o alfinete do reporte fica nele). */
  centro: () => { lat: number; lng: number } | null;
}
export interface VooPara {
  lat: number;
  lng: number;
  zoom?: number;
  /** Quando há, o mapa enquadra esta área (sudoeste e nordeste, em [lng, lat]) em vez de voar para um ponto. */
  limites?: [[number, number], [number, number]];
  /** Muda a cada pedido, para voar de novo mesmo para o mesmo lugar. */
  chave: number;
}

interface Props {
  eventos: readonly Evento[];
  selecionadoId: string | null;
  onSelecionar: (id: string | null) => void;
  voarPara: VooPara | null;
  rota: Rota | null;
  /** O que falta da rota (da posição da pessoa ao destino). Quando vem, a linha mostra só ele. */
  trecho?: readonly LatLng[] | null;
  modo: ModoId;
  escolhendoLocal: boolean;
  vista3d: boolean;
  visivel: boolean;
  usuario: LatLng | null;
  /** Tema atual: o mapa se refaz com as cores dele quando muda. */
  tema: Tema;
  onErro: () => void;
  ref?: Ref<MapaHandle>;
}

const vazio = { type: "FeatureCollection" as const, features: [] };

/** Balão do mapa: gota escura com contorno da cor da categoria (tracejado quando é relato) e o ícone do tipo. */
async function criarBalao(tipo: EventoTipo, relato: boolean, c: CoresDoMapa): Promise<ImageData> {
  const cor = c.categoria[categoriaDo(tipo)];
  const escala = 2;
  const L = 48;
  const A = 60;
  const tela = document.createElement("canvas");
  tela.width = L * escala;
  tela.height = A * escala;
  const ctx = tela.getContext("2d");
  if (!ctx) throw new Error("Canvas indisponível");
  ctx.scale(escala, escala);
  ctx.beginPath();
  ctx.moveTo(24, 58);
  ctx.lineTo(13.7, 38);
  ctx.arc(24, 22, 19, 2.14, 1.0 + Math.PI * 2, false);
  ctx.closePath();
  // Identidade: gota na cor da categoria, borda de 2 px na cor do fundo; relato (não confirmado) com a borda tracejada.
  ctx.fillStyle = cor;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = c.fundo;
  ctx.setLineDash(relato ? [5, 4] : []);
  ctx.stroke();
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgDoIcone(tipo, c.sobreCategoria, 48))}`;
  await img.decode();
  ctx.drawImage(img, 12, 10, 24, 24);
  return ctx.getImageData(0, 0, tela.width, tela.height);
}

function elementoDoVeiculo(modo: ModoId, corIcone: string): HTMLElement {
  const el = document.createElement("div");
  el.className = "veiculo-mapa";
  el.innerHTML = svgDoIcone(modo, corIcone, 28); // constante do código, nunca entrada do usuário
  return el;
}

function elementoDoPonto(letra: string): HTMLElement {
  const el = document.createElement("div");
  el.className = "ponto-rota";
  el.textContent = letra;
  return el;
}

/** Mapa do Rio (MapLibre + OpenFreeMap), limitado ao estado, com prédios em 3D. */
export function MapaRio({ eventos, selecionadoId, onSelecionar, voarPara, rota, trecho = null, modo, escolhendoLocal, vista3d, visivel, usuario, tema, onErro, ref }: Props) {
  const caixa = useRef<HTMLDivElement>(null);
  const mapa = useRef<MapaGL | null>(null);
  const [pronto, setPronto] = useState(false);
  // O mapa só aparece depois de desenhar o primeiro quadro já com as cores do tema (senão o estilo claro de fábrica pisca na tela).
  const [revelado, setRevelado] = useState(false);
  // Valores que os ouvintes do mapa precisam ler sempre atualizados, sem recriar o mapa.
  const aoSelecionar = useRef(onSelecionar);
  const aoErro = useRef(onErro);
  const cores = useRef<CoresDoMapa | null>(null);
  // Câmera do mapa anterior: trocar o tema refaz o mapa, e a pessoa não pode perder o lugar, o zoom e a inclinação.
  const vista = useRef<{ center: [number, number]; zoom: number; pitch: number; bearing: number } | null>(null);
  const em3d = useRef(vista3d);
  const escolhendo = useRef(escolhendoLocal);
  const rumoDaRota = useRef(0);
  // Ponto A da rota: some quando a linha passa a começar na pessoa.
  const pontoA = useRef<HTMLElement | null>(null);
  const eventosAgora = useRef(eventos);
  useEffect(() => {
    eventosAgora.current = eventos;
    aoSelecionar.current = onSelecionar;
    aoErro.current = onErro;
    em3d.current = vista3d;
    escolhendo.current = escolhendoLocal;
  });

  useImperativeHandle(ref, () => ({
    centro: () => {
      const c = mapa.current?.getCenter();
      return c ? { lat: c.lat, lng: c.lng } : null;
    },
  }));

  /* Criação do mapa (uma vez). */
  useEffect(() => {
    if (!caixa.current) return;
    let vivo = true;
    let espera = 0;
    const c = lerCores();
    cores.current = c;
    const m = new maplibregl.Map({
      container: caixa.current,
      style: ESTILO,
      center: vista.current?.center ?? [RIO_CENTRO[1], RIO_CENTRO[0]],
      zoom: vista.current?.zoom ?? 11.2,
      minZoom: 9.5,
      maxZoom: 18,
      maxPitch: PITCH_MAXIMO,
      pitch: vista.current?.pitch ?? (em3d.current ? PITCH_3D : 0),
      bearing: vista.current?.bearing ?? (em3d.current ? BEARING_3D : 0),
      maxBounds: ESTADO_BOUNDS as unknown as LngLatBoundsLike,
      attributionControl: { compact: true },
      // Telas de alta densidade desenham 4x mais pontos; limitar em 1,5 mantém o mapa nítido e bem mais fluido.
      pixelRatio: Math.min(window.devicePixelRatio || 1, 1.5),
    });
    m.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-right");

    m.on("error", (e: unknown) => {
      if (vivo && !m.loaded() && !erroSoDaVista3d(e)) aoErro.current();
    });

    m.on("load", async () => {
      try {
        aplicarEstiloDoMapa(m);
        // Ícones dos balões: um por tipo, firme ou tracejado (relato).
        await Promise.all(
          LISTA_TIPOS.flatMap((tipo) =>
            [false, true].map(async (relato) => {
              const dados = await criarBalao(tipo, relato, c);
              if (vivo && !m.hasImage(`pin-${tipo}-${relato ? "r" : "f"}`)) m.addImage(`pin-${tipo}-${relato ? "r" : "f"}`, dados, { pixelRatio: 2 });
            }),
          ),
        );
        if (!vivo) return;

        // Prédios, relevo dos morros, céu e pontos marcantes: nascem desligados e o efeito de `vista3d` os liga.
        instalarVista3d(m, { tema, texto: c.texto, fundo: c.fundo });

        m.addSource("rota", { type: "geojson", data: vazio });
        m.addLayer({ id: "rota-borda", type: "line", source: "rota", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.fundo, "line-width": 10 } });
        m.addLayer({ id: "rota-linha", type: "line", source: "rota", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": c.marca, "line-width": 6 } });

        m.addSource("ocorrencias", { type: "geojson", data: vazio, cluster: true, clusterRadius: 46, clusterMaxZoom: ZOOM_MAXIMO_AGRUPAR });
        m.addLayer({
          id: "grupos",
          type: "circle",
          source: "ocorrencias",
          filter: ["has", "point_count"],
          paint: { "circle-color": c.texto, "circle-radius": ["step", ["get", "point_count"], 17, 5, 21, 15, 26], "circle-stroke-width": 3, "circle-stroke-color": c.fundo },
        });
        m.addLayer({
          id: "grupos-numero",
          type: "symbol",
          source: "ocorrencias",
          filter: ["has", "point_count"],
          layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Regular"], "text-size": 14, "text-allow-overlap": true },
          paint: { "text-color": c.fundo },
        });
        m.addLayer({
          id: "pontos",
          type: "symbol",
          source: "ocorrencias",
          filter: ["!", ["has", "point_count"]],
          layout: { "icon-image": ["get", "icone"], "icon-anchor": "bottom", "icon-allow-overlap": true },
        });
        m.addLayer({
          id: "selecionado",
          type: "circle",
          source: "ocorrencias",
          filter: ["==", ["get", "id"], ""],
          paint: { "circle-radius": 27, "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": c.marca, "circle-stroke-width": 3, "circle-translate": [0, -36], "circle-translate-anchor": "viewport" },
        });

        mostrarVista3d(m, em3d.current);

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
          // Balões encostados (mesmo ponto, zoom de bairro): o clique pega todos e abre a lista, para nenhum ficar escondido.
          const ids = idsUnicos(e.features ?? []);
          if (ids.length > 1) abrirListaDoGrupo(m, [e.lngLat.lng, e.lngLat.lat], eventosAgora.current.filter((x) => ids.includes(x.id)), (x) => aoSelecionar.current(x));
          else if (ids.length === 1) aoSelecionar.current(ids[0]);
        });
        m.on("click", (e: MapMouseEvent) => {
          if (escolhendo.current) return;
          const tocou = m.queryRenderedFeatures(e.point, { layers: ["pontos", "grupos"] });
          if (tocou.length === 0) aoSelecionar.current(null);
        });
        for (const camada of ["grupos", "pontos"]) {
          m.on("mouseenter", camada, () => (m.getCanvas().style.cursor = "pointer"));
          m.on("mouseleave", camada, () => (m.getCanvas().style.cursor = ""));
        }
        // Reaplica as cores com todas as camadas no lugar e só mostra o mapa depois do primeiro quadro desenhado com elas (ou, no máximo, em 1,5 s).
        aplicarEstiloDoMapa(m);
        const mostrar = () => {
          if (vivo) setRevelado(true);
        };
        m.once("render", () => requestAnimationFrame(() => requestAnimationFrame(mostrar)));
        m.triggerRepaint();
        espera = window.setTimeout(mostrar, 1500);
        // Só agora o mapa vale para os outros efeitos: com o tema trocado o mapa novo ainda não carregou, e mexer nele antes dá "Style is not done loading".
        mapa.current = m;
        setPronto(true);
      } catch {
        if (vivo) aoErro.current();
      }
    });

    return () => {
      vivo = false;
      window.clearTimeout(espera);
      setRevelado(false);
      const centro = m.getCenter();
      vista.current = { center: [centro.lng, centro.lat], zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing() };
      setPronto(false);
      m.remove();
      mapa.current = null;
    };
  }, [tema]);

  /* Dados: balões. */
  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto) return;
    (m.getSource("ocorrencias") as GeoJSONSource | undefined)?.setData(eventosParaPontos(eventos) as never);
  }, [eventos, pronto]);

  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto) return;
    // Se o estilo está recarregando (a tela reaparece e recria o mapa), o MapLibre lança "Style is not done loading":
    // sem este tratamento o erro derruba a tela inteira. Tenta de novo quando o mapa terminar de carregar.
    const aplicar = () => {
      try {
        m.setFilter("selecionado", ["==", ["get", "id"], selecionadoId ?? ""]);
      } catch {
        m.once("idle", aplicar);
      }
    };
    aplicar();
  }, [selecionadoId, pronto]);

  /* Vista 3D ligada e desligada. */
  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto) return;
    try {
      mostrarVista3d(m, vista3d);
    } catch {
      // Estilo recarregando: a visibilidade correta é aplicada na criação das camadas (camadas3d, linha ~254).
    }
    const pitch = vista3d ? PITCH_3D : 0;
    const bearing = vista3d ? BEARING_3D : 0;
    // Já na inclinação certa (abertura do mapa): não anima à toa, para não somar uma segunda animação.
    if (!escolhendoLocal && (m.getPitch() !== pitch || m.getBearing() !== bearing)) m.easeTo({ pitch, bearing, duration: 900 });
  }, [vista3d, pronto, escolhendoLocal]);

  /* Escolher o local do reporte: mapa de cima, sem inclinação, para o alfinete ser preciso. */
  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto) return;
    const pitch = escolhendoLocal ? 0 : em3d.current ? PITCH_3D : 0;
    const bearing = escolhendoLocal ? 0 : em3d.current ? BEARING_3D : 0;
    if (m.getPitch() !== pitch || m.getBearing() !== bearing) m.easeTo({ pitch, bearing, duration: escolhendoLocal ? 500 : 700 });
  }, [escolhendoLocal, pronto]);

  /* Voar até um lugar. Fica depois dos efeitos de inclinação: na abertura do mapa o voo não pode ser cancelado por eles. */
  const vooAplicado = useRef(0);
  useEffect(() => {
    const m = mapa.current;
    // Com o mapa escondido (aba Feed) o voo espera: ele acontece sozinho quando a aba Mapa abre.
    if (!m || !pronto || !voarPara || !visivel || vooAplicado.current === voarPara.chave) return;
    vooAplicado.current = voarPara.chave;
    m.resize();
    // Sem `essential`: quem pede menos movimento no sistema chega direto ao lugar, sem o voo.
    const camera = {
      pitch: em3d.current && !escolhendo.current ? PITCH_3D : 0,
      bearing: em3d.current && !escolhendo.current ? BEARING_3D : 0,
    };
    if (voarPara.limites) {
      m.fitBounds(voarPara.limites as LngLatBoundsLike, { ...camera, padding: { top: 190, bottom: 140, left: 100, right: 100 }, maxZoom: voarPara.zoom ?? 16.5, duration: 1600 });
    } else {
      m.flyTo({ ...camera, center: [voarPara.lng, voarPara.lat], zoom: voarPara.zoom ?? 14, speed: 1.2 });
    }
  }, [voarPara, pronto, visivel]);

  /* Mapa escondido (aba Feed) volta com o tamanho certo. */
  useEffect(() => {
    if (visivel) mapa.current?.resize();
  }, [visivel]);

  /* Com rota, os prédios ficam translúcidos para não esconder a linha. */
  const temRota = rota !== null;
  useEffect(() => {
    if (pronto && mapa.current) clarearPredios(mapa.current, temRota);
  }, [temRota, pronto]);

  /* Rota desenhada, com A e B. */
  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto) return;
    const fonte = m.getSource("rota") as GeoJSONSource | undefined;
    if (!rota) {
      fonte?.setData(vazio as never);
      return;
    }
    fonte?.setData({ type: "Feature", properties: {}, geometry: caminhoParaLinha(rota.caminho) } as never);
    const a = rota.caminho[0];
    const b = rota.caminho[rota.caminho.length - 1];
    rumoDaRota.current = rumoEntre(a, b);
    const limites = new maplibregl.LngLatBounds();
    rota.caminho.forEach(([lat, lng]) => limites.extend([lng, lat]));
    // Enquadra a rota na parte do mapa que sobra ao lado do painel "Como chegar" (a altura dele muda: resultado, recolher, teclado).
    const enquadrar = (duracao: number) => {
      const tela = m.getContainer().getBoundingClientRect();
      if (tela.height === 0) return; // aba do Feed aberta: o mapa está escondido
      const painel = document.querySelector(".folha--rota")?.getBoundingClientRect();
      const margem = 36;
      const padding = { top: 150, bottom: 60, left: 50, right: 50 };
      if (painel) {
        // Painel largo (celular) cobre a parte de baixo; painel estreito (computador) cobre o lado esquerdo.
        if (painel.width >= tela.width * 0.6) padding.bottom = Math.min(Math.max(0, tela.bottom - painel.top) + margem, Math.max(margem, tela.height - 200 - margem));
        else padding.left = Math.min(Math.max(0, painel.right - tela.left) + margem, Math.max(50, tela.width - 200 - margem));
      }
      m.fitBounds(limites, {
        padding,
        maxZoom: 15,
        pitch: em3d.current ? PITCH_3D : 0,
        bearing: em3d.current ? rumoDaRota.current : 0,
        duration: duracao,
      });
    };
    enquadrar(1800);
    // Painel recolhe ou abre depois de a rota aparecer: enquadra de novo para o trajeto nunca ficar escondido atrás dele.
    let quadro = 0;
    let medidaAntes = "";
    const observador = new ResizeObserver(() => {
      const p = document.querySelector(".folha--rota")?.getBoundingClientRect();
      const medida = `${Math.round(p?.width ?? 0)}x${Math.round(p?.height ?? 0)}`;
      if (medida === medidaAntes) return;
      const primeira = medidaAntes === "";
      medidaAntes = medida;
      if (primeira) return; // a primeira leitura é a medida já usada acima
      cancelAnimationFrame(quadro);
      quadro = requestAnimationFrame(() => enquadrar(450));
    });
    const painelEl = document.querySelector(".folha--rota");
    if (painelEl) observador.observe(painelEl);
    pontoA.current = elementoDoPonto("A");
    const marcas: Marker[] = [
      new maplibregl.Marker({ element: pontoA.current, ...SEMPRE_VISIVEL }).setLngLat([a[1], a[0]]).addTo(m),
      new maplibregl.Marker({ element: elementoDoPonto("B"), ...SEMPRE_VISIVEL }).setLngLat([b[1], b[0]]).addTo(m),
    ];
    return () => {
      observador.disconnect();
      cancelAnimationFrame(quadro);
      marcas.forEach((x) => x.remove());
      pontoA.current = null;
    };
  }, [rota, pronto]);

  /* A linha encolhe conforme a pessoa avança. Efeito à parte: o de cima enquadra a câmera e recria A e B, e isso não pode
     acontecer a cada posição. Roda depois dele, então o trecho prevalece sobre a rota inteira. */
  useEffect(() => {
    const m = mapa.current;
    if (pontoA.current) pontoA.current.style.display = trecho ? "none" : "";
    if (!m || !pronto || !rota || !trecho) return;
    (m.getSource("rota") as GeoJSONSource | undefined)?.setData({ type: "Feature", properties: {}, geometry: caminhoParaLinha(trecho) } as never);
  }, [trecho, rota, pronto]);

  /* O veículo do meio escolhido anda pela rota, em loop. */
  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto || !rota) return;
    const marca = new maplibregl.Marker({ element: elementoDoVeiculo(modo, cores.current?.sobreMarca ?? "#0e1116"), pitchAlignment: "viewport", ...SEMPRE_VISIVEL });
    const inicio = performance.now();
    const volta = VOLTA_MS[modo];
    let quadro = 0;
    const passo = (t: number) => {
      const { ponto } = pontoNoCaminho(rota.caminho, ((t - inicio) % volta) / volta);
      marca.setLngLat([ponto[1], ponto[0]]);
      if (!marca.getElement().isConnected) marca.addTo(m);
      quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => {
      cancelAnimationFrame(quadro);
      marca.remove();
    };
  }, [rota, modo, pronto]);

  /* Minha localização. */
  useEffect(() => {
    const m = mapa.current;
    if (!m || !pronto || !usuario) return;
    const el = document.createElement("div");
    el.className = "ponto-usuario";
    const marca = new maplibregl.Marker({ element: el, ...SEMPRE_VISIVEL }).setLngLat([usuario[1], usuario[0]]).addTo(m);
    return () => {
      marca.remove();
    };
  }, [usuario, pronto]);

  return (
    <div className="mapa" role="region" aria-label="Mapa do estado do Rio de Janeiro com as ocorrências. A lista completa e acessível está na aba Feed.">
      {/* O estilo base do mapa nasce claro e só é recolorido no "load": a tela fica escondida até lá, para o mapa nunca piscar branco. */}
      <div ref={caixa} className={revelado ? "mapa__tela mapa__tela--pronta" : "mapa__tela"} />
      {rota && (modo === "metro" || modo === "barca") && <div key={modo} className={`mapa__clima mapa__clima--${modo}`} aria-hidden="true" />}
      {escolhendoLocal && (
        <div className="mapa__alfinete" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="44" height="44" strokeWidth="1.8" strokeLinejoin="round" style={{ fill: "var(--cor-marca)", stroke: "var(--cor-fundo)" }}>
            <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
            <circle cx="12" cy="10" r="2.4" fill="#fff" />
          </svg>
        </div>
      )}
    </div>
  );
}
