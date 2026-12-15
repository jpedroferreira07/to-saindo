import type { Colecao, Ponto } from "./mapa-dados";

/**
 * Pontos marcantes que o mapa 3D rotula para a pessoa se localizar (morros, estádio, arcos...).
 * Coordenadas do centro de cada um; o rótulo é neutro e só aparece com o 3D ligado.
 */
export interface Marco {
  nome: string;
  lat: number;
  lng: number;
}

export const MARCOS: readonly Marco[] = [
  { nome: "Cristo Redentor", lat: -22.9519, lng: -43.2105 },
  { nome: "Pão de Açúcar", lat: -22.9486, lng: -43.1569 },
  { nome: "Pedra da Gávea", lat: -22.9953, lng: -43.2813 },
  { nome: "Maracanã", lat: -22.9122, lng: -43.2302 },
  { nome: "Arcos da Lapa", lat: -22.9131, lng: -43.1803 },
  { nome: "Jardim Botânico", lat: -22.9677, lng: -43.2237 },
  { nome: "Sambódromo", lat: -22.9113, lng: -43.1966 },
];

export function marcosParaGeoJson(): Colecao<Ponto, { nome: string }> {
  return {
    type: "FeatureCollection",
    features: MARCOS.map((m) => ({ type: "Feature" as const, geometry: { type: "Point" as const, coordinates: [m.lng, m.lat] as [number, number] }, properties: { nome: m.nome } })),
  };
}
