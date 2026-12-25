import { z } from "zod";
import { normalizar } from "../bairros";
import { CAPITAL } from "../municipios";
import { baixarTexto, filtrarValidas, textoDoXml, type Coleta } from "./comum";

/**
 * Interdições programadas de túneis e elevados, publicadas pelo Centro de Operações Rio (COR) quase todo dia útil.
 * O coletor de notícias não serve aqui: a via, o sentido e o horário estão no corpo do post, não no título.
 * Guardamos só esses dados e o link; o texto do COR não é republicado.
 */
export const URL_COR =
  "https://cor.rio/wp-json/wp/v2/posts?per_page=20&search=interdi&orderby=date&order=desc&_fields=id,date,title,link,content";
const FONTE = "COR Rio";
/**
 * A interdição da noite entra no fim da tarde, para quem vai sair e voltar tarde; o cartão diz "começa às 23h30".
 * A folga também cobre a coleta agendada, que na prática chega a passar mais de 6 h sem rodar.
 */
const ANTECEDENCIA_H = 8;
/** Uma interdição de manutenção dura uma madrugada. Mais que isto é erro de leitura. */
const MAX_DURACAO_H = 12;
/** O post sai no dia ou na véspera; noite mais distante que isto é data lida errado. */
const MAX_DIAS_ATE_A_NOITE = 3;
const HORA_MS = 3_600_000;
const DIA_MS = 24 * HORA_MS;

const esquemaPost = z.object({
  /** Horário do Rio, sem fuso: "2026-12-22T14:07:33". */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}T/),
  link: z.string().url(),
  title: z.object({ rendered: z.string() }),
  content: z.object({ rendered: z.string() }),
});

interface Via {
  /** Casa com o nome já normalizado (minúsculas, sem acento). */
  padrao: RegExp;
  nome: string;
  bairro: string;
  lat: number;
  lng: number;
}

/**
 * Vias que o COR interdita, com um ponto no meio de cada uma (OpenStreetMap). O ponto fica em cima da pista para a rota que passa
 * por ela ser avisada. Quando o aviso junta duas vias ("Túneis Acústico e Zuzu Angel"), vale a primeira desta lista.
 */
const VIAS: readonly Via[] = [
  { padrao: /reboucas/, nome: "Túnel Rebouças", bairro: "Humaitá", lat: -22.9497, lng: -43.2033 },
  { padrao: /santa barbara/, nome: "Túnel Santa Bárbara", bairro: "Santa Teresa", lat: -22.9255, lng: -43.19 },
  { padrao: /zuzu angel/, nome: "Túnel Zuzu Angel", bairro: "São Conrado", lat: -22.9901, lng: -43.2423 },
  { padrao: /acustico|rafael mascarenhas/, nome: "Túnel Acústico", bairro: "Gávea", lat: -22.9805, lng: -43.2324 },
  { padrao: /bandeiras|itamar franco|\bjoa\b|joatinga/, nome: "Elevado das Bandeiras", bairro: "Joá", lat: -23.0068, lng: -43.2828 },
  { padrao: /grota funda|jose (de )?alencar/, nome: "Túnel da Grota Funda", bairro: "Recreio", lat: -23.0142, lng: -43.5271 },
  { padrao: /freyssinet|paulo de frontin/, nome: "Elevado Paulo de Frontin", bairro: "Rio Comprido", lat: -22.923, lng: -43.2096 },
  { padrao: /rufino/, nome: "Viaduto Rufino Pizarro", bairro: "Praça da Bandeira", lat: -22.9088, lng: -43.2118 },
  { padrao: /moacyr|campo grande/, nome: "Túnel de Campo Grande", bairro: "Campo Grande", lat: -22.8929, lng: -43.5523 },
  { padrao: /marcello alencar/, nome: "Túnel Marcello Alencar", bairro: "Saúde", lat: -22.8961, lng: -43.185 },
];

/** Subtítulo mais longo que isto não cabe no título do cartão: usa o nome da tabela. */
const MAX_NOME = 80;
/** Subtítulo com a via começa assim; o resto é frase do texto. */
const SUBTITULO = /^(tunel|tuneis|elevados?|viadutos?|ponte|avenida)\b/;

/** Linhas de texto do HTML do post: cada parágrafo, título, item ou `<br>` vira uma linha. */
function linhasDoHtml(html: string): string[] {
  return html
    .replace(/&nbsp;/g, " ")
    .split(/<br\s*\/?>|<\/(?:p|h\d|li|div|td)>/i)
    .map(textoDoXml)
    .filter(Boolean);
}

/** Meia-noite (do Rio) do dia da interdição: "(22/12)" no título ou, sem isso, o dia do post. Null se a data não faz sentido. */
function noiteDoPost(titulo: string, dataDoPost: string): Date | null {
  const publicado = new Date(`${dataDoPost.slice(0, 10)}T00:00:00-03:00`);
  if (Number.isNaN(publicado.getTime())) return null;
  const m = /(\d{1,2})\/(\d{1,2})/.exec(titulo);
  if (!m) return publicado;
  const [dia, mes] = [m[1].padStart(2, "0"), m[2].padStart(2, "0")];
  const ano = Number(dataDoPost.slice(0, 4));
  // Post de 31/12 sobre a noite de 1/1: a data só faz sentido no ano seguinte.
  for (const a of [ano, ano + 1]) {
    const noite = new Date(`${a}-${mes}-${dia}T00:00:00-03:00`);
    const dias = (noite.getTime() - publicado.getTime()) / DIA_MS;
    if (dias >= -1 && dias <= MAX_DIAS_ATE_A_NOITE) return noite;
  }
  return null;
}

/** "23h30" para milissegundos desde a meia-noite. */
function horaEmMs(h: string, min: string): number | null {
  const [hora, minuto] = [Number(h), Number(min || 0)];
  return hora <= 23 && minuto <= 59 ? hora * HORA_MS + minuto * 60_000 : null;
}

/** "das 23h30 às 5h", "de 1h (03/12) às 5h (03/12)", "23h0 às 4h": os dois primeiros horários da linha. */
function periodo(linha: string, noite: Date): { inicio: Date; fim: Date; texto: string } | null {
  const horas = [...linha.matchAll(/\b(\d{1,2})h(\d{0,2})/g)];
  if (horas.length < 2) return null;
  const de = horaEmMs(horas[0][1], horas[0][2]);
  const ate = horaEmMs(horas[1][1], horas[1][2]);
  if (de === null || ate === null) return null;
  // "Na noite de terça", 1h já é quarta.
  const inicio = new Date(noite.getTime() + de + (de < 12 * HORA_MS ? DIA_MS : 0));
  const fim = new Date(inicio.getTime() + ((ate - de + DIA_MS) % DIA_MS));
  const duracao = fim.getTime() - inicio.getTime();
  if (duracao <= 0 || duracao > MAX_DURACAO_H * HORA_MS) return null;
  return { inicio, fim, texto: `das ${horaCurta(de)} às ${horaCurta(ate)}` };
}

function horaCurta(ms: number): string {
  const h = Math.floor(ms / HORA_MS);
  const min = Math.round((ms % HORA_MS) / 60_000);
  return min ? `${h}h${String(min).padStart(2, "0")}` : `${h}h`;
}

const DIA_E_MES = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });
const TITULO_DE_VIA = /\b(tunel|tuneis|elevados?)\b/;
/** O COR usa "Interdição: das 23h às 4h" e, em alguns avisos, "Horário: 23h às 4h". */
const LINHA_DE_HORARIO = /^(interdicao|horario)\b/;

/**
 * A via do horário na linha `i`: o subtítulo logo acima. Aviso de uma via só não tem subtítulo, e aí a via vem da frase de abertura,
 * que só serve se citar uma única via (com duas, não dá para saber de qual é o horário).
 */
function viaDaLinha(linhas: readonly string[], i: number): { via: Via | null; nome: string } {
  let j = i - 1;
  while (j >= 0 && LINHA_DE_HORARIO.test(normalizar(linhas[j]))) j--;
  const cabecalho = linhas[j] ?? "";
  const achadas = VIAS.filter((v) => v.padrao.test(normalizar(cabecalho)));
  const via = SUBTITULO.test(normalizar(cabecalho)) || achadas.length === 1 ? (achadas[0] ?? null) : null;
  return { via, nome: via && (cabecalho.length > MAX_NOME || !SUBTITULO.test(normalizar(cabecalho))) ? via.nome : cabecalho };
}

/** "Centro", de "Sentido: Centro" na linha de baixo ou de "no sentido Centro, das 23h" na própria linha do horário. */
function sentidoDaLinha(linhas: readonly string[], i: number): string | null {
  const bruto = /^Sentido:\s*(.+)$/i.exec(linhas[i + 1] ?? "")?.[1] ?? /\bsentido:?\s+([^.,;(]+)/i.exec(linhas[i])?.[1];
  const sentido = bruto
    ?.split(/[(;]|Observa[çc][ãa]o/i)[0]
    .replace(/[.\s]+$/, "")
    .slice(0, 40);
  return sentido || null;
}

/**
 * Converte os posts em linhas de `events`: uma por via e noite, das 8 h antes do início até a liberação prevista.
 * Entram só os avisos de túneis e elevados, que têm formato fixo. Os de eventos (corrida, jogo) variam demais e ficam de fora.
 */
export function lerInterdicoes(posts: readonly unknown[], agora: Date): Coleta {
  const porId = new Map<string, unknown>();
  const avisos: string[] = [];
  for (const bruto of posts) {
    const r = esquemaPost.safeParse(bruto);
    if (!r.success) continue;
    const titulo = textoDoXml(r.data.title.rendered);
    if (!TITULO_DE_VIA.test(normalizar(titulo))) continue;
    const noite = noiteDoPost(titulo, r.data.date);
    // Post cuja madrugada já passou não interessa, nem para avisar de formato.
    if (noite && noite.getTime() + 2 * DIA_MS < agora.getTime()) continue;
    if (!noite) {
      if (agora.getTime() - Date.parse(`${r.data.date.slice(0, 10)}T00:00:00-03:00`) < 2 * DIA_MS) avisos.push(`COR: data não reconhecida em "${titulo}"`);
      continue;
    }

    const linhas = linhasDoHtml(r.data.content.rendered);
    let lidas = 0;
    for (let i = 0; i < linhas.length; i++) {
      if (!LINHA_DE_HORARIO.test(normalizar(linhas[i]))) continue;
      const quando = periodo(linhas[i], noite);
      if (!quando) continue;
      lidas++;
      const { via, nome } = viaDaLinha(linhas, i);
      if (!via) {
        avisos.push(`COR: via fora da tabela, "${nome.slice(0, 80)}"`);
        continue;
      }
      if (quando.inicio.getTime() > agora.getTime() + ANTECEDENCIA_H * HORA_MS) continue;

      const sentido = sentidoDaLinha(linhas, i);
      // Pela noite, e não pela hora: se o COR corrigir o horário, a mesma linha é atualizada em vez de aparecer em dobro.
      const id = `interdicao-${normalizar(via.nome).replace(/ /g, "-")}-${sentido ? `${normalizar(sentido).replace(/ /g, "-")}-` : ""}${noite.toISOString().slice(0, 10)}`;
      // Os posts vêm do mais novo para o mais velho: a versão mais nova da mesma interdição vale.
      if (porId.has(id)) continue;
      porId.set(id, {
        tipo: "transito",
        titulo: `${nome}: interdição ${quando.texto}${sentido ? `, sentido ${sentido}` : ""}`.slice(0, 140),
        descricao: `Interdição programada pela Prefeitura para manutenção, segundo o COR. Liberação prevista para as ${horaCurta((quando.fim.getTime() - 3 * HORA_MS) % DIA_MS)} de ${DIA_E_MES.format(quando.fim)}. O link traz os desvios.`,
        lat: via.lat,
        lng: via.lng,
        bairro: via.bairro,
        municipio: CAPITAL.nome,
        municipio_ibge: CAPITAL.ibge,
        inicio: quando.inicio.toISOString(),
        expira_em: quando.fim.toISOString(),
        fonte: FONTE,
        url: r.data.link,
        origem: "oficial",
        confianca: "oficial",
        severidade: 2,
        id_externo: id,
      });
    }
    if (lidas === 0) avisos.push(`COR: o formato do aviso mudou, nada lido em "${titulo}"`);
  }
  // A interdição que já terminou sai aqui (filtrarValidas descarta o que expirou).
  return { ...filtrarValidas(FONTE, [...porId.values()], agora), avisos };
}

export async function coletarInterdicoes(agora: Date): Promise<Coleta> {
  const texto = await baixarTexto(URL_COR, { headers: { "User-Agent": "to-saindo/0.1 (coletor de interdicoes)" } });
  const dados: unknown = JSON.parse(texto);
  if (!Array.isArray(dados)) throw new Error("COR: resposta fora do formato esperado (não é uma lista)");
  return lerInterdicoes(dados, agora);
}
