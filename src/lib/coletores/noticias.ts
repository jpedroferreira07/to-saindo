import { CAPITAL, MUNICIPIOS, type Municipio } from "../municipios";
import { BAIRROS, normalizar, type Bairro } from "../bairros";
import { classificar } from "../classificar";
import type { EventoTipo } from "../tipos";

export { classificar };
import { baixarTexto, expiraEm, filtrarValidas, textoDoXml, type Coleta } from "./comum";
import { FONTES_NOTICIAS, FONTE_CAPITAL, type FonteNoticia } from "./fontes-noticias";

/**
 * Notícias do estado do RJ: jornais regionais e buscas do Google Notícias por região (docs/PLANO-ESTADO-RJ.md, seção 6.3).
 * Classificação por palavras-chave até a triagem pelo agente entrar (docs/PLANO-APP.md, seção 7.2).
 * Notícia sem município identificável é descartada: errar o lugar é pior que perder a notícia.
 */

/** Notícia com mais de 24 horas é história, não alerta, qualquer que seja o tipo. */
export const MAX_IDADE_H = 24;

/**
 * Por quantas horas depois de publicada uma notícia vale como ocorrência. É mais que a validade do tipo, porque o jornal
 * publica depois do fato, mas não um dia inteiro: um assalto das 8h não pode seguir no mapa à noite como se fosse agora.
 * Trânsito e alagamento ganham mais tempo: a via interditada de manhã costuma seguir assim à tarde.
 * Tipo fora desta tabela (árvore 24 h, luz e buraco 72 h) usa a própria validade.
 */
const JANELA_NOTICIA_H: Partial<Record<EventoTipo, number>> = {
  tiroteio: 6,
  assalto: 6,
  acidente: 6,
  transporte: 6,
  transito: 12,
  chuva: 12,
  alagamento: 12,
  outro: 12,
};

/** Validade de uma ocorrência vinda de notícia: a do tipo ou a janela acima, o que for mais tarde. */
export function expiraNoticia(tipo: EventoTipo, publicadoEm: string): string {
  const doTipo = Date.parse(expiraEm(tipo, publicadoEm));
  const janela = Date.parse(publicadoEm) + (JANELA_NOTICIA_H[tipo] ?? 0) * 3_600_000;
  return new Date(Math.max(doTipo, janela)).toISOString();
}

/** Outros estados que a busca costuma trazer. Cidade do RJ nunca entra aqui: ela é um município válido. */
const FORA_DE_ESTADO = /\b(sp|sao paulo|minas gerais|minas|mg|bahia|manaus|recife|bh|df|brasilia|ms|goias|mato grosso|santa catarina|parana|ceara|pernambuco|espirito santo|sao goncalo do amarante)\b/;

/** "Centro" e "Rodoviária" aparecem em notícias de qualquer cidade; só valem com outro sinal do Rio. */
const AMBIGUOS = new Set(["centro", "rodoviaria"]);
const INDICE = BAIRROS.map((b) => ({ bairro: b, chave: normalizar(b.nome) }))
  .filter((i) => i.chave.length >= 4)
  .sort((a, b) => b.chave.length - a.chave.length);

/** Acha o bairro da capital citado no texto, como palavra inteira. O nome mais longo ganha ("Ilha do Governador" antes de "Ilha"). */
function acharBairro(textoNormalizado: string, ignorarAmbiguos = false): { bairro: Bairro; indice: number } | null {
  for (const { bairro, chave } of INDICE) {
    const ambiguo = AMBIGUOS.has(chave);
    if (ambiguo && (ignorarAmbiguos || !/\b(rio|carioca)\b/.test(textoNormalizado))) continue;
    const m = new RegExp(`\\b${chave}\\b`).exec(textoNormalizado);
    if (m) return { bairro, indice: m.index };
  }
  return null;
}

export function bairroCitado(textoNormalizado: string): Bairro | null {
  return acharBairro(textoNormalizado)?.bairro ?? null;
}

/** Nomes de município que são também sobrenome, palavra comum ou cidade de outro estado: só valem com "RJ", "fluminense" etc. no texto. */
const AMBIGUOS_FORTES = new Set(["mendes", "carmo", "cordeiro", "resende", "vassouras", "sumidouro", "queimados", "valenca", "rio claro", "sapucaia", "miracema", "natividade", "mesquita", "areal"]);
/** Nomes que só se repetem em outros estados: valem em jornal do estado, mas não em agregador, sem sinal do RJ. */
const AMBIGUOS_FRACOS = new Set(["paraiba do sul", "porto real", "italva", "varre sai", "porciuncula", "bom jardim", "silva jardim", "cantagalo", "pirai", "macuco", "quatis", "itatiaia"]);
const CONTEXTO_RJ = /\b(rj|rio de janeiro|estado do rio|fluminense|baixada|carioca|zona (norte|sul|oeste))\b/;
const CONTEXTO_CARIOCA = /\b(carioca|capital|rio de janeiro|zona (norte|sul|oeste))\b/;

const NOMES_MUNICIPIOS = MUNICIPIOS.filter((m) => m.ibge !== CAPITAL.ibge)
  .map((m) => ({ municipio: m, chave: normalizar(m.nome) }))
  .sort((a, b) => b.chave.length - a.chave.length)
  .map((n) => ({ ...n, padrao: new RegExp(`\\b${n.chave}\\b`, "g") }));

export interface LocalCitado {
  municipio: Municipio;
  bairro: string;
  lat: number;
  lng: number;
}

/**
 * Onde a notícia aconteceu, só pelo título. Vale o primeiro lugar citado:
 * - município do estado (o nome mais longo ganha: "Rio das Ostras" antes de "Rio"); o "bairro" é o nome da cidade e o ponto, o centro dela;
 * - capital, só se citar um bairro da lista e a busca for a da capital ou o texto tiver sinal carioca. "Rio de Janeiro" sozinho é o estado.
 * Nomes ambíguos exigem contexto do RJ. Outros estados e notícias sem lugar claro dão `null`.
 */
export function municipioCitado(textoNormalizado: string, fonte: FonteNoticia): LocalCitado | null {
  const t = textoNormalizado;
  if (FORA_DE_ESTADO.test(t)) return null;
  const temContextoRJ = CONTEXTO_RJ.test(t);
  let melhor: { indice: number; local: LocalCitado } | null = null;
  let achouMunicipio = false;
  for (const { municipio, chave, padrao } of NOMES_MUNICIPIOS) {
    // "Rio Paraíba do Sul", "rio Macaé": é o curso d'água, não a cidade. Vale a primeira citação que não vem depois de "rio".
    const m = [...t.matchAll(padrao)].find((x) => !/\brio $/.test(t.slice(0, x.index)));
    if (!m) continue;
    if (AMBIGUOS_FORTES.has(chave) && !temContextoRJ) continue;
    if (AMBIGUOS_FRACOS.has(chave) && !temContextoRJ && fonte.agregador) continue;
    achouMunicipio = true;
    if (!melhor || m.index < melhor.indice) melhor = { indice: m.index, local: { municipio, bairro: municipio.nome, lat: municipio.lat, lng: municipio.lng } };
  }
  // "Centro" e "Rodoviária" valem só sem outra cidade citada (senão "Centro de Rio das Ostras" iria para a capital).
  const doBairro = acharBairro(t, achouMunicipio);
  if (doBairro && (fonte.capital || CONTEXTO_CARIOCA.test(t)) && (!melhor || doBairro.indice < melhor.indice)) {
    const { bairro } = doBairro;
    melhor = { indice: doBairro.indice, local: { municipio: CAPITAL, bairro: bairro.nome, lat: bairro.lat, lng: bairro.lng } };
  }
  return melhor?.local ?? null;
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
 * Notícia vira ocorrência só se: é recente, casa um tipo e cita um lugar do estado (ver `municipioCitado`).
 * A coordenada é o centro do bairro (capital) ou da cidade, e a descrição diz que é aproximada.
 * Devolve as linhas candidatas, ainda sem a validação final; repetidas (mesmo tipo e lugar) ficam só a primeira.
 */
export function candidatasDeNoticias(xml: string, agora: Date, fonte: FonteNoticia = FONTE_CAPITAL): unknown[] {
  const candidatas: Record<string, unknown>[] = [];
  const vistos = new Set<string>();
  for (const item of lerRss(xml)) {
    const idadeH = (agora.getTime() - Date.parse(item.publicadoEm)) / 3_600_000;
    if (idadeH > MAX_IDADE_H || idadeH < -1) continue;
    const classe = classificar(item.titulo);
    const local = classe ? municipioCitado(normalizar(item.titulo), fonte) : null;
    if (!classe || !local) continue;
    const expira = expiraNoticia(classe.tipo, item.publicadoEm);
    if (Date.parse(expira) <= agora.getTime()) continue;
    // A mesma notícia reproduzida por vários veículos: fica só a primeira por tipo e lugar.
    const chave = `${classe.tipo}|${local.municipio.ibge}|${local.bairro}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    candidatas.push({
      tipo: classe.tipo,
      titulo: item.titulo.slice(0, 140),
      descricao:
        local.municipio.ibge === CAPITAL.ibge
          ? "Localização aproximada (centro do bairro citado na notícia)."
          : "Localização aproximada (centro da cidade citada na notícia).",
      lat: local.lat,
      lng: local.lng,
      bairro: local.bairro,
      municipio: local.municipio.nome,
      municipio_ibge: local.municipio.ibge,
      inicio: item.publicadoEm,
      expira_em: expira,
      fonte: (item.veiculo ?? fonte.nome).slice(0, 60),
      url: /^https?:\/\//.test(item.link) ? item.link : null,
      origem: "noticia",
      confianca: "confirmado",
      severidade: classe.severidade,
      id_externo: item.guid.slice(0, 200),
    });
  }
  return candidatas;
}

/** Uma fonte só, já validada (usado nos testes e para conferir um feed isolado). */
export function lerNoticias(xml: string, agora: Date, fonte: FonteNoticia = FONTE_CAPITAL): Coleta {
  return filtrarValidas("Notícias", candidatasDeNoticias(xml, agora, fonte), agora);
}

type Baixar = (url: string, init?: RequestInit) => Promise<string>;

/**
 * Baixa todas as fontes ao mesmo tempo (cada uma com o próprio limite de tempo) e junta o resultado.
 * Uma fonte fora do ar vira aviso e as outras seguem; só se todas falharem a coleta inteira é erro.
 * Notícia repetida entre fontes (mesmo tipo e lugar) fica com a da fonte que vem primeiro na lista.
 */
export async function coletarNoticias(agora: Date, fontes: readonly FonteNoticia[] = FONTES_NOTICIAS, baixar: Baixar = baixarTexto): Promise<Coleta> {
  const resultados = await Promise.allSettled(
    fontes.map(async (f) => candidatasDeNoticias(await baixar(f.url, { headers: { "User-Agent": "to-saindo/0.1 (coletor de noticias)" } }), agora, f)),
  );
  const avisos: string[] = [];
  const todas: Record<string, unknown>[] = [];
  resultados.forEach((r, i) => {
    if (r.status === "fulfilled") todas.push(...(r.value as Record<string, unknown>[]));
    else avisos.push(`${fontes[i].nome} (${fontes[i].regiao}): ${r.reason instanceof Error ? r.reason.message : String(r.reason)}`);
  });
  if (avisos.length === fontes.length) throw new Error(`Notícias: todas as fontes falharam (${avisos.join("; ")})`);
  const vistos = new Set<string>();
  const unicas = todas.filter((c) => {
    const chave = `${c.tipo}|${c.municipio_ibge}|${c.bairro}`;
    if (vistos.has(chave)) return false;
    vistos.add(chave);
    return true;
  });
  return { ...filtrarValidas("Notícias", unicas, agora), avisos };
}
