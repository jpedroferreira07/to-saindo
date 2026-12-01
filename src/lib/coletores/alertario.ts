import { CAPITAL } from "../municipios";
import { atributo, baixarTexto, expiraEm, filtrarValidas, type Coleta } from "./comum";

/** XML público das 33 estações pluviométricas da Prefeitura (docs/FONTES.md). Atualiza a cada ~15 min. */
export const URL_ALERTA_RIO = "https://alertario.rio.rj.gov.br/upload/xml/Chuvas.xml";
const FONTE = "Alerta Rio";

/**
 * Classificação oficial do Alerta Rio pela chuva da última hora (mm/h):
 * fraca < 5; moderada 5 a 25; forte 25,1 a 50; muito forte > 50.
 * Chuva fraca não vira ocorrência (docs/PLANO-APP.md, seção 8.4).
 */
export function classificarChuva(mmUltimaHora: number): { rotulo: string; severidade: 1 | 2 | 3 } | null {
  if (!Number.isFinite(mmUltimaHora) || mmUltimaHora < 5) return null;
  if (mmUltimaHora <= 25) return { rotulo: "Chuva moderada", severidade: 1 };
  if (mmUltimaHora <= 50) return { rotulo: "Chuva forte", severidade: 2 };
  return { rotulo: "Chuva muito forte", severidade: 3 };
}

/**
 * O horário do XML vem sem fuso ("2026-11-28T12:10:00") e é o horário do Rio.
 * Devolve ISO com -03:00 (o Rio não tem horário de verão desde 2019).
 */
function horaDoRioParaIso(semFuso: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(semFuso)) return null;
  const iso = `${semFuso.length === 16 ? `${semFuso}:00` : semFuso}-03:00`;
  return Number.isNaN(Date.parse(iso)) ? null : new Date(iso).toISOString();
}

/**
 * Converte o XML em linhas de `events`, uma por estação com chuva acima de fraca.
 * `id_externo` é fixo por estação: a cada coleta a mesma linha é atualizada, em vez de empilhar repetidas.
 */
export function lerChuvas(xml: string, agora: Date): Coleta {
  // shortcut: leitura por expressão regular do formato fixo do Alerta Rio; trocar por um parser XML se o formato mudar.
  const estacoes = xml.match(/<estacao\b[\s\S]*?<\/estacao>/g) ?? [];
  const candidatas: unknown[] = [];
  for (const bloco of estacoes) {
    const abertura = bloco.match(/<estacao\b[^>]*>/)?.[0] ?? "";
    const local = bloco.match(/<localizacao\b[^>]*>/)?.[0] ?? "";
    const chuvas = bloco.match(/<chuvas\b[^>]*>/)?.[0] ?? "";
    const id = atributo(abertura, "id");
    const nome = atributo(abertura, "nome");
    const lat = Number(atributo(local, "latitude"));
    const lng = Number(atributo(local, "longitude"));
    const h01 = Number(atributo(chuvas, "h01"));
    const hora = horaDoRioParaIso(atributo(chuvas, "hora") ?? "");
    const classe = classificarChuva(h01);
    if (!id || !nome || !hora || !classe) continue;
    candidatas.push({
      tipo: "chuva",
      titulo: `${classe.rotulo}: ${h01.toFixed(1).replace(".", ",")} mm na última hora`,
      descricao: `Medição da estação pluviométrica ${nome}.`,
      lat,
      lng,
      bairro: nome,
      municipio: CAPITAL.nome,
      municipio_ibge: CAPITAL.ibge,
      inicio: hora,
      expira_em: expiraEm("chuva", hora),
      fonte: FONTE,
      url: "https://alertario.rio.rj.gov.br/",
      origem: "oficial",
      confianca: "oficial",
      severidade: classe.severidade,
      id_externo: `estacao-${id}`,
    });
  }
  return filtrarValidas(FONTE, candidatas, agora);
}

export async function coletarAlertaRio(agora: Date): Promise<Coleta> {
  return lerChuvas(await baixarTexto(URL_ALERTA_RIO), agora);
}
