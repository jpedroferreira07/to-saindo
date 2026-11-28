import { z } from "zod";
import type { Evento } from "../src/lib/eventos";
import type { Rota, RotaCalculada } from "./tipos";

const BASE = "https://api.heigit.org/openrouteservice/v2/directions";
const PERFIL: Record<Rota["modo"], string> = {
  carro: "driving-car",
  moto: "driving-car", // o ORS não tem perfil de moto: usa o de carro
  bike: "cycling-regular",
  a_pe: "foot-walking",
};

const RespostaSchema = z.object({
  features: z
    .array(
      z.object({
        geometry: z.object({ coordinates: z.array(z.tuple([z.number(), z.number()]).rest(z.number())).min(2) }),
        properties: z.object({
          summary: z.object({ distance: z.number(), duration: z.number() }),
          segments: z.array(z.object({ steps: z.array(z.object({ name: z.string().optional(), distance: z.number() })) })).optional(),
        }),
      }),
    )
    .min(1),
});

/** Quadrado de ~350 m de lado em volta da ocorrência, no formato [lng, lat] do GeoJSON. */
function quadrado(e: Pick<Evento, "lat" | "lng">): number[][] {
  const dLat = 0.0016;
  const dLng = 0.0017;
  return [
    [e.lng - dLng, e.lat - dLat],
    [e.lng + dLng, e.lat - dLat],
    [e.lng + dLng, e.lat + dLat],
    [e.lng - dLng, e.lat + dLat],
    [e.lng - dLng, e.lat - dLat],
  ];
}

/** As duas vias que mais pesam no trajeto, ignorando trechos sem nome. */
export function nomeDoCaminho(steps: ReadonlyArray<{ name?: string; distance: number }>): string {
  const porVia = new Map<string, number>();
  for (const s of steps) {
    const nome = s.name?.trim();
    if (!nome || nome === "-") continue;
    porVia.set(nome, (porVia.get(nome) ?? 0) + s.distance);
  }
  const top = [...porVia.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([n]) => n);
  return top.length ? top.join(" e ") : "caminho mais rápido";
}

/**
 * Rota no OpenRouteService. `evitar` vira `avoid_polygons`. Lança erro se a API falhar ou responder fora do formato.
 * O tempo devolvido é SEM trânsito em tempo real.
 */
export async function calcularRota(
  rota: Pick<Rota, "origem_lat" | "origem_lng" | "destino_lat" | "destino_lng" | "modo">,
  evitar: ReadonlyArray<Pick<Evento, "lat" | "lng">> = [],
  chave: string | undefined = process.env.ORS_API_KEY,
  buscar: typeof fetch = fetch,
): Promise<RotaCalculada> {
  if (!chave) throw new Error("ORS_API_KEY não configurada");
  const corpo: Record<string, unknown> = {
    coordinates: [
      [rota.origem_lng, rota.origem_lat],
      [rota.destino_lng, rota.destino_lat],
    ],
    instructions: true,
    language: "pt",
  };
  if (evitar.length > 0) {
    corpo.options = { avoid_polygons: { type: "MultiPolygon", coordinates: evitar.map((e) => [quadrado(e)]) } };
  }
  const resposta = await buscar(`${BASE}/${PERFIL[rota.modo]}/geojson`, {
    method: "POST",
    headers: { Authorization: chave, "Content-Type": "application/json" },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(10_000),
  });
  if (!resposta.ok) throw new Error(`OpenRouteService respondeu ${resposta.status}`);
  const f = RespostaSchema.parse(await resposta.json()).features[0];
  return {
    linha: f.geometry.coordinates.map(([lng, lat]) => [lat, lng] as const),
    distancia_m: Math.round(f.properties.summary.distance),
    duracao_min: Math.max(1, Math.round(f.properties.summary.duration / 60)),
    caminho: nomeDoCaminho(f.properties.segments?.[0]?.steps ?? []),
  };
}
