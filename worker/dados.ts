import type { SupabaseClient } from "@supabase/supabase-js";
import { lerLinhaDoBanco, type Evento } from "../src/lib/eventos";
import { RotaSchema, type GeradaPor, type Recomendacao, type Rota } from "./tipos";

/** Acesso ao Supabase com a chave de serviço. Toda linha lida é validada: o banco também é entrada não confiável. */

export async function rotasAtivas(db: SupabaseClient): Promise<Rota[]> {
  const { data, error } = await db.from("routes").select("*").eq("ativa", true);
  if (error) throw new Error(`Ler rotas: ${error.message}`);
  const rotas: Rota[] = [];
  for (const linha of data ?? []) {
    const r = RotaSchema.safeParse(linha);
    if (r.success) rotas.push(r.data);
    else console.warn(`[worker] rota ${String((linha as { id?: unknown }).id)} ignorada: formato inválido`);
  }
  return rotas;
}

export interface EventoComCriacao {
  evento: Evento;
  /** Quando entrou no banco (ISO). Serve para saber se é posterior à primeira recomendação. */
  criadoEm: string;
}

export async function eventosAtivos(db: SupabaseClient, agora: Date): Promise<EventoComCriacao[]> {
  const { data, error } = await db
    .from("events")
    .select("*")
    .gt("expira_em", agora.toISOString())
    .order("inicio", { ascending: false })
    .limit(500);
  if (error) throw new Error(`Ler ocorrências: ${error.message}`);
  const lista: EventoComCriacao[] = [];
  for (const linha of data ?? []) {
    const evento = lerLinhaDoBanco(linha);
    const criadoEm = (linha as { criado_em?: unknown }).criado_em;
    if (evento) lista.push({ evento, criadoEm: typeof criadoEm === "string" ? criadoEm : evento.inicio });
  }
  return lista;
}

export interface RecomendacaoExistente {
  id: string;
  versao: number;
  criado_em: string;
  ocorrencias: string[];
  enviada_em: string | null;
}

export async function recomendacoesDoDia(db: SupabaseClient, rotaId: string, dia: string): Promise<RecomendacaoExistente[]> {
  const { data, error } = await db
    .from("recommendations")
    .select("id, versao, criado_em, ocorrencias, enviada_em")
    .eq("route_id", rotaId)
    .eq("dia", dia);
  if (error) throw new Error(`Ler recomendações: ${error.message}`);
  return (data ?? []) as RecomendacaoExistente[];
}

/**
 * Grava a recomendação. Devolve o id, ou null se já existia (rota, dia e versão são únicos: duas rodadas
 * ao mesmo tempo nunca geram dois avisos).
 */
export async function gravarRecomendacao(
  db: SupabaseClient,
  rota: Pick<Rota, "id" | "user_id">,
  dia: string,
  versao: 1 | 2,
  rec: Recomendacao,
  geradaPor: GeradaPor,
): Promise<string | null> {
  const { data, error } = await db
    .from("recommendations")
    .insert({
      route_id: rota.id,
      user_id: rota.user_id,
      dia,
      versao,
      sair_as: rec.sair_as,
      caminho: rec.caminho,
      duracao_min: rec.duracao_min,
      folga_min: rec.folga_min,
      resumo: rec.resumo,
      ocorrencias: rec.ocorrencias_consideradas,
      gerada_por: geradaPor,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return null;
    throw new Error(`Gravar recomendação: ${error.message}`);
  }
  return (data as { id: string }).id;
}

/** Reserva o envio: só quem consegue trocar enviada_em de null para agora pode avisar. Garante no máximo um aviso. */
export async function reservarEnvio(db: SupabaseClient, recomendacaoId: string, agora: Date): Promise<boolean> {
  const { data, error } = await db
    .from("recommendations")
    .update({ enviada_em: agora.toISOString() })
    .eq("id", recomendacaoId)
    .is("enviada_em", null)
    .select("id");
  if (error) throw new Error(`Reservar envio: ${error.message}`);
  return (data ?? []).length === 1;
}
