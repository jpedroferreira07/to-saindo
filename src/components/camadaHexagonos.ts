import type { GeoJSONSource, Map as MapaGL, MapGeoJSONFeature, MapMouseEvent } from "maplibre-gl";
import type { Evento } from "@/lib/eventos";
import { hexagonosDe, ladoDoHexagono } from "@/lib/hexagonos";

/**
 * Camada "Hexágonos" dos dois mapas: a mesma lista de ocorrências que vira balões, contada em hexágonos.
 * Cor única e neutra (a do texto do tema), mais opaca onde há mais ocorrências: diz "quantas", nunca "perigoso".
 * Tocar num hexágono aproxima o mapa até ele (zoom em cascata: estado, cidade, bairro, rua).
 */
const CAMADAS = ["hex-fundo", "hex-borda", "hex-numero"] as const;

export interface CoresHexagono {
  /** Cor do texto do tema: o hexágono é um véu dessa cor. */
  tinta: string;
  /** Cor do fundo do tema: contorno do número para ler sobre o mapa. */
  fundo: string;
}

export function instalarHexagonos(m: MapaGL, cores: CoresHexagono, pegarEventos: () => readonly Evento[]): void {
  m.addSource("hexagonos", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  const oculto = { visibility: "none" as const };
  m.addLayer({
    id: "hex-fundo",
    type: "fill",
    source: "hexagonos",
    layout: oculto,
    paint: { "fill-color": cores.tinta, "fill-opacity": ["+", 0.1, ["*", 0.45, ["get", "peso"]]] },
  });
  m.addLayer({ id: "hex-borda", type: "line", source: "hexagonos", layout: oculto, paint: { "line-color": cores.tinta, "line-opacity": 0.55, "line-width": 1.2 } });
  m.addLayer({
    id: "hex-numero",
    type: "symbol",
    source: "hexagonos",
    layout: { ...oculto, "text-field": ["to-string", ["get", "n"]], "text-font": ["Noto Sans Regular"], "text-size": 14, "text-allow-overlap": false },
    paint: { "text-color": cores.tinta, "text-halo-color": cores.fundo, "text-halo-width": 2 },
  });

  // A grade muda de tamanho com o zoom: só recalcula quando o lado do hexágono muda.
  let ultimoLado = 0;
  m.on("zoomend", () => {
    if (!hexagonosLigados(m) || ladoDoHexagono(m.getZoom()) === ultimoLado) return;
    ultimoLado = atualizarHexagonos(m, pegarEventos());
  });
  m.on("click", "hex-fundo", (e: MapMouseEvent & { features?: MapGeoJSONFeature[] }) => {
    const centro = e.features?.[0]?.properties?.centro;
    // O GeoJSON do MapLibre devolve arrays de propriedades como texto JSON.
    const alvo = typeof centro === "string" ? (JSON.parse(centro) as [number, number]) : null;
    if (alvo) m.easeTo({ center: alvo, zoom: Math.min(m.getZoom() + 2, 16), duration: 700 });
  });
  m.on("mouseenter", "hex-fundo", () => (m.getCanvas().style.cursor = "pointer"));
  m.on("mouseleave", "hex-fundo", () => (m.getCanvas().style.cursor = ""));
}

function hexagonosLigados(m: MapaGL): boolean {
  return m.getLayer("hex-fundo") !== undefined && m.getLayoutProperty("hex-fundo", "visibility") === "visible";
}

/** Recalcula a grade para o zoom atual. Devolve o lado usado (metros). */
export function atualizarHexagonos(m: MapaGL, eventos: readonly Evento[]): number {
  const lado = ladoDoHexagono(m.getZoom());
  (m.getSource("hexagonos") as GeoJSONSource | undefined)?.setData(hexagonosDe(eventos, lado) as never);
  return lado;
}

/** Alterna entre hexágonos e balões: as camadas dos balões de cada mapa vêm em `camadasDosMarcadores`. */
export function mostrarHexagonos(m: MapaGL, ligado: boolean, camadasDosMarcadores: readonly string[], eventos: readonly Evento[]): void {
  if (!m.getLayer("hex-fundo")) return;
  if (ligado) atualizarHexagonos(m, eventos);
  for (const c of CAMADAS) m.setLayoutProperty(c, "visibility", ligado ? "visible" : "none");
  for (const c of camadasDosMarcadores) if (m.getLayer(c)) m.setLayoutProperty(c, "visibility", ligado ? "none" : "visible");
}
