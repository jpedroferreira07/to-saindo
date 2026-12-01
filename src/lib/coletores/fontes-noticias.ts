import type { RegiaoRJ } from "../municipios";

/**
 * De onde vêm as notícias. Cada fonte é um feed RSS:
 * - jornal (`agregador: false`): veículo do próprio estado, o assunto quase sempre é local;
 * - agregador (`agregador: true`): busca do Google Notícias ou agência nacional, que traz cidades de mesmo nome de outros estados.
 * A ordem importa: quando a mesma notícia vem de duas fontes, vale a primeira da lista (jornal local antes do agregador).
 */
export interface FonteNoticia {
  nome: string;
  url: string;
  regiao: RegiaoRJ | "Estado";
  agregador: boolean;
  /** Só a busca da capital: a consulta já exige "Rio de Janeiro", então um bairro da lista basta para localizar. */
  capital?: boolean;
}

const TERMOS = [
  "tiroteio", "baleado", "assalto", "arrastão", "acidente", "atropelamento",
  "alagamento", "enchente", "deslizamento", "árvore", "interdição", "interditada", "engarrafamento", "metrô", "BRT", "SuperVia",
];

/** Busca do Google Notícias das últimas 24 h. O Google ignora esse filtro em buscas longas; o coletor confere a data de novo. */
function google(consulta: string): string {
  return (
    "https://news.google.com/rss/search?" +
    new URLSearchParams({ q: `${consulta} when:1d`, hl: "pt-BR", gl: "BR", ceid: "BR:pt-419" }).toString()
  );
}

const porCidades = (cidades: readonly string[]) => google(`(${cidades.map((c) => (c.includes(" ") ? `"${c}"` : c)).join(" OR ")}) (${TERMOS.join(" OR ")})`);

export const FONTE_CAPITAL: FonteNoticia = {
  nome: "Google Notícias",
  url: google(`"Rio de Janeiro" (${TERMOS.join(" OR ")})`),
  regiao: "Metropolitana",
  agregador: true,
  capital: true,
};

export const FONTES_NOTICIAS: readonly FonteNoticia[] = [
  { nome: "O São Gonçalo", url: "https://www.osaogoncalo.com.br/feed", regiao: "Leste", agregador: false },
  { nome: "O Fluminense", url: "https://www.ofluminense.com.br/feed", regiao: "Leste", agregador: false },
  { nome: "Enfoco", url: "https://enfoco.com.br/feed", regiao: "Baixada", agregador: false },
  { nome: "G1 Região Serrana", url: "https://g1.globo.com/rss/g1/rj/regiao-serrana/", regiao: "Serrana", agregador: false },
  { nome: "Tribuna de Petrópolis", url: "https://www.tribunadepetropolis.com.br/feed/", regiao: "Serrana", agregador: false },
  { nome: "G1 Região dos Lagos", url: "https://g1.globo.com/rss/g1/rj/regiao-dos-lagos/", regiao: "Lagos", agregador: false },
  { nome: "RC24h", url: "https://rc24h.com.br/feed/", regiao: "Lagos", agregador: false },
  { nome: "Diário do Vale", url: "https://diariodovale.com.br/feed/", regiao: "Sul", agregador: false },
  { nome: "Terceira Via", url: "https://www.jornalterceiravia.com.br/feed", regiao: "Norte", agregador: false },
  { nome: "Agência Brasil", url: "https://agenciabrasil.ebc.com.br/rss/ultimasnoticias/feed.xml", regiao: "Estado", agregador: true },
  FONTE_CAPITAL,
  {
    nome: "Google Notícias",
    url: porCidades(["Duque de Caxias", "Nova Iguaçu", "Belford Roxo", "São João de Meriti", "Nilópolis", "Mesquita", "Queimados", "Japeri", "Magé"]),
    regiao: "Baixada",
    agregador: true,
  },
  { nome: "Google Notícias", url: porCidades(["Niterói", "São Gonçalo", "Itaboraí", "Maricá"]), regiao: "Leste", agregador: true },
  { nome: "Google Notícias", url: porCidades(["Petrópolis", "Teresópolis", "Nova Friburgo"]), regiao: "Serrana", agregador: true },
  { nome: "Google Notícias", url: porCidades(["Cabo Frio", "Araruama", "Búzios", "Rio das Ostras", "São Pedro da Aldeia"]), regiao: "Lagos", agregador: true },
  { nome: "Google Notícias", url: porCidades(["Campos dos Goytacazes", "Macaé", "São João da Barra"]), regiao: "Norte", agregador: true },
  { nome: "Google Notícias", url: porCidades(["Volta Redonda", "Barra Mansa", "Resende", "Angra dos Reis", "Paraty"]), regiao: "Sul", agregador: true },
  { nome: "Google Notícias", url: porCidades(["Itaperuna", "Santo Antônio de Pádua", "Miracema"]), regiao: "Noroeste", agregador: true },
];
