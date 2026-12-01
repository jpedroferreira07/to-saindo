import { normalizar } from "./bairros";
import { CAPITAL_IBGE, MUNICIPIOS, type Municipio } from "./municipios-dados";

export { MUNICIPIOS } from "./municipios-dados";
export type { Municipio, RegiaoRJ } from "./municipios-dados";

const POR_IBGE = new Map(MUNICIPIOS.map((m) => [m.ibge, m]));
const POR_SLUG = new Map(MUNICIPIOS.map((m) => [m.slug, m]));
const POR_NOME = new Map(MUNICIPIOS.map((m) => [normalizar(m.nome), m]));

/** A cidade do Rio de Janeiro: tem bairros próprios (`BAIRROS`) e o Alerta Rio. */
export const CAPITAL: Municipio = POR_IBGE.get(CAPITAL_IBGE)!;

export function municipioPorIbge(codigo: number): Municipio | null {
  return POR_IBGE.get(codigo) ?? null;
}

export function municipioPorSlug(slug: string | null): Municipio | null {
  return slug ? (POR_SLUG.get(slug) ?? null) : null;
}

/** Compara sem acento, sem caixa e sem espaços sobrando ("NITERÓI" acha Niterói). */
export function municipioPorNome(texto: string): Municipio | null {
  return POR_NOME.get(normalizar(texto)) ?? null;
}
