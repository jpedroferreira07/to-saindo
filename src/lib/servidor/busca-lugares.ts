import { z } from "zod";
import { normalizar } from "../bairros";
import { municipioDoPonto } from "../municipio-do-ponto";
import { CAPITAL } from "../municipios";
import RUAS_DO_ESTADO from "../../data/ruas-rj.json";
import type { Endereco } from "./nominatim";

/**
 * Busca de lugares enquanto a pessoa digita (autocomplete). O Nominatim público proíbe autocomplete, então:
 *  1. Photon (komoot, base OpenStreetMap, feito para busca por prefixo) é a fonte principal;
 *  2. se o Photon não achar nada, ou falhar (rede, HTTP, formato), a lista de ruas do estado (src/data/ruas-rj.json)
 *     responde no lugar.
 * Só vale o que cai dentro de algum município do estado do Rio de Janeiro.
 */
const URL_PHOTON = "https://photon.komoot.io/api/";
const TEMPO_PHOTON_MS = 4_000;
const VALIDADE_CACHE_MS = 30 * 60_000;
const MAX_CACHE = 500;
/** Retângulo do estado: [oeste, sul, leste, norte], como o Photon pede. */
const CAIXA_ESTADO = "-44.89,-23.37,-40.95,-20.76";

/** Centro da capital: o Photon dá preferência a resultados perto dele ("São Clemente" acha Botafogo antes de Magé), sem excluir o resto do estado. */
const VIES = { lat: -22.91, lng: -43.2 };

/** Uma via da lista de ruas: nome, município e um ponto no meio dela. */
export interface Rua {
  nome: string;
  municipio: string;
  lat: number;
  lng: number;
}

const esquemaPhoton = z.object({
  features: z.array(
    z.object({
      geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]).rest(z.number()) }),
      properties: z
        .object({
          name: z.string().optional(),
          street: z.string().optional(),
          housenumber: z.string().optional(),
          district: z.string().optional(),
          locality: z.string().optional(),
          city: z.string().optional(),
        })
        .passthrough(),
    }),
  ),
});

/** Resposta do Photon -> endereços dentro do estado. Resposta fora do formato lança erro (conta como Photon falhando). */
export function lerPhoton(bruto: unknown, limite = 5): Endereco[] {
  const { features } = esquemaPhoton.parse(bruto);
  const resultado: Endereco[] = [];
  for (const f of features) {
    const [lng, lat] = f.geometry.coordinates;
    // O retângulo pega Minas e o mar: só vale o que cai dentro de algum município do estado.
    const municipio = municipioDoPonto(lat, lng);
    if (!municipio) continue;
    const p = f.properties;
    const rua = p.name ?? p.street;
    if (!rua) continue;
    const bairro = (p.district ?? p.locality)?.slice(0, 80);
    const nome = [p.street && p.name !== p.street ? `${p.name}, ${p.street}` : rua, p.housenumber, bairro, municipio.nome].filter(Boolean).join(", ");
    // A mesma rua vem em vários trechos: uma sugestão só, no primeiro (o mais bem colocado pelo Photon).
    if (resultado.some((r) => r.nome === nome.slice(0, 200))) continue;
    resultado.push({ nome: nome.slice(0, 200), lat, lng, bairro, municipio: municipio.nome });
    if (resultado.length >= limite) break;
  }
  return resultado;
}

const cache = new Map<string, { em: number; dados: Endereco[] }>();

export async function buscarNoPhoton(consulta: string, limite = 5): Promise<Endereco[]> {
  const chave = `${limite}|${consulta.toLowerCase()}`;
  const guardado = cache.get(chave);
  if (guardado && Date.now() - guardado.em < VALIDADE_CACHE_MS) return guardado.dados;

  const params = new URLSearchParams({ q: consulta, limit: String(limite * 3), bbox: CAIXA_ESTADO, lang: "default", lat: String(VIES.lat), lon: String(VIES.lng) });
  const r = await fetch(`${URL_PHOTON}?${params}`, {
    headers: { "User-Agent": "to-saindo/0.1 (hackathon Builders Day 2026)", Accept: "application/json" },
    signal: AbortSignal.timeout(TEMPO_PHOTON_MS),
    cache: "no-store",
  });
  if (!r.ok) throw new Error(`Photon respondeu HTTP ${r.status}`);
  const dados = lerPhoton(await r.json(), limite);

  if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value as string);
  cache.set(chave, { em: Date.now(), dados });
  return dados;
}

/** Palavras da consulta, sem acento e em minúsculas ("São Clem" -> ["sao", "clem"]). */
function palavras(texto: string): string[] {
  return normalizar(texto).split(/[^a-z0-9]+/).filter(Boolean);
}

/**
 * Plano B: acha vias pelo começo de cada palavra digitada ("conde bon" acha "Rua Conde de Bonfim"), em qualquer ordem.
 * Nome que começa pelo que foi digitado, ou que casa de perto, vem antes.
 */
export function buscarNasRuas(consulta: string, ruas: readonly Rua[] = RUAS_DO_ESTADO as Rua[], limite = 5): Endereco[] {
  const pedidas = palavras(consulta);
  if (pedidas.length === 0 || normalizar(consulta).replace(/[^a-z0-9]/g, "").length < 2) return [];
  const comecoDigitado = normalizar(consulta).trim();
  const achadas: Array<{ rua: Rua; nota: number }> = [];
  for (const rua of ruas) {
    const nome = normalizar(rua.nome);
    const dasRuas = palavras(rua.nome);
    if (!pedidas.every((p) => dasRuas.some((w) => w.startsWith(p)))) continue;
    // 0 = nome começa pelo digitado; 1 = só as palavras casam (e as mais curtas, que sobram menos, vêm antes).
    // Em empate, a capital vem primeiro: é onde a maioria das buscas acontece.
    const nota = (nome.startsWith(comecoDigitado) ? 0 : 1) * 1000 + nome.length - (rua.municipio === CAPITAL.nome ? 500 : 0);
    achadas.push({ rua, nota });
  }
  achadas.sort((a, b) => a.nota - b.nota);
  return achadas.slice(0, limite).map(({ rua }) => ({
    nome: `${rua.nome}, ${rua.municipio}`.slice(0, 200),
    lat: rua.lat,
    lng: rua.lng,
    municipio: rua.municipio,
  }));
}

export interface Fontes {
  photon: (consulta: string) => Promise<Endereco[]>;
  ruas: (consulta: string) => Endereco[];
}

/** Photon primeiro; sem resultado, ou com o Photon falhando, a lista de ruas. */
export async function buscarComFallback(
  consulta: string,
  fontes: Fontes = { photon: (q) => buscarNoPhoton(q), ruas: (q) => buscarNasRuas(q) },
): Promise<Endereco[]> {
  const q = consulta.trim().replace(/\s+/g, " ").slice(0, 120);
  if (q.length < 2) return [];
  try {
    const doPhoton = await fontes.photon(q);
    if (doPhoton.length > 0) return doPhoton;
  } catch (erro) {
    console.error("[busca-lugares] Photon indisponível, usando a lista de ruas:", erro instanceof Error ? erro.message : erro);
  }
  return fontes.ruas(q);
}
