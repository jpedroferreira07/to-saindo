import { z } from "zod";
import type { LatLng } from "./geo";

/**
 * Rota pelas ruas (nunca linha reta). Funciona no servidor (/api/rota) e no navegador (plano B se a API cair).
 * Ordem: OpenRouteService (se houver chave, só no servidor) → OSRM do OpenStreetMap (sem chave).
 */
export type ModoRota = "carro" | "moto" | "bike" | "a_pe";
export const MODOS_ROTA: readonly ModoRota[] = ["carro", "moto", "bike", "a_pe"];

export interface RotaPelasRuas {
  /** Pontos em [lat, lng], seguindo as ruas. */
  caminho: LatLng[];
  distanciaM: number;
  duracaoS: number;
}

const TEMPO_MS = 9000;

/* ---------- OSRM (routing.openstreetmap.de: perfis de carro, bike e a pé, com CORS) ---------- */

const PERFIL_OSRM: Record<ModoRota, string> = {
  carro: "routed-car",
  moto: "routed-car", // não há perfil de moto: usa o de carro
  bike: "routed-bike",
  a_pe: "routed-foot",
};

const esquemaOsrm = z.object({
  code: z.literal("Ok"),
  routes: z
    .array(
      z.object({
        distance: z.number().nonnegative(),
        duration: z.number().nonnegative(),
        geometry: z.object({ type: z.literal("LineString"), coordinates: z.array(z.tuple([z.number(), z.number()])).min(2) }),
      }),
    )
    .min(1),
});

function lngLat(p: LatLng): string {
  return `${p[1].toFixed(6)},${p[0].toFixed(6)}`;
}

export async function rotaOsrm(origem: LatLng, destino: LatLng, modo: ModoRota = "carro", buscar: typeof fetch = fetch): Promise<RotaPelasRuas> {
  const url = `https://routing.openstreetmap.de/${PERFIL_OSRM[modo]}/route/v1/driving/${lngLat(origem)};${lngLat(destino)}?overview=full&geometries=geojson&alternatives=false&steps=false`;
  const r = await buscar(url, { signal: AbortSignal.timeout(TEMPO_MS), headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error(`OSRM respondeu ${r.status}`);
  const rota = esquemaOsrm.parse(await r.json()).routes[0];
  return {
    caminho: rota.geometry.coordinates.map(([lng, lat]) => [lat, lng] as const),
    distanciaM: Math.round(rota.distance),
    duracaoS: Math.round(rota.duration),
  };
}

/* ---------- OpenRouteService (precisa de ORS_API_KEY: só no servidor) ---------- */

const PERFIL_ORS: Record<ModoRota, string> = {
  carro: "driving-car",
  moto: "driving-car",
  bike: "cycling-regular",
  a_pe: "foot-walking",
};

const esquemaOrs = z.object({
  features: z
    .array(
      z.object({
        geometry: z.object({ coordinates: z.array(z.tuple([z.number(), z.number()]).rest(z.number())).min(2) }),
        properties: z.object({ summary: z.object({ distance: z.number().nonnegative(), duration: z.number().nonnegative() }) }),
      }),
    )
    .min(1),
});

export async function rotaOrs(origem: LatLng, destino: LatLng, modo: ModoRota, chave: string, buscar: typeof fetch = fetch): Promise<RotaPelasRuas> {
  const r = await buscar(`https://api.heigit.org/openrouteservice/v2/directions/${PERFIL_ORS[modo]}/geojson`, {
    method: "POST",
    headers: { Authorization: chave, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      coordinates: [
        [origem[1], origem[0]],
        [destino[1], destino[0]],
      ],
    }),
    signal: AbortSignal.timeout(TEMPO_MS),
  });
  if (!r.ok) throw new Error(`OpenRouteService respondeu ${r.status}`);
  const f = esquemaOrs.parse(await r.json()).features[0];
  return {
    caminho: f.geometry.coordinates.map(([lng, lat]) => [lat, lng] as const),
    distanciaM: Math.round(f.properties.summary.distance),
    duracaoS: Math.round(f.properties.summary.duration),
  };
}

/** Tenta cada serviço na ordem; lança erro só se todos falharem. */
export async function rotaPelasRuas(
  origem: LatLng,
  destino: LatLng,
  modo: ModoRota = "carro",
  opcoes: { chaveOrs?: string; buscar?: typeof fetch } = {},
): Promise<RotaPelasRuas> {
  const buscar = opcoes.buscar ?? fetch;
  const chave = opcoes.chaveOrs;
  const tentativas: Array<() => Promise<RotaPelasRuas>> = [];
  if (chave) tentativas.push(() => rotaOrs(origem, destino, modo, chave, buscar));
  tentativas.push(() => rotaOsrm(origem, destino, modo, buscar));
  let ultimoErro: unknown = new Error("Nenhum serviço de rotas");
  for (const tentar of tentativas) {
    try {
      return await tentar();
    } catch (e) {
      ultimoErro = e;
    }
  }
  throw ultimoErro;
}
