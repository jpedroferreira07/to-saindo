import { BAIRROS, normalizar, type Bairro } from "./bairros";
import type { Evento } from "./eventos";
import { CAPITAL, municipioPorSlug, type Municipio } from "./municipios";
import type { Regiao } from "./regiao";
import { ehTipo, type EventoTipo } from "./tipos";

export type Aba = "mapa" | "feed" | "assistente";

/** Estado compartilhado entre as abas. Vive na URL (`?aba=feed&cidade=niteroi&bairro=icarai&tipos=chuva,buraco`) para dar para compartilhar. */
export interface Filtros {
  aba: Aba;
  /** Slug do município (`niteroi`, `macae`). null é a capital: assim os links antigos (`?bairro=tijuca`) seguem valendo. */
  cidade: string | null;
  /** Slug do bairro (`tijuca`, `campo-grande`) ou null para a cidade toda. */
  bairro: string | null;
  tipos: EventoTipo[];
}

export const FILTROS_PADRAO: Filtros = { aba: "mapa", cidade: null, bairro: null, tipos: [] };

export function slugDoBairro(nome: string): string {
  return normalizar(nome).replace(/ /g, "-");
}

export function bairroPorSlug(slug: string | null): Bairro | null {
  if (!slug) return null;
  return BAIRROS.find((b) => slugDoBairro(b.nome) === slug) ?? null;
}

interface FonteDeParametros {
  get(nome: string): string | null;
}

/** Lê os filtros da URL. Qualquer valor estranho cai no padrão (a URL é entrada não confiável). */
export function lerFiltros(params: FonteDeParametros): Filtros {
  const pedida = params.get("aba");
  const aba: Aba = pedida === "feed" || pedida === "assistente" ? pedida : "mapa";
  // Só município que existe vale; a capital é o padrão e não precisa ficar na URL.
  const pedidaCidade = params.get("cidade");
  const municipio = pedidaCidade && /^[a-z0-9-]{2,60}$/.test(pedidaCidade) ? municipioPorSlug(pedidaCidade) : null;
  const cidade = municipio && municipio.ibge !== CAPITAL.ibge ? municipio.slug : null;
  const slug = params.get("bairro");
  const bairro = slug && /^[a-z0-9-]{2,60}$/.test(slug) ? slug : null;
  const tipos = (params.get("tipos") ?? "")
    .split(",")
    .filter(ehTipo)
    .filter((t, i, todos) => todos.indexOf(t) === i);
  return { aba, cidade, bairro, tipos };
}

/**
 * Monta a query string (sem o `?`). A `aba` só vai quando a pessoa está dentro do app (inclusive no Mapa): é ela que diz em que tela a
 * página abre. Sem `aba`, recarregar volta para a tela inicial; com ela, para a mesma aba.
 */
export function paraQuery(f: Filtros, dentroDoApp = true): string {
  const p = new URLSearchParams();
  if (dentroDoApp) p.set("aba", f.aba);
  if (f.cidade) p.set("cidade", f.cidade);
  if (f.bairro) p.set("bairro", f.bairro);
  if (f.tipos.length > 0) p.set("tipos", f.tipos.join(","));
  return p.toString();
}

/** Município do filtro: `cidade` vazia é a capital. */
export function cidadeDoFiltro(cidade: string | null): Municipio {
  return municipioPorSlug(cidade) ?? CAPITAL;
}

/** Aplica cidade, bairro e tipos. Lista de tipos vazia = todos os tipos; cidade vazia = capital. */
export function filtrarEventos(eventos: readonly Evento[], f: Pick<Filtros, "cidade" | "bairro" | "tipos">): Evento[] {
  const cidade = cidadeDoFiltro(f.cidade).slug;
  return eventos.filter(
    (e) =>
      slugDoBairro(e.municipio) === cidade &&
      (!f.bairro || slugDoBairro(e.bairro) === f.bairro) &&
      (f.tipos.length === 0 || f.tipos.includes(e.tipo)),
  );
}

/** Bairros que o seletor oferece: na capital, a lista fixa; nas outras cidades, só os que têm ocorrência ativa agora. */
export function bairrosDaCidade(eventos: readonly Evento[], cidade: Municipio): string[] {
  if (cidade.ibge === CAPITAL.ibge) return BAIRROS.map((b) => b.nome).sort((a, b) => a.localeCompare(b, "pt-BR"));
  const nomes = new Set(eventos.filter((e) => e.municipio === cidade.nome).map((e) => e.bairro));
  return [...nomes].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

/** Cidade com que o app abre: a de quem já deu a localização e está no estado; senão, a capital. */
export function cidadeInicial(regiao: Regiao | null): Municipio {
  return regiao?.situacao === "dentro" ? regiao.municipio : CAPITAL;
}

/** Do mais novo para o mais antigo, pela hora do ocorrido. */
export function maisNovosPrimeiro(eventos: readonly Evento[]): Evento[] {
  return [...eventos].sort((a, b) => Date.parse(b.inicio) - Date.parse(a.inicio));
}


export interface LocalDoFiltro {
  nome: string;
  lat: number;
  lng: number;
}

/**
 * O bairro escolhido, com nome e centro. Na capital vem da lista fixa; nas outras cidades, do nome da própria cidade
 * ou da média das ocorrências daquele bairro (a fonte dá o nome, não o desenho).
 */
export function bairroDoFiltro(cidade: string | null, bairro: string | null, eventos: readonly Evento[]): LocalDoFiltro | null {
  if (!bairro) return null;
  const m = cidadeDoFiltro(cidade);
  if (m.ibge === CAPITAL.ibge) return bairroPorSlug(bairro);
  if (bairro === m.slug) return { nome: m.nome, lat: m.lat, lng: m.lng };
  const deles = eventos.filter((e) => e.municipio === m.nome && slugDoBairro(e.bairro) === bairro);
  if (deles.length === 0) return null;
  const media = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
  return { nome: deles[0].bairro, lat: media(deles.map((e) => e.lat)), lng: media(deles.map((e) => e.lng)) };
}

/** Onde aconteceu, para os cartões: "Tijuca" na capital, "Icaraí · Niterói" nas outras cidades (só a cidade quando o bairro é ela). */
export function localDoEvento(e: Pick<Evento, "bairro" | "municipio">): string {
  if (e.municipio === CAPITAL.nome || e.bairro === e.municipio) return e.bairro;
  return `${e.bairro} · ${e.municipio}`;
}
