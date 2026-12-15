import type { Evento } from "./eventos";
import type { Colecao } from "./mapa-dados";
import type { EventoTipo } from "./tipos";

/**
 * Visão agregada do mapa: ocorrências contadas em hexágonos (como a grade H3, sem a biblioteca: ~400 KB a menos no celular).
 * A grade é calculada numa projeção plana local, centrada no estado do RJ: no tamanho do estado (~400 km) o erro de forma
 * é desprezível para um mapa de contagem. A cor (âmbar a vermelho) segue `peso`, a quantidade em relação ao hexágono mais cheio da tela (decisão de produto de 2026-12-15).
 */
const LAT0 = -22.5;
const LNG0 = -43.0;
const M_POR_GRAU_LAT = 110_540;
const M_POR_GRAU_LNG = 111_320 * Math.cos((LAT0 * Math.PI) / 180);
const RAIZ3 = Math.sqrt(3);

export type Poligono = { type: "Polygon"; coordinates: Array<Array<[number, number]>> };
export interface PropsHexagono {
  n: number;
  /** n dividido pelo maior n da tela (0 a 1): é o que define a opacidade. */
  peso: number;
  /** [lng, lat] do centro: o toque no hexágono aproxima até ali. */
  centro: [number, number];
}

/** Lado do hexágono em metros para o zoom: estado, cidade, bairro e rua. */
export function ladoDoHexagono(zoom: number): number {
  if (zoom < 8.5) return 7000;
  if (zoom < 10.5) return 2500;
  if (zoom < 12.5) return 900;
  return 300;
}

function paraMetros(lat: number, lng: number): [number, number] {
  return [(lng - LNG0) * M_POR_GRAU_LNG, (lat - LAT0) * M_POR_GRAU_LAT];
}

function paraLngLat(x: number, y: number): [number, number] {
  return [LNG0 + x / M_POR_GRAU_LNG, LAT0 + y / M_POR_GRAU_LAT];
}

/** Hexágono (coordenadas axiais q, r, ponta para cima) que contém o ponto, com arredondamento cúbico. */
function celulaDe(x: number, y: number, lado: number): [number, number] {
  const qf = ((RAIZ3 / 3) * x - y / 3) / lado;
  const rf = ((2 / 3) * y) / lado;
  const sf = -qf - rf;
  let q = Math.round(qf);
  let r = Math.round(rf);
  const s = Math.round(sf);
  const dq = Math.abs(q - qf);
  const dr = Math.abs(r - rf);
  const ds = Math.abs(s - sf);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  return [q, r];
}

export function hexagonosDe(eventos: readonly Pick<Evento, "lat" | "lng">[], lado: number): Colecao<Poligono, PropsHexagono> {
  const contagem = new Map<string, { q: number; r: number; n: number }>();
  for (const e of eventos) {
    const [q, r] = celulaDe(...paraMetros(e.lat, e.lng), lado);
    const chave = `${q},${r}`;
    const c = contagem.get(chave);
    if (c) c.n += 1;
    else contagem.set(chave, { q, r, n: 1 });
  }
  const maior = Math.max(1, ...[...contagem.values()].map((c) => c.n));
  return {
    type: "FeatureCollection",
    features: [...contagem.values()].map(({ q, r, n }) => {
      const cx = lado * RAIZ3 * (q + r / 2);
      const cy = lado * 1.5 * r;
      const anel = Array.from({ length: 7 }, (_, i) => {
        const angulo = ((60 * (i % 6) - 30) * Math.PI) / 180;
        return paraLngLat(cx + lado * Math.cos(angulo), cy + lado * Math.sin(angulo));
      });
      return { type: "Feature" as const, geometry: { type: "Polygon" as const, coordinates: [anel] }, properties: { n, peso: n / maior, centro: paraLngLat(cx, cy) } };
    }),
  };
}

/** Contagem por tipo, do mais frequente ao menos (empate: ordem de chegada). Alimenta o painel de resumo. */
export function contarPorTipo(eventos: readonly Pick<Evento, "tipo">[]): Array<{ tipo: EventoTipo; n: number }> {
  const n = new Map<EventoTipo, number>();
  for (const e of eventos) n.set(e.tipo, (n.get(e.tipo) ?? 0) + 1);
  return [...n.entries()].map(([tipo, quantos]) => ({ tipo, n: quantos })).sort((a, b) => b.n - a.n);
}
