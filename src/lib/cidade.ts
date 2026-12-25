import { z } from "zod";

/**
 * Situação da cidade do Rio segundo o Centro de Operações (COR): estágio operacional (1 a 5) e nível de calor (1 a 5).
 * Não é ocorrência: não tem lugar no mapa e vale para a capital inteira, por isso vira aviso no topo e não linha em `events`.
 */
export type Nivel = 1 | 2 | 3 | 4 | 5;

export interface SituacaoDaCidade {
  estagio: { nivel: Nivel; desde: string | null } | null;
  calor: { nivel: Nivel } | null;
}

const esquemaNivel = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]);
const esquemaSituacao = z.object({
  estagio: z.object({ nivel: esquemaNivel, desde: z.string().datetime({ offset: true }).nullable() }).nullable(),
  calor: z.object({ nivel: esquemaNivel }).nullable(),
});

function nivelDe(texto: string, palavra: string): Nivel | null {
  const m = new RegExp(`^\\s*${palavra}\\s+([1-5])\\s*$`, "i").exec(texto);
  return m ? (Number(m[1]) as Nivel) : null;
}

/** `{"estagio":"Estágio 2","inicio":"2026-12-19T20:05:14Z",...}`. Null se o formato mudou. */
export function lerEstagio(json: unknown): SituacaoDaCidade["estagio"] {
  const r = z.object({ estagio: z.string(), inicio: z.unknown() }).safeParse(json);
  const nivel = r.success ? nivelDe(r.data.estagio, "est[áa]gio") : null;
  if (!r.success || !nivel) return null;
  const desde = z.string().datetime({ offset: true }).safeParse(r.data.inicio);
  return { nivel, desde: desde.success ? desde.data : null };
}

/** `"calor 5"`. Null se o formato mudou. */
export function lerCalor(json: unknown): SituacaoDaCidade["calor"] {
  const nivel = typeof json === "string" ? nivelDe(json, "calor") : null;
  return nivel ? { nivel } : null;
}

/** Valida a resposta de `/api/cidade` no aparelho. */
export function lerSituacao(json: unknown): SituacaoDaCidade | null {
  const r = esquemaSituacao.safeParse(json);
  return r.success ? r.data : null;
}

/** Estágio 1 é a rotina normal; no calor, 1 e 2 são rotina ou previsão de um ou dois dias quentes. */
const ESTAGIO_MINIMO = 2;
const CALOR_MINIMO = 3;

/** Só a parte que foge do normal. Null quando não há o que avisar: aviso permanente ninguém lê. */
export function situacaoRelevante(s: SituacaoDaCidade | null): SituacaoDaCidade | null {
  const estagio = s?.estagio && s.estagio.nivel >= ESTAGIO_MINIMO ? s.estagio : null;
  const calor = s?.calor && s.calor.nivel >= CALOR_MINIMO ? s.calor : null;
  return estagio || calor ? { estagio, calor } : null;
}

/** O que cada nível quer dizer, resumido das páginas do COR (cor.rio/estagios-operacionais-da-cidade e cor.rio/niveis-de-calor). */
export const SIGNIFICADO_ESTAGIO: Record<Nivel, string> = {
  1: "Rotina normal.",
  2: "Há risco de ocorrências que mudem a rotina da cidade.",
  3: "Já há impacto em parte da cidade.",
  4: "Há impacto grave em boa parte da cidade.",
  5: "O impacto passa da capacidade de resposta da cidade.",
};

export const SIGNIFICADO_CALOR: Record<Nivel, string> = {
  1: "Sem previsão de calor alto.",
  2: "Índice de calor de 36 °C a 40 °C por um ou dois dias.",
  3: "Índice de calor de 36 °C a 40 °C, com previsão de continuar.",
  4: "Índice de calor de 40 °C a 44 °C, com previsão de continuar.",
  5: "Índice de calor acima de 44 °C, o nível mais alto.",
};
