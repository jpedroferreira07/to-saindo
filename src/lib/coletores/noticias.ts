import { CAPITAL } from "../municipios";
import { BAIRROS, normalizar, type Bairro } from "../bairros";
import type { EventoTipo } from "../tipos";
import { baixarTexto, expiraEm, filtrarValidas, textoDoXml, type Coleta } from "./comum";

/**
 * Notícias do Rio pelo RSS de busca do Google Notícias (o RSS do G1 Rio está parado em 2018).
 * Classificação por palavras-chave até a triagem pelo agente entrar (docs/PLANO-APP.md, seção 7.2).
 */
const TERMOS = [
  "tiroteio", "baleado", "assalto", "arrastão", "acidente", "atropelamento",
  "alagamento", "enchente", "árvore", "interdição", "interditada", "engarrafamento", "metrô", "BRT", "SuperVia",
];
export const URL_NOTICIAS =
  "https://news.google.com/rss/search?" +
  new URLSearchParams({
    q: `"Rio de Janeiro" (${TERMOS.join(" OR ")}) when:1d`,
    hl: "pt-BR",
    gl: "BR",
    ceid: "BR:pt-419",
  }).toString();

/**
 * Notícias das últimas 24 horas viram ocorrência; o resto é história, não alerta.
 * A notícia também fica no mapa até 24 h depois de publicada: pela validade do tipo (tiroteio 3 h, trânsito 2 h)
 * uma notícia de 10 h atrás já entraria vencida e nunca apareceria.
 */
export const MAX_IDADE_H = 24;

/** Validade de uma ocorrência vinda de notícia: a do tipo ou 24 h depois da publicação, o que for mais tarde. */
export function expiraNoticia(tipo: EventoTipo, publicadoEm: string): string {
  const doTipo = Date.parse(expiraEm(tipo, publicadoEm));
  const janela = Date.parse(publicadoEm) + MAX_IDADE_H * 3_600_000;
  return new Date(Math.max(doTipo, janela)).toISOString();
}

/**
 * Regras na ordem de prioridade: a primeira que casa define o tipo.
 * Os textos são comparados já normalizados (minúsculas e sem acento).
 */
const REGRAS: readonly { tipo: EventoTipo; padrao: RegExp; severidade: 1 | 2 | 3 }[] = [
  { tipo: "tiroteio", padrao: /\b(tiroteio|baleado|baleada|disparos|troca de tiros)\b/, severidade: 2 },
  { tipo: "assalto", padrao: /\b(assalto|assaltad[oa]s?|arrastao|roubo)\b/, severidade: 2 },
  { tipo: "alagamento", padrao: /\b(alagamento|alagad[oa]s?|enchente|bolsao d agua|transbord)/, severidade: 2 },
  { tipo: "arvore_caida", padrao: /\b(queda de arvore|arvore (cai|caiu|caida|tomba)|arvores cairam)/, severidade: 1 },
  { tipo: "acidente", padrao: /\b(acidente|colisao|batida|capot|atropel|engavetamento)/, severidade: 2 },
  { tipo: "transporte", padrao: /\b(metro|brt|supervia|trem|trens|vlt|barcas?)\b.*\b(suspens|interromp|paralis|atras|falha|fechad)/, severidade: 2 },
  { tipo: "transito", padrao: /\b(interdi|engarrafamento|congestionamento|transito lento|transito intenso|desvio)/, severidade: 1 },
  { tipo: "luz_queimada", padrao: /\b(sem luz|falta de luz|apagao|sem energia)\b/, severidade: 1 },
];

/** Notícias que contêm estes termos são descartadas mesmo casando uma regra (falsos positivos comuns). */
const DESCARTAR = /\b(natal|natalina|reveillon|aniversario|condenad|julgamento|anos depois|relembr)/;

/** Outros estados e cidades que a busca costuma trazer: a notícia precisa ser da cidade do Rio. */
const FORA_DO_RIO = /\b(sp|sao paulo|minas|mg|bahia|manaus|recife|bh|df|brasilia|niteroi|sao goncalo|duque de caxias|nova iguacu|petropolis|dutra|br 116|resende|itatiaia|volta redonda|angra|macae|cabo frio)\b/;

/** "Centro" e "Rodoviária" aparecem em notícias de qualquer cidade; só valem com outro sinal do Rio. */
const AMBIGUOS = new Set(["centro", "rodoviaria"]);
const INDICE = BAIRROS.map((b) => ({ bairro: b, chave: normalizar(b.nome) }))
  .filter((i) => i.chave.length >= 4)
  .sort((a, b) => b.chave.length - a.chave.length);

/** Acha o bairro citado no texto, como palavra inteira. O nome mais longo ganha ("Ilha do Governador" antes de "Ilha"). */
export function bairroCitado(textoNormalizado: string): Bairro | null {
  for (const { bairro, chave } of INDICE) {
    if (AMBIGUOS.has(chave) && !/\b(rio|carioca)\b/.test(textoNormalizado)) continue;
    if (new RegExp(`\\b${chave}\\b`).test(textoNormalizado)) return bairro;
  }
  return null;
}

export function classificar(texto: string): { tipo: EventoTipo; severidade: 1 | 2 | 3 } | null {
  const t = normalizar(texto);
  if (DESCARTAR.test(t)) return null;
  const regra = REGRAS.find((r) => r.padrao.test(t));
  return regra ? { tipo: regra.tipo, severidade: regra.severidade } : null;
}

interface ItemRss {
  titulo: string;
  link: string;
  guid: string;
  publicadoEm: string;
  veiculo: string | null;
}

/** Lê os itens do RSS. Título vem como "Manchete - Veículo"; o veículo também vem em <source>. */
export function lerRss(xml: string): ItemRss[] {
  // shortcut: leitura por expressão regular do RSS 2.0 do Google Notícias; trocar por um parser XML se o formato mudar.
  const itens: ItemRss[] = [];
  for (const bloco of xml.match(/<item>[\s\S]*?<\/item>/g) ?? []) {
    const campo = (nome: string) => bloco.match(new RegExp(`<${nome}\\b[^>]*>([\\s\\S]*?)</${nome}>`))?.[1] ?? "";
    const veiculo = textoDoXml(campo("source")) || null;
    let titulo = textoDoXml(campo("title"));
    if (veiculo && titulo.endsWith(` - ${veiculo}`)) titulo = titulo.slice(0, -(veiculo.length + 3)).trim();
    const publicado = Date.parse(textoDoXml(campo("pubDate")));
    const link = textoDoXml(campo("link"));
    const guid = textoDoXml(campo("guid")) || link;
    if (!titulo || !guid || Number.isNaN(publicado)) continue;
    itens.push({ titulo, link, guid, publicadoEm: new Date(publicado).toISOString(), veiculo });
  }
  return itens;
}

/**
 * Notícia vira ocorrência só se: é recente, casa um tipo, cita um bairro da nossa lista e não fala de outra cidade.
 * A coordenada é o centro do bairro (aproximada), e a descrição diz isso.
 */
export function lerNoticias(xml: string, agora: Date): Coleta {
  const candidatas: unknown[] = [];
  const vistos = new Set<string>();
  for (const item of lerRss(xml)) {
    const idadeH = (agora.getTime() - Date.parse(item.publicadoEm)) / 3_600_000;
    if (idadeH > MAX_IDADE_H || idadeH < -1) continue;
    const t = normalizar(item.titulo);
    if (FORA_DO_RIO.test(t)) continue;
    const classe = classificar(item.titulo);
    const bairro = bairroCitado(t);
    if (!classe || !bairro) continue;
    // A mesma notícia reproduzida por vários veículos: fica só a primeira por tipo e bairro.
    const chave = `${classe.tipo}|${bairro.nome}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    candidatas.push({
      tipo: classe.tipo,
      titulo: item.titulo.slice(0, 140),
      descricao: "Localização aproximada (centro do bairro citado na notícia).",
      lat: bairro.lat,
      lng: bairro.lng,
      bairro: bairro.nome,
      municipio: CAPITAL.nome,
      municipio_ibge: CAPITAL.ibge,
      inicio: item.publicadoEm,
      expira_em: expiraNoticia(classe.tipo, item.publicadoEm),
      fonte: (item.veiculo ?? "Google Notícias").slice(0, 60),
      url: /^https?:\/\//.test(item.link) ? item.link : null,
      origem: "noticia",
      confianca: "confirmado",
      severidade: classe.severidade,
      id_externo: item.guid.slice(0, 200),
    });
  }
  return filtrarValidas("Notícias", candidatas, agora);
}

export async function coletarNoticias(agora: Date): Promise<Coleta> {
  const xml = await baixarTexto(URL_NOTICIAS, { headers: { "User-Agent": "to-saindo/0.1 (coletor de noticias)" } });
  return lerNoticias(xml, agora);
}
