import { z } from "zod";

/** Linha de `routes` (supabase/migrations/20261128124000_contas_e_rotas.sql). Entrada do banco é não confiável: validada. */
export const RotaSchema = z.object({
  id: z.uuid(),
  user_id: z.uuid(),
  nome: z.string(),
  origem_nome: z.string(),
  origem_lat: z.number(),
  origem_lng: z.number(),
  destino_nome: z.string(),
  destino_lat: z.number(),
  destino_lng: z.number(),
  chegada: z.string(),
  dias: z.array(z.number().int().min(0).max(6)),
  modo: z.enum(["carro", "moto", "bike", "a_pe"]),
  ativa: z.boolean(),
});
export type Rota = z.infer<typeof RotaSchema>;

/** Resultado de uma consulta ao OpenRouteService. A duração NÃO inclui trânsito em tempo real. */
export interface RotaCalculada {
  /** Pontos [lat, lng] da linha. */
  linha: ReadonlyArray<readonly [number, number]>;
  distancia_m: number;
  duracao_min: number;
  /** Nome das vias principais, ex.: "Linha Amarela e Avenida Brasil". */
  caminho: string;
}

/**
 * Regra (2026-12-15): o app pode dizer que uma região é de risco, mas só com dado: o texto precisa trazer quantas ocorrências
 * e de que tipo ("5 assaltos nas últimas 24 h"). Rótulo solto fica barrado. Rotular a comunidade ou as pessoas nunca vale.
 */
const ROTULO_DE_RISCO = /bairro perigoso|bairro de risco|[áa]rea de risco|[áa]rea perigosa|regi[aã]o perigosa|regi[aã]o de risco/i;
const ROTULO_DE_PESSOAS = /comunidade perigosa|evite a comunidade|moradores (?:s[aã]o )?perigosos/i;
const DADO_DE_OCORRENCIA = /\b\d+\s+(?:ocorr[eê]ncias?|tiroteios?|assaltos?|acidentes?|alagamentos?|registros?|casos?|reportes?|disparos?)/i;

/** Verdadeiro quando o texto rotula risco sem dado que o sustente, ou rotula comunidade ou pessoas. */
export function rotulaRiscoSemDado(texto: string): boolean {
  if (ROTULO_DE_PESSOAS.test(texto)) return true;
  return ROTULO_DE_RISCO.test(texto) && !DADO_DE_OCORRENCIA.test(texto);
}

/** Saída final do agente (ou da regra), validada com zod antes de ir ao banco (docs/PLANO-APP.md, 14.3). */
export const RecomendacaoSchema = z.object({
  rota_id: z.uuid(),
  sair_as: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/),
  caminho: z.string().trim().min(1).max(120),
  duracao_min: z.number().int().min(1).max(600),
  folga_min: z.number().int().min(0).max(240),
  resumo: z
    .string()
    .trim()
    .min(10)
    .max(280)
    .refine((t) => !rotulaRiscoSemDado(t), "Texto rotula risco sem citar quantas ocorrências"),
  ocorrencias_consideradas: z.array(z.string().min(1)).max(20),
});
export type Recomendacao = z.infer<typeof RecomendacaoSchema>;

export type GeradaPor = "agente" | "regra";
