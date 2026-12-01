import malha from "./malha-rj.json";
import { pontoNoPoligono, ESTADO_BOUNDS, type Anel } from "./geo";
import { municipioPorIbge, type Municipio } from "./municipios";

// A malha pesa ~130 KB: este módulo só entra em código de servidor ou em importação dinâmica.
interface Forma {
  municipio: Municipio;
  /** Cada polígono: o primeiro anel é o contorno e os seguintes são buracos. */
  poligonos: readonly (readonly Anel[])[];
  /** [oeste, sul, leste, norte], para descartar rápido. */
  caixa: readonly [number, number, number, number];
}

const FORMAS: readonly Forma[] = malha.features.flatMap((f) => {
  const municipio = municipioPorIbge(f.properties.codarea);
  if (!municipio) return [];
  const g = f.geometry as { type: string; coordinates: unknown };
  const poligonos = (g.type === "Polygon" ? [g.coordinates] : g.coordinates) as readonly (readonly Anel[])[];
  let oeste = Infinity, sul = Infinity, leste = -Infinity, norte = -Infinity;
  for (const [contorno] of poligonos) {
    for (const [x, y] of contorno) {
      if (x < oeste) oeste = x;
      if (x > leste) leste = x;
      if (y < sul) sul = y;
      if (y > norte) norte = y;
    }
  }
  return [{ municipio, poligonos, caixa: [oeste, sul, leste, norte] as const }];
});

/** Município do ponto, ou null se cair no mar ou fora do estado. */
export function municipioDoPonto(lat: number, lng: number): Municipio | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const [[oeste, sul], [leste, norte]] = ESTADO_BOUNDS;
  if (lat < sul || lat > norte || lng < oeste || lng > leste) return null;
  for (const { municipio, poligonos, caixa } of FORMAS) {
    if (lng < caixa[0] || lng > caixa[2] || lat < caixa[1] || lat > caixa[3]) continue;
    for (const [contorno, ...buracos] of poligonos) {
      if (pontoNoPoligono([lat, lng], contorno) && !buracos.some((b) => pontoNoPoligono([lat, lng], b))) return municipio;
    }
  }
  return null;
}

export function dentroDoEstado(lat: number, lng: number): boolean {
  return municipioDoPonto(lat, lng) !== null;
}

