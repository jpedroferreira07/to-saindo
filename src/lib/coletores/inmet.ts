import { MESORREGIOES } from "../mesorregioes-dados";
import { municipioPorIbge } from "../municipios";
import type { EventoTipo } from "../tipos";
import { baixarTexto, filtrarValidas, textoDoXml, type Coleta } from "./comum";

/**
 * Avisos meteorológicos do INMET (RSS público do país inteiro, com licença "public domain").
 * O INMET avisa por mesorregião do IBGE ("Sul Fluminense", "Baixadas"...), então cada aviso vira uma linha por município
 * daquela mesorregião, no centro da cidade. Os horários do aviso são os de Brasília.
 */
export const URL_INMET = "https://apiprevmet3.inmet.gov.br/avisos/rss";
const FONTE = "INMET";
/** Aviso que só começa daqui a mais que isto ainda não é notícia para quem vai sair agora. */
const ANTECEDENCIA_H = 3;
/** Aviso de vários dias não fica no mapa por vários dias: a coleta renova a linha enquanto ele valer. */
const MAX_VALIDADE_H = 24;

/** Conteúdo da célula `<td>` do rótulo (`<th>`) na tabela da descrição do aviso. */
function campo(html: string, rotulo: string): string | null {
  const m = new RegExp(`<th[^>]*>\\s*${rotulo}\\s*</th>\\s*<td[^>]*>([\\s\\S]*?)</td>`, "i").exec(html);
  return m ? textoDoXml(m[1]) : null;
}

/** "2026-11-28 09:15:00.0" (Brasília) para ISO. */
function dataDoInmet(bruto: string | null): Date | null {
  const m = bruto?.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})(?::(\d{2}))?/);
  if (!m) return null;
  const d = new Date(`${m[1]}T${m[2]}:${m[3] ?? "00"}-03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function severidadeDe(grau: string): 1 | 2 | 3 {
  if (/grande perigo/i.test(grau)) return 3;
  if (/potencial/i.test(grau)) return 1;
  return /perigo/i.test(grau) ? 2 : 1;
}

const CHUVA = /chuva|tempestade|vento|vendaval|ventania|granizo|ciclone|ressaca|alag|inunda|deslizamento|enxurrada|trovoada/i;

interface Aviso {
  ibge: number;
  gravidade: 1 | 2 | 3;
  linha: Record<string, unknown>;
}

/**
 * Converte o RSS do INMET em linhas de `events`. Entram só avisos do RJ em vigor (ou que começam em até 3 h) e não cancelados.
 * Município com dois avisos fica com o mais grave. `id_externo` é fixo por município: a linha é atualizada a cada coleta.
 */
export function lerInmet(xml: string, agora: Date): Coleta {
  const porMunicipio = new Map<number, Aviso>();
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const status = campo(item, "Status");
    const evento = campo(item, "Evento");
    const grau = campo(item, "Severidade");
    const inicio = dataDoInmet(campo(item, "In[ií]cio"));
    const fim = dataDoInmet(campo(item, "Fim"));
    const areas = campo(item, "[AÁ]rea");
    if (!evento || !grau || !inicio || !fim || !areas || /cancel/i.test(status ?? "")) continue;
    if (fim.getTime() <= agora.getTime() || inicio.getTime() > agora.getTime() + ANTECEDENCIA_H * 3_600_000) continue;

    const ibges = areas
      .replace(/^.*?:/, "")
      .split(",")
      .flatMap((a) => MESORREGIOES[a.trim()] ?? []);
    if (ibges.length === 0) continue;

    const inicioLinha = new Date(Math.min(inicio.getTime(), agora.getTime()));
    const expira = new Date(Math.min(fim.getTime(), agora.getTime() + MAX_VALIDADE_H * 3_600_000));
    const gravidade = severidadeDe(grau);
    const tipo: EventoTipo = CHUVA.test(evento) ? "chuva" : "outro";
    const link = /<link>\s*(https?:\/\/[^<\s]+)\s*<\/link>/.exec(item)?.[1] ?? null;
    const descricao = campo(item, "Descri[cç][aã]o");
    for (const ibge of ibges) {
      const municipio = municipioPorIbge(ibge);
      if (!municipio || (porMunicipio.get(ibge)?.gravidade ?? 0) >= gravidade) continue;
      porMunicipio.set(ibge, {
        ibge,
        gravidade,
        linha: {
          tipo,
          titulo: `Aviso do INMET: ${evento} (${grau})`.slice(0, 140),
          descricao: descricao ? descricao.slice(0, 500) : null,
          lat: municipio.lat,
          lng: municipio.lng,
          bairro: municipio.nome,
          municipio: municipio.nome,
          municipio_ibge: municipio.ibge,
          inicio: inicioLinha.toISOString(),
          expira_em: expira.toISOString(),
          fonte: FONTE,
          url: link,
          origem: "oficial",
          confianca: "oficial",
          severidade: gravidade,
          id_externo: `aviso-${ibge}`,
        },
      });
    }
  }
  return filtrarValidas(FONTE, [...porMunicipio.values()].map((a) => a.linha), agora);
}

export async function coletarInmet(agora: Date): Promise<Coleta> {
  const texto = await baixarTexto(URL_INMET, { headers: { "User-Agent": "to-saindo/0.1 (coletor de avisos)" } });
  if (!texto.includes("<rss")) throw new Error("INMET: resposta fora do formato esperado (não é RSS)");
  return lerInmet(texto, agora);
}
