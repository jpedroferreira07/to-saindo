/** Tipos de ocorrência, categorias e confiança (docs/PLANO-APP.md, seção 6). */

export type Categoria = "seguranca" | "mobilidade" | "clima" | "zeladoria" | "geral";

export type EventoTipo =
  | "tiroteio"
  | "assalto"
  | "transito"
  | "acidente"
  | "transporte"
  | "chuva"
  | "alagamento"
  | "arvore_caida"
  | "luz_queimada"
  | "buraco"
  | "outro";

export type Confianca = "oficial" | "confirmado" | "relato";
export type Origem = "oficial" | "noticia" | "usuario";

export interface InfoTipo {
  rotulo: string;
  categoria: Categoria;
  /** Validade em horas, contada da hora do ocorrido. */
  validadeH: number;
}

export const TIPOS: Record<EventoTipo, InfoTipo> = {
  tiroteio: { rotulo: "Tiroteio registrado", categoria: "seguranca", validadeH: 3 },
  assalto: { rotulo: "Assalto", categoria: "seguranca", validadeH: 3 },
  transito: { rotulo: "Trânsito", categoria: "mobilidade", validadeH: 2 },
  acidente: { rotulo: "Acidente", categoria: "mobilidade", validadeH: 2 },
  transporte: { rotulo: "Transporte", categoria: "mobilidade", validadeH: 3 },
  chuva: { rotulo: "Chuva", categoria: "clima", validadeH: 6 },
  alagamento: { rotulo: "Alagamento", categoria: "clima", validadeH: 6 },
  arvore_caida: { rotulo: "Árvore caída", categoria: "zeladoria", validadeH: 24 },
  luz_queimada: { rotulo: "Luz queimada", categoria: "zeladoria", validadeH: 72 },
  buraco: { rotulo: "Buraco na pista", categoria: "zeladoria", validadeH: 72 },
  outro: { rotulo: "Outra ocorrência", categoria: "geral", validadeH: 6 },
};

export const LISTA_TIPOS = Object.keys(TIPOS) as EventoTipo[];

export const ROTULO_CATEGORIA: Record<Categoria, string> = {
  seguranca: "Segurança",
  mobilidade: "Mobilidade",
  clima: "Clima",
  zeladoria: "Zeladoria",
  geral: "Geral",
};

/**
 * Cor de cada categoria no modo escuro (identidade visual, src/styles/tokens.css). Nunca é o único sinal: sempre vem com ícone e rótulo.
 * Serve ao que não lê CSS (canvas e estilo do mapa, cenas escuras). Na interface, use COR_CATEGORIA_CSS, que segue o tema claro e o escuro.
 */
export const COR_CATEGORIA: Record<Categoria, string> = {
  seguranca: "#ff5f57",
  mobilidade: "#ffa23a",
  clima: "#4fa8ff",
  zeladoria: "#3fc98a",
  geral: "#a3acb9",
};

/** A mesma cor como variável CSS (--cat-*): muda sozinha com o tema. */
export const COR_CATEGORIA_CSS: Record<Categoria, string> = {
  seguranca: "var(--cat-seguranca)",
  mobilidade: "var(--cat-mobilidade)",
  clima: "var(--cat-clima)",
  zeladoria: "var(--cat-zeladoria)",
  geral: "var(--cat-geral)",
};

/** Cor da rota no mapa (e dos pontos A e B): o magenta da marca, a cor de "você", fora das categorias. */
export const COR_ROTA = "#ff5cb8";

export const CONFIANCA_ROTULO: Record<Confianca, string> = {
  oficial: "oficial",
  confirmado: "confirmado",
  relato: "não confirmado",
};

export function ehTipo(valor: unknown): valor is EventoTipo {
  return typeof valor === "string" && valor in TIPOS;
}

export function ehConfianca(valor: unknown): valor is Confianca {
  return valor === "oficial" || valor === "confirmado" || valor === "relato";
}

export function categoriaDo(tipo: EventoTipo): Categoria {
  return TIPOS[tipo].categoria;
}
