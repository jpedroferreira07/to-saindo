import { z } from "zod";
import { CAPITAL, municipioPorIbge } from "../municipios";
import { classificarChuva } from "./alertario";
import { baixarTexto, expiraEm, filtrarValidas, type Coleta } from "./comum";

/**
 * Pluviômetros do Cemaden no estado do RJ (a mesma lista que o mapa interativo do órgão usa).
 * A API não informa a coordenada da estação, só o município (código do IBGE) e o nome.
 */
export const URL_CEMADEN = "https://resources.cemaden.gov.br/graficos/interativo/getJson2.php?uf=RJ";
const FONTE = "Cemaden";
/** Leitura mais velha que isto já não descreve a chuva de agora. */
const MAX_IDADE_H = 2;

const esquemaEstacao = z.object({
  codibge: z.coerce.number().int(),
  nomeestacao: z.string().trim().min(1),
  acc1hr: z.union([z.number(), z.string()]).nullable().optional(),
  datahoraUltimovalor: z.string().nullable().optional(),
});

/** "28/11/26 15:20" (o Cemaden informa em UTC) para ISO; null se o formato não bate. */
function dataDoCemaden(bruto: string | null | undefined): string | null {
  const m = bruto?.trim().match(/^(\d{2})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2})$/);
  if (!m) return null;
  const data = new Date(`20${m[3]}-${m[2]}-${m[1]}T${m[4]}:${m[5]}:00Z`);
  return Number.isNaN(data.getTime()) ? null : data.toISOString();
}

/**
 * Uma linha por município: a estação com mais chuva na última hora (acima de fraca) entre as leituras recentes.
 * Estações da capital ficam de fora porque o Alerta Rio é mais detalhado. `id_externo` é fixo por município:
 * a cada coleta a mesma linha é atualizada, em vez de empilhar repetidas.
 */
export function lerCemaden(brutas: readonly unknown[], agora: Date): Coleta {
  const melhorPorMunicipio = new Map<number, { mm: number; nome: string; hora: string }>();
  for (const b of brutas) {
    const r = esquemaEstacao.safeParse(b);
    if (!r.success) continue;
    const e = r.data;
    if (e.codibge === CAPITAL.ibge || !municipioPorIbge(e.codibge)) continue;
    const mm = typeof e.acc1hr === "number" ? e.acc1hr : Number(e.acc1hr ?? Number.NaN);
    const hora = dataDoCemaden(e.datahoraUltimovalor);
    if (!hora || !Number.isFinite(mm) || !classificarChuva(mm)) continue;
    const idadeH = (agora.getTime() - Date.parse(hora)) / 3_600_000;
    if (idadeH > MAX_IDADE_H || idadeH < -1) continue;
    const atual = melhorPorMunicipio.get(e.codibge);
    if (!atual || mm > atual.mm) melhorPorMunicipio.set(e.codibge, { mm, nome: e.nomeestacao, hora });
  }

  const candidatas: unknown[] = [];
  for (const [ibge, { mm, nome, hora }] of melhorPorMunicipio) {
    const municipio = municipioPorIbge(ibge)!;
    const classe = classificarChuva(mm)!;
    candidatas.push({
      tipo: "chuva",
      titulo: `${classe.rotulo}: ${mm.toFixed(1).replace(".", ",")} mm na última hora (${nome})`.slice(0, 140),
      descricao: `Medição da estação pluviométrica ${nome}, do Cemaden. A posição no mapa é o centro da cidade.`,
      lat: municipio.lat,
      lng: municipio.lng,
      bairro: municipio.nome,
      municipio: municipio.nome,
      municipio_ibge: municipio.ibge,
      inicio: hora,
      expira_em: expiraEm("chuva", hora),
      fonte: FONTE,
      url: "https://www.gov.br/cemaden/pt-br",
      origem: "oficial",
      confianca: "oficial",
      severidade: classe.severidade,
      id_externo: `municipio-${ibge}`,
    });
  }
  return filtrarValidas(FONTE, candidatas, agora);
}

export async function coletarCemaden(agora: Date): Promise<Coleta> {
  const texto = await baixarTexto(URL_CEMADEN, { headers: { "User-Agent": "to-saindo/0.1 (coletor de chuva)" } });
  const dados: unknown = JSON.parse(texto);
  if (!Array.isArray(dados)) throw new Error("Cemaden: resposta fora do formato esperado (não é uma lista)");
  return lerCemaden(dados, agora);
}
