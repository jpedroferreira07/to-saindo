// Tô saindo · deixa o mapa base do OpenFreeMap com as cores do tokens.css
// Por quê: água azul e parque verde competiriam com Clima (azul) e Zeladoria (verde).
// Os balões das ocorrências devem ser os únicos elementos coloridos do mapa.
//
// Uso (depois de criar o mapa com o estilo "https://tiles.openfreemap.org/styles/liberty"):
//   map.on("load", () => aplicarEstiloDoMapa(map));
//   e chame de novo quando o tema (escuro/claro) mudar.

import type { Map as MapLibreMap } from "maplibre-gl";

const cor = (nome: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(nome).trim();

const VIA_PRINCIPAL = /motorway|trunk|primary/;
/** Zoom a partir do qual os contornos dos prédios aparecem (os tiles têm todos os prédios desde o 13). */
const PREDIO_ZOOM_MIN = 13;

export function aplicarEstiloDoMapa(map: MapLibreMap) {
  const c = {
    base: cor("--mapa-base"),
    agua: cor("--mapa-agua"),
    parque: cor("--mapa-parque"),
    rua: cor("--mapa-rua"),
    via: cor("--mapa-via-principal"),
    predio: cor("--mapa-predio"),
    contorno: cor("--mapa-predio-contorno"),
    rotulo: cor("--mapa-rotulo"),
  };

  for (const layer of map.getStyle().layers ?? []) {
    const id = layer.id;
    const fonte = "source-layer" in layer ? layer["source-layer"] : undefined;
    try {
      if (layer.type === "background") {
        map.setPaintProperty(id, "background-color", c.base);
      } else if (layer.type === "fill") {
        if (fonte === "water") map.setPaintProperty(id, "fill-color", c.agua);
        else if (fonte === "park" || fonte === "landcover") map.setPaintProperty(id, "fill-color", c.parque);
        else if (fonte === "building") {
          // Antes o prédio levava a cor do fundo e sumia. Agora tem tom e contorno próprios, e a camada
          // vale em todo zoom a partir do 13 (no estilo liberty ela parava no 14, onde só havia o 3D, escondido abaixo).
          map.setPaintProperty(id, "fill-color", c.predio);
          map.setPaintProperty(id, "fill-outline-color", c.contorno);
          map.setLayerZoomRange(id, PREDIO_ZOOM_MIN, 24);
        } else map.setPaintProperty(id, "fill-color", c.base);
      } else if (layer.type === "fill-extrusion") {
        // visão de cima, sem prédios 3D
        map.setLayoutProperty(id, "visibility", "none");
      } else if (layer.type === "line") {
        if (fonte === "waterway") map.setPaintProperty(id, "line-color", c.agua);
        else if (fonte === "transportation") map.setPaintProperty(id, "line-color", VIA_PRINCIPAL.test(id) ? c.via : c.rua);
        // contornos de parque e uso do solo (verdes no estilo original) ficam neutros; fronteiras discretas
        else if (fonte === "park" || fonte === "landcover" || fonte === "landuse") map.setPaintProperty(id, "line-color", c.parque);
        else if (fonte === "boundary") map.setPaintProperty(id, "line-color", c.rotulo);
        // pistas do aeroporto (Santos Dumont, Galeão) vinham pretas, parecendo um defeito no mapa
        else if (fonte === "aeroway") map.setPaintProperty(id, "line-color", c.rua);
      } else if (layer.type === "symbol") {
        if (fonte === "poi") {
          // sem ícones de comércio: os balões são os únicos ícones no mapa
          map.setLayoutProperty(id, "visibility", "none");
        } else {
          map.setPaintProperty(id, "text-color", c.rotulo);
          map.setPaintProperty(id, "text-halo-color", c.base);
        }
      }
    } catch {
      // camada sem essa propriedade: ignora e segue
    }
  }
}
