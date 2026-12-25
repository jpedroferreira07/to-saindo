import { addProtocol, type ExpressionSpecification, type Map as MapaGL } from "maplibre-gl";
import { CAMADA_DO_APP } from "@/lib/mapa-estilo";
import { marcosParaGeoJson } from "@/lib/marcos";
import { ALTURA_PADRAO, tileDePredios } from "@/lib/predios-estimados";

/**
 * Vista 3D dos dois mapas: prédios com sombra no chão, relevo dos morros (elevação gratuita da AWS, formato Terrarium),
 * sombreado, céu com névoa na linha do horizonte, luz e rótulos dos pontos marcantes. Tudo nasce desligado em
 * `instalarVista3d`; `mostrarVista3d` liga e desliga. Cada parte falha sozinha: sem relevo, sem prédios ou sem céu, o mapa
 * segue com o resto (ver também `erroSoDaVista3d`).
 */
type Tema = "claro" | "escuro";
const EXAGERO_RELEVO = 1.5;

/** Inclinação ao ligar o 3D. A névoa do MapLibre só existe acima de 60 graus: abaixo disso o fundo do mapa não some ao longe. */
export const PITCH_3D = 63;
export const BEARING_3D = -17;
/** Até onde a pessoa pode inclinar. O padrão do MapLibre (60) nunca deixava ver a névoa nem o céu. */
export const PITCH_MAXIMO = 74;

/** Você, A, B e o destino não apagam quando um morro fica na frente (o padrão do MapLibre os deixa a 20%). */
export const SEMPRE_VISIVEL = { opacityWhenCovered: "1" } as const;

export const CAMADA_PREDIOS = "predios-3d";
const CAMADA_SOMBRA = "predios-sombra";
const CAMADA_RELEVO = "relevo-sombra";
const CAMADA_AGUA = "agua-3d";
const CAMADAS = [CAMADA_RELEVO, CAMADA_AGUA, CAMADA_SOMBRA, CAMADA_PREDIOS, "marcos-ponto", "marcos-nome"] as const;
const FONTE_BASE = "openmaptiles";
const FONTE_PREDIOS = "predios";
const FONTE_RELEVO = "relevo";
const FONTE_RELEVO_SOMBRA = "relevo-sombra";
const FONTES = [FONTE_PREDIOS, FONTE_RELEVO, FONTE_RELEVO_SOMBRA, "marcos"] as const;
/** De onde vem o sol, em graus a partir do norte. A mesma direção vale para prédio, morro e sombra no chão. */
const AZIMUTE_DO_SOL = 320;
const OPACIDADE_PREDIOS = 0.95;
/** Com rota na tela os prédios ficam translúcidos: a linha passa atrás deles e não pode sumir. */
const OPACIDADE_PREDIOS_COM_ROTA = 0.45;
/** Quanto da sombra fica quando há rota: através do prédio translúcido, ela inteira sujaria o chão. */
const SOMBRA_COM_ROTA = 0.3;
/** Camadas que os dois mapas criam com estes nomes: a rota e a primeira das ocorrências. */
const CAMADAS_DA_ROTA = ["rota-borda", "rota-linha"] as const;
const PRIMEIRA_DAS_OCORRENCIAS = "grupos";

export interface OpcoesVista3d {
  tema: Tema;
  /** Cor do texto e do fundo do tema, para os rótulos dos pontos marcantes. */
  texto: string;
  fundo: string;
}

/*
 * Só neutros: colorido no mapa é a ocorrência e a rota. No claro o prédio é mais claro que o chão e no escuro também, para o
 * volume saltar; quanto mais alto, mais longe do tom do chão.
 */
const PALETA = {
  claro: {
    sombra: "#7d776b",
    luz: "#ffffff",
    realce: "#9d978a",
    ceu: "#b9cbdd",
    horizonte: "#e6e7e4",
    nevoa: "#e4e6e5",
    agua: "#d3dce4",
    predios: ["#fdfbf6", "#f3f1ec", "#e2e4e6", "#cdd3da"],
    sombraPredio: "#5d5a55",
    forcaSombraPredio: 0.28,
    forcaRelevo: [0.6, 0.48, 0.14],
    corLuz: "#fffdf8",
    forcaLuz: 0.24,
    rotulo: "#565d67",
  },
  escuro: {
    sombra: "#05070a",
    luz: "#6d7c97",
    realce: "#1b212b",
    ceu: "#0b0f16",
    horizonte: "#273142",
    nevoa: "#18202b",
    agua: "#0f1824",
    predios: ["#353c48", "#464f5e", "#616c7e", "#838fa3"],
    sombraPredio: "#000000",
    forcaSombraPredio: 0.42,
    forcaRelevo: [0.9, 0.78, 0.3],
    corLuz: "#e6ecf6",
    forcaLuz: 0.38,
    rotulo: "#aeb8c5",
  },
} as const;

interface CamadaDoEstilo {
  id: string;
  type: string;
  "source-layer"?: string;
}

/**
 * Onde as camadas do 3D entram no estilo de base (liberty, dark ou positron, cada um com a sua ordem).
 * - `ruas`: a primeira rua; relevo e água ficam logo abaixo dela.
 * - `textos`: o primeiro texto depois da última rua. Usar só "o primeiro texto" não serve: os três estilos têm setas ou
 *   nomes no meio das ruas, e aí viadutos eram desenhados por cima dos prédios e nomes de rua, cortados por eles.
 */
export function ancorasDoEstilo(camadas: readonly CamadaDoEstilo[]): { ruas?: string; textos?: string } {
  const ehRua = (c: CamadaDoEstilo) => c.type === "line" && c["source-layer"] === "transportation";
  const ultima = camadas.findLastIndex(ehRua);
  return {
    ruas: camadas.find(ehRua)?.id,
    textos: camadas.find((c, i) => i > ultima && c.type === "symbol")?.id,
  };
}

function opacidadeDaSombra(forca: number): ExpressionSpecification {
  return ["interpolate", ["linear"], ["zoom"], 14, 0, 15, forca];
}

const PROTOCOLO = "predios";
let protocoloRegistrado = false;

/** Zoom e posição no fim do endereço do tile (.../14/6226/9259.pbf). */
export function tileDoEndereco(url: string): { z: number; x: number; y: number } | null {
  const p = /\/(\d+)\/(\d+)\/(\d+)(?:\.\w+)?(?:\?.*)?$/.exec(url);
  return p ? { z: Number(p[1]), x: Number(p[2]), y: Number(p[3]) } : null;
}

/** O MapLibre pede o tile dos prédios por aqui: o endereço é o do mapa de base, então sai do cache, sem download novo. */
function registrarProtocolo(): void {
  if (protocoloRegistrado) return;
  addProtocol(PROTOCOLO, async (pedido, cancelar) => {
    const url = pedido.url.replace(`${PROTOCOLO}://`, "https://");
    const r = await fetch(url, { signal: cancelar.signal });
    if (!r.ok) throw new Error(`Tile de prédios: ${r.status}`);
    const original = await r.arrayBuffer();
    try {
      const t = tileDoEndereco(url);
      if (!t) return { data: original };
      // Abaixo do zoom 14 os prédios já vêm juntados em quarteirões: não há prédio a prédio para estimar.
      return { data: tileDePredios(new Uint8Array(original), t, t.z >= 14).buffer as ArrayBuffer };
    } catch {
      return { data: original }; // formato inesperado: valem as alturas originais
    }
  });
  protocoloRegistrado = true;
}

/** Endereços dos tiles do mapa de base (já resolvidos, com a data da versão). */
function tilesDaBase(m: MapaGL): string[] {
  const fonte = m.getSource(FONTE_BASE) as { tiles?: string[] } | undefined;
  return (fonte?.tiles ?? []).filter((t) => t.startsWith("https://"));
}

/** O que cada mapa precisa lembrar depois de instalado. */
interface Instalacao {
  tema: Tema;
  /** Cor dos textos do mapa de base no 2D, para devolver ao desligar o 3D. */
  rotulos: Map<string, unknown>;
}
const instalacoes = new WeakMap<MapaGL, Instalacao>();

/** Nome de rua sobre prédio precisa de mais contraste do que sobre o chão liso do 2D. */
function reforcarRotulos(m: MapaGL, ligado: boolean): void {
  const i = instalacoes.get(m);
  if (!i) return;
  for (const [id, original] of i.rotulos) if (m.getLayer(id)) m.setPaintProperty(id, "text-color", (ligado ? PALETA[i.tema].rotulo : original) as string);
}

/**
 * No 3D a rota desce para antes dos prédios e aparece através deles (ver `clarearPredios`): desenhada depois, a GPU a
 * recortava atrás de cada fachada. No 2D ela volta para cima dos nomes de rua.
 */
function posicionarRota(m: MapaGL, ligado: boolean): void {
  const antesDe = ligado ? CAMADA_PREDIOS : PRIMEIRA_DAS_OCORRENCIAS;
  if (!m.getLayer(antesDe)) return;
  for (const id of CAMADAS_DA_ROTA) if (m.getLayer(id)) m.moveLayer(id, antesDe);
}

function tentar(acao: () => void): void {
  try {
    acao();
  } catch (e) {
    // O 3D é um extra: o que falhar fica de fora e o mapa segue.
    console.warn("Vista 3D: uma parte não carregou.", e);
  }
}

export function instalarVista3d(m: MapaGL, o: OpcoesVista3d): void {
  const p = PALETA[o.tema];
  const oculto = { visibility: "none" as const };
  const camadasDeBase = m.getStyle().layers as Array<CamadaDoEstilo & { source?: string }>;
  const { ruas, textos } = ancorasDoEstilo(camadasDeBase);
  const comTexto = camadasDeBase.filter((c) => c.type === "symbol" && c.source === FONTE_BASE);
  instalacoes.set(m, { tema: o.tema, rotulos: new Map(comTexto.map((c) => [c.id, m.getPaintProperty(c.id, "text-color")])) });

  tentar(() => {
    // Duas fontes do mesmo mosaico: o terreno pede tiles menos detalhados, e dividir a fonte borrava o sombreado.
    const mosaico = {
      type: "raster-dem" as const,
      tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
      encoding: "terrarium" as const,
      tileSize: 256,
      maxzoom: 13,
      attribution: "Relevo: Mapzen, AWS Open Data",
    };
    m.addSource(FONTE_RELEVO, mosaico);
    m.addSource(FONTE_RELEVO_SOMBRA, mosaico);
    m.addLayer(
      {
        id: CAMADA_RELEVO,
        type: "hillshade",
        source: FONTE_RELEVO_SOMBRA,
        layout: oculto,
        paint: {
          "hillshade-shadow-color": p.sombra,
          "hillshade-highlight-color": p.luz,
          "hillshade-accent-color": p.realce,
          // De perto o sombreado cai: a elevação do satélite inclui os prédios e virava "duna" no chão plano do Centro.
          "hillshade-exaggeration": ["interpolate", ["linear"], ["zoom"], 12, p.forcaRelevo[0], 14.5, p.forcaRelevo[1], 16, p.forcaRelevo[2]],
          "hillshade-illumination-direction": AZIMUTE_DO_SOL,
          "hillshade-illumination-anchor": "map",
        },
      },
      ruas,
    );
  });

  // Água por cima do sombreado: a elevação traz o fundo do mar, que manchava a baía e serrilhava a orla.
  tentar(() => {
    m.addLayer({ ...CAMADA_DO_APP, id: CAMADA_AGUA, type: "fill", source: FONTE_BASE, "source-layer": "water", layout: oculto, paint: { "fill-color": p.agua } }, ruas);
  });

  tentar(() => {
    const tiles = tilesDaBase(m);
    let fonte = FONTE_BASE;
    if (tiles.length > 0) {
      registrarProtocolo();
      m.addSource(FONTE_PREDIOS, { type: "vector", tiles: tiles.map((t) => t.replace("https://", `${PROTOCOLO}://`)), minzoom: 13, maxzoom: 14 });
      fonte = FONTE_PREDIOS;
    }
    const altura = ["coalesce", ["get", "render_height"], ALTURA_PADRAO] as unknown as number;
    // `hide_3d` marca o contorno de um prédio que também vem dividido em partes: desenhar os dois escondia as partes.
    const semDuplicata = ["!=", ["get", "hide_3d"], true] as never;
    // Sombra no chão para o lado oposto ao sol: assenta o prédio na rua por muito menos que uma sombra projetada de verdade.
    m.addLayer(
      {
        ...CAMADA_DO_APP,
        id: CAMADA_SOMBRA,
        type: "fill",
        source: fonte,
        "source-layer": "building",
        minzoom: 14,
        filter: semDuplicata,
        layout: oculto,
        paint: {
          "fill-color": p.sombraPredio,
          "fill-opacity": opacidadeDaSombra(p.forcaSombraPredio),
          "fill-antialias": false,
          "fill-translate": ["interpolate", ["exponential", 2], ["zoom"], 14, ["literal", [1.2, 1.5]], 18, ["literal", [19, 24]]],
          "fill-translate-anchor": "map",
        },
      },
      textos,
    );
    m.addLayer(
      {
        ...CAMADA_DO_APP,
        id: CAMADA_PREDIOS,
        type: "fill-extrusion",
        source: fonte,
        "source-layer": "building",
        minzoom: 13,
        filter: semDuplicata,
        layout: oculto,
        paint: {
          "fill-extrusion-color": ["interpolate", ["linear"], altura, 4, p.predios[0], 20, p.predios[1], 60, p.predios[2], 140, p.predios[3]],
          "fill-extrusion-height": altura,
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": OPACIDADE_PREDIOS,
          "fill-extrusion-opacity-transition": { duration: 400, delay: 0 },
          // Paredes mais escuras embaixo e claras no alto: dá volume sem precisar de sombra projetada.
          "fill-extrusion-vertical-gradient": true,
        },
      },
      textos,
    );
  });

  // Pontos marcantes: rótulo neutro com um pontinho, só no 3D.
  tentar(() => {
    m.addSource("marcos", { type: "geojson", data: marcosParaGeoJson() as never });
    m.addLayer({ id: "marcos-ponto", type: "circle", source: "marcos", minzoom: 10.5, layout: oculto, paint: { "circle-radius": 3.5, "circle-color": o.texto, "circle-stroke-color": o.fundo, "circle-stroke-width": 1.5 } });
    m.addLayer({
      id: "marcos-nome",
      type: "symbol",
      source: "marcos",
      minzoom: 10.5,
      layout: { ...oculto, "text-field": ["get", "nome"], "text-font": ["Noto Sans Regular"], "text-size": ["interpolate", ["linear"], ["zoom"], 11, 12, 15, 14], "text-anchor": "bottom", "text-offset": [0, -0.6], "text-optional": true },
      paint: { "text-color": o.texto, "text-halo-color": o.fundo, "text-halo-width": 1.8 },
    });
  });

  tentar(() => {
    m.setSky({
      "sky-color": p.ceu,
      "horizon-color": p.horizonte,
      "fog-color": p.nevoa,
      "sky-horizon-blend": 0.6,
      "horizon-fog-blend": 0.7,
      "fog-ground-blend": 0.35,
    });
    // Presa ao mapa: ao girar, as faces do prédio mudam de claridade, como numa maquete.
    m.setLight({ anchor: "map", position: [1.5, AZIMUTE_DO_SOL, 45], intensity: p.forcaLuz, color: p.corLuz });
  });
}

/** Liga ou desliga tudo da vista 3D. */
export function mostrarVista3d(m: MapaGL, ligado: boolean): void {
  const v = ligado ? "visible" : "none";
  for (const id of CAMADAS) if (m.getLayer(id)) m.setLayoutProperty(id, "visibility", v);
  tentar(() => reforcarRotulos(m, ligado));
  tentar(() => posicionarRota(m, ligado));
  tentar(() => {
    if (m.getSource(FONTE_RELEVO)) m.setTerrain(ligado ? { source: FONTE_RELEVO, exaggeration: EXAGERO_RELEVO } : null);
  });
}

/** Prédios translúcidos enquanto há rota, para a linha aparecer através deles. */
export function clarearPredios(m: MapaGL, comRota: boolean): void {
  if (m.getLayer(CAMADA_PREDIOS)) m.setPaintProperty(CAMADA_PREDIOS, "fill-extrusion-opacity", comRota ? OPACIDADE_PREDIOS_COM_ROTA : OPACIDADE_PREDIOS);
  const tema = instalacoes.get(m)?.tema;
  if (tema && m.getLayer(CAMADA_SOMBRA)) m.setPaintProperty(CAMADA_SOMBRA, "fill-opacity", opacidadeDaSombra(PALETA[tema].forcaSombraPredio * (comRota ? SOMBRA_COM_ROTA : 1)));
}

/**
 * O erro veio só de uma fonte do 3D (relevo fora do ar, tile de prédio que falhou)? Os mapas tratam erro durante a carga como
 * "mapa indisponível" e trocam a tela pelo Feed; por causa de um extra isso não pode acontecer.
 */
export function erroSoDaVista3d(e: unknown): boolean {
  const fonte = (e as { sourceId?: unknown } | null)?.sourceId;
  return typeof fonte === "string" && (FONTES as readonly string[]).includes(fonte);
}
