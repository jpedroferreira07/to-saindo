import type { Map as MapaGL } from "maplibre-gl";
import { marcosParaGeoJson } from "@/lib/marcos";

/**
 * Vista 3D dos dois mapas: prédios, relevo dos morros (elevação gratuita da AWS, formato Terrarium), sombreado, céu com
 * névoa na linha do horizonte, luz e rótulos dos pontos marcantes. Tudo nasce desligado em `instalarVista3d`;
 * `mostrarVista3d` liga e desliga. Falha ao carregar o relevo nunca derruba o mapa: ele segue plano.
 */
type Tema = "claro" | "escuro";
const EXAGERO_RELEVO = 1.5;

export interface OpcoesVista3d {
  tema: Tema;
  /** Três tons de prédio (baixo, médio, alto), do tema atual. */
  predios: readonly [string, string, string];
  /** Cor do texto e do fundo do tema, para os rótulos dos pontos marcantes. */
  texto: string;
  fundo: string;
  /** Camada antes da qual os prédios entram (os textos do mapa ficam por cima). */
  antesDe?: string;
}

const PALETA = {
  claro: {
    sombra: "#7d776b",
    luz: "#ffffff",
    realce: "#9d978a",
    ceu: "#c9d6e3",
    horizonte: "#e9e4da",
    nevoa: "#ece8df",
  },
  escuro: {
    sombra: "#05070a",
    luz: "#46526a",
    realce: "#1b212b",
    ceu: "#10151d",
    horizonte: "#252d3a",
    nevoa: "#161b24",
  },
} as const;

const CAMADAS_DO_RELEVO = ["relevo-sombra"] as const;
const CAMADAS_DOS_MARCOS = ["marcos-ponto", "marcos-nome"] as const;

export function instalarVista3d(m: MapaGL, o: OpcoesVista3d): void {
  const p = PALETA[o.tema];
  const oculto = { visibility: "none" as const };

  // Prédios (camada `building` do OpenMapTiles do OpenFreeMap).
  if (!m.getLayer("predios-3d")) {
    m.addLayer(
      {
        id: "predios-3d",
        type: "fill-extrusion",
        source: "openmaptiles",
        "source-layer": "building",
        minzoom: 12,
        layout: oculto,
        paint: {
          "fill-extrusion-color": ["interpolate", ["linear"], ["coalesce", ["get", "render_height"], 8], 0, o.predios[0], 60, o.predios[1], 200, o.predios[2]],
          "fill-extrusion-height": ["coalesce", ["get", "render_height"], 8],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": 0.9,
          // Paredes mais escuras embaixo e claras no alto: dá volume sem precisar de sombra projetada.
          "fill-extrusion-vertical-gradient": true,
        },
      },
      o.antesDe,
    );
  }

  // Relevo: o mesmo mosaico serve ao sombreado e ao terreno em 3D.
  m.addSource("relevo", {
    type: "raster-dem",
    tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
    encoding: "terrarium",
    tileSize: 256,
    maxzoom: 13,
    attribution: "Relevo: Mapzen, AWS Open Data",
  });
  // Sombreado por baixo das ruas e dos textos, por cima da água e do verde.
  const primeiraLinha = m.getStyle().layers.find((l: { type: string }) => l.type === "line")?.id;
  m.addLayer(
    {
      id: "relevo-sombra",
      type: "hillshade",
      source: "relevo",
      layout: oculto,
      paint: {
        "hillshade-shadow-color": p.sombra,
        "hillshade-highlight-color": p.luz,
        "hillshade-accent-color": p.realce,
        "hillshade-exaggeration": o.tema === "escuro" ? 0.85 : 0.6,
        "hillshade-illumination-direction": 315,
      },
    },
    primeiraLinha,
  );

  // Pontos marcantes: rótulo neutro com um pontinho, só no 3D.
  m.addSource("marcos", { type: "geojson", data: marcosParaGeoJson() as never });
  m.addLayer({ id: "marcos-ponto", type: "circle", source: "marcos", minzoom: 10.5, layout: oculto, paint: { "circle-radius": 3.5, "circle-color": o.texto, "circle-stroke-color": o.fundo, "circle-stroke-width": 1.5 } });
  m.addLayer({
    id: "marcos-nome",
    type: "symbol",
    source: "marcos",
    minzoom: 10.5,
    layout: { ...oculto, "text-field": ["get", "nome"], "text-font": ["Noto Sans Regular"], "text-size": 12, "text-anchor": "top", "text-offset": [0, 0.6], "text-optional": true },
    paint: { "text-color": o.texto, "text-halo-color": o.fundo, "text-halo-width": 1.8 },
  });

  // Céu e névoa só aparecem com o mapa inclinado; luz suave de cima e à esquerda.
  try {
    m.setSky({
      "sky-color": p.ceu,
      "horizon-color": p.horizonte,
      "fog-color": p.nevoa,
      "sky-horizon-blend": 0.5,
      "horizon-fog-blend": 0.6,
      "fog-ground-blend": 0.25,
    });
    m.setLight({ anchor: "viewport", position: [1.5, 210, 40], intensity: o.tema === "escuro" ? 0.35 : 0.5, color: o.tema === "escuro" ? "#aab6cc" : "#fff6e6" });
  } catch {
    // Versão do estilo sem céu ou luz: o mapa segue sem eles.
  }
}

function seExiste(m: MapaGL, id: string, acao: (id: string) => void): void {
  if (m.getLayer(id)) acao(id);
}

/** Liga ou desliga tudo da vista 3D. */
export function mostrarVista3d(m: MapaGL, ligado: boolean): void {
  const v = ligado ? "visible" : "none";
  seExiste(m, "predios-3d", (id) => m.setLayoutProperty(id, "visibility", v));
  for (const id of [...CAMADAS_DO_RELEVO, ...CAMADAS_DOS_MARCOS]) seExiste(m, id, (c) => m.setLayoutProperty(c, "visibility", v));
  try {
    if (m.getSource("relevo")) m.setTerrain(ligado ? { source: "relevo", exaggeration: EXAGERO_RELEVO } : null);
  } catch {
    // Sem relevo (rede ou GPU): fica o 3D dos prédios, plano.
  }
}
