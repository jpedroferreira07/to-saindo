import { z } from "zod";
import { dentroDoRio } from "../geo";

/**
 * Busca de endereços pelo Nominatim (OpenStreetMap), restrita à cidade do Rio.
 * Regras de uso do serviço público: no máximo 1 requisição por segundo, User-Agent próprio e cache.
 * shortcut: fila e cache só em memória, por instância do servidor; trocar por Redis/Upstash se o tráfego crescer.
 */
const URL_BASE = "https://nominatim.openstreetmap.org/search";
const URL_REVERSO = "https://nominatim.openstreetmap.org/reverse";
const USER_AGENT = "to-saindo/0.1 (hackathon Builders Day 2026)";
const INTERVALO_MS = 1100;
const VALIDADE_CACHE_MS = 60 * 60_000;
const MAX_CACHE = 500;
const TEMPO_MS = 10_000;

export interface Endereco {
  nome: string;
  lat: number;
  lng: number;
  bairro?: string;
}

const esquemaResposta = z.array(
  z.object({
    lat: z.string(),
    lon: z.string(),
    display_name: z.string(),
    address: z
      .object({
        city: z.string().optional(),
        municipality: z.string().optional(),
        town: z.string().optional(),
        suburb: z.string().optional(),
        neighbourhood: z.string().optional(),
        city_district: z.string().optional(),
      })
      .partial()
      .optional(),
  }),
);

const cache = new Map<string, { em: number; dados: Endereco[] }>();
let fila: Promise<unknown> = Promise.resolve();
let ultimaChamada = 0;

/** Executa uma chamada de cada vez, com pelo menos 1,1 s entre elas. */
function naFila<T>(tarefa: () => Promise<T>): Promise<T> {
  const proxima = fila.then(async () => {
    const espera = ultimaChamada + INTERVALO_MS - Date.now();
    if (espera > 0) await new Promise((r) => setTimeout(r, espera));
    try {
      return await tarefa();
    } finally {
      ultimaChamada = Date.now();
    }
  });
  fila = proxima.catch(() => undefined);
  return proxima;
}

function nomeCurto(displayName: string): string {
  return displayName.split(",").slice(0, 3).join(",").trim().slice(0, 200);
}

/** Procura um endereço ou lugar. Devolve só resultados dentro da cidade do Rio de Janeiro. */
export async function buscarEndereco(consulta: string, limite = 5): Promise<Endereco[]> {
  const q = consulta.trim().replace(/\s+/g, " ").slice(0, 160);
  if (q.length < 3) return [];
  const chave = `${limite}|${q.toLowerCase()}`;
  const guardado = cache.get(chave);
  if (guardado && Date.now() - guardado.em < VALIDADE_CACHE_MS) return guardado.dados;

  const params = new URLSearchParams({
    format: "jsonv2",
    limit: String(Math.min(limite * 3, 15)), // pede a mais: parte cai fora do Rio no filtro abaixo
    countrycodes: "br",
    viewbox: "-43.80,-22.74,-43.09,-23.09",
    bounded: "1",
    addressdetails: "1",
    q: /rio de janeiro/i.test(q) ? q : `${q}, Rio de Janeiro`,
  });

  const dados = await naFila(async () => {
    const r = await fetch(`${URL_BASE}?${params}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json", "Accept-Language": "pt-BR" },
      signal: AbortSignal.timeout(TEMPO_MS),
      cache: "no-store",
    });
    if (!r.ok) throw new Error(`Nominatim respondeu HTTP ${r.status}`);
    return esquemaResposta.parse(await r.json());
  });

  const resultado: Endereco[] = [];
  for (const item of dados) {
    const lat = Number(item.lat);
    const lng = Number(item.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !dentroDoRio(lat, lng)) continue;
    const cidade = item.address?.city ?? item.address?.municipality ?? item.address?.town ?? "";
    // O retângulo também pega Niterói, Caxias, São Gonçalo etc.: só vale a cidade do Rio.
    if (cidade && cidade !== "Rio de Janeiro") continue;
    if (!cidade && !/Rio de Janeiro/.test(item.display_name)) continue;
    const bairro = item.address?.suburb ?? item.address?.neighbourhood ?? item.address?.city_district;
    resultado.push({ nome: nomeCurto(item.display_name), lat, lng, bairro: bairro?.slice(0, 80) });
    if (resultado.length >= limite) break;
  }

  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value as string);
  cache.set(chave, { em: Date.now(), dados: resultado });
  return resultado;
}

/** Rua e bairro de um ponto. `rua` vem vazio quando o ponto não cai em nenhuma via mapeada. */
export interface EnderecoDoPonto {
  rua?: string;
  bairro?: string;
}

const esquemaReverso = z.object({
  address: z
    .object({
      road: z.string().optional(),
      pedestrian: z.string().optional(),
      footway: z.string().optional(),
      cycleway: z.string().optional(),
      path: z.string().optional(),
      suburb: z.string().optional(),
      neighbourhood: z.string().optional(),
      city_district: z.string().optional(),
      city: z.string().optional(),
      municipality: z.string().optional(),
      town: z.string().optional(),
    })
    .partial()
    .optional(),
});

const cacheReverso = new Map<string, { em: number; dados: EnderecoDoPonto | null }>();

/**
 * Procura a rua do ponto (busca reversa). Devolve `null` se o ponto não é da cidade do Rio.
 * A chave de cache arredonda para ~11 m (4 casas), para o alfinete parado não repetir a chamada.
 */
export async function enderecoDoPonto(lat: number, lng: number): Promise<EnderecoDoPonto | null> {
  if (!dentroDoRio(lat, lng)) return null;
  const chave = `${lat.toFixed(4)}|${lng.toFixed(4)}`;
  const guardado = cacheReverso.get(chave);
  if (guardado && Date.now() - guardado.em < VALIDADE_CACHE_MS) return guardado.dados;

  const params = new URLSearchParams({ format: "jsonv2", lat: String(lat), lon: String(lng), zoom: "18", addressdetails: "1" });
  const bruto = await naFila(async () => {
    const r = await fetch(`${URL_REVERSO}?${params}`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json", "Accept-Language": "pt-BR" },
      signal: AbortSignal.timeout(TEMPO_MS),
      cache: "no-store",
    });
    if (!r.ok) throw new Error(`Nominatim respondeu HTTP ${r.status}`);
    return esquemaReverso.parse(await r.json());
  });

  const a = bruto.address;
  const cidade = a?.city ?? a?.municipality ?? a?.town ?? "";
  // Ponto na divisa pode cair em Niterói, Duque de Caxias etc.: só vale a cidade do Rio.
  const dados: EnderecoDoPonto | null =
    cidade && cidade !== "Rio de Janeiro"
      ? null
      : {
          rua: (a?.road ?? a?.pedestrian ?? a?.footway ?? a?.cycleway ?? a?.path)?.slice(0, 120),
          bairro: (a?.suburb ?? a?.neighbourhood ?? a?.city_district)?.slice(0, 80),
        };

  if (cacheReverso.size >= MAX_CACHE) cacheReverso.delete(cacheReverso.keys().next().value as string);
  cacheReverso.set(chave, { em: Date.now(), dados });
  return dados;
}
