import malha from "./malha-rj.json";
import { municipioPorIbge, type Municipio } from "./municipios";

export type LatLng = readonly [lat: number, lng: number];

/** Limites aproximados da cidade do Rio: [[oeste, sul], [leste, norte]] em [lng, lat] (formato do MapLibre). */
export const RIO_BOUNDS = [
  [-43.8, -23.09],
  [-43.09, -22.74],
] as const;

export const RIO_CENTRO: LatLng = [-22.92, -43.2];

/** Limites do estado do Rio de Janeiro: [[oeste, sul], [leste, norte]] em [lng, lat] (formato do MapLibre). */
export const ESTADO_BOUNDS = [
  [-44.89, -23.37],
  [-40.95, -20.76],
] as const;

export const ESTADO_CENTRO: LatLng = [-22.25, -42.66];

type Anel = readonly (readonly [number, number])[];

/** Ponto dentro de um anel de polígono. O ponto vem em [lat, lng] e o anel em [lng, lat] (como no GeoJSON). Raio para a direita. */
export function pontoNoPoligono(p: LatLng, anel: Anel): boolean {
  const [lat, lng] = p;
  let dentro = false;
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i];
    const [xj, yj] = anel[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
}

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

export function dentroDoRio(lat: number, lng: number): boolean {
  const [[oeste, sul], [leste, norte]] = RIO_BOUNDS;
  return lat >= sul && lat <= norte && lng >= oeste && lng <= leste;
}

const KM_POR_GRAU_LAT = 111;
const KM_POR_GRAU_LNG = 102.5; // 111,32 * cos(22,9°): suficiente para o Rio

/** Plano local em km (x leste, y norte) em torno do centro do Rio. */
function plano(p: LatLng): [number, number] {
  return [(p[1] - RIO_CENTRO[1]) * KM_POR_GRAU_LNG, (p[0] - RIO_CENTRO[0]) * KM_POR_GRAU_LAT];
}

/** Distância aproximada, em km, entre dois pontos. */
export function distanciaKm(a: LatLng, b: LatLng): number {
  const [ax, ay] = plano(a);
  const [bx, by] = plano(b);
  return Math.hypot(ax - bx, ay - by);
}

/** Distância, em km, de um ponto ao segmento a→b. */
export function distanciaAoSegmentoKm(p: LatLng, a: LatLng, b: LatLng): number {
  const [px, py] = plano(p);
  const [ax, ay] = plano(a);
  const [bx, by] = plano(b);
  const dx = bx - ax;
  const dy = by - ay;
  const tamanho2 = dx * dx + dy * dy;
  if (tamanho2 === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / tamanho2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Distância, em km, de um ponto à linha (várias pontas). Linha vazia = infinito. */
export function distanciaAoCaminhoKm(p: LatLng, caminho: readonly LatLng[]): number {
  if (caminho.length === 0) return Number.POSITIVE_INFINITY;
  if (caminho.length === 1) return distanciaKm(p, caminho[0]);
  let menor = Number.POSITIVE_INFINITY;
  for (let i = 0; i < caminho.length - 1; i++) {
    menor = Math.min(menor, distanciaAoSegmentoKm(p, caminho[i], caminho[i + 1]));
  }
  return menor;
}

/** Comprimento da linha, em km. */
export function comprimentoKm(caminho: readonly LatLng[]): number {
  let total = 0;
  for (let i = 0; i < caminho.length - 1; i++) total += distanciaKm(caminho[i], caminho[i + 1]);
  return total;
}
