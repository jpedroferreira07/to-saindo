import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { LIMITE_TEXTO, MIN_TEXTO, resolverBairroMaisPerto, tituloDoReporte } from "../api";
import { distanciaKm } from "../geo";
import { municipioDoPonto } from "../municipio-do-ponto";
import { CAPITAL, type Municipio } from "../municipios";
import { LISTA_TIPOS, TIPOS, type EventoTipo } from "../tipos";

/**
 * POST /api/reportes (docs/PLANO-APP.md, seções 7.1 e 9).
 *
 * O PiAgent roda FORA da Vercel (worker/), então esta rota não espera pelo agente. Ela faz o caminho rápido e seguro:
 *  1. valida a entrada e aplica o limite (5 reportes por aparelho e por IP a cada 10 min);
 *  2. se já existe uma ocorrência do mesmo tipo a até 300 m nas últimas 2 h, soma uma confirmação ("juntar");
 *  3. senão publica como "não confirmado" com título neutro (tipo + rua), SEM o texto livre da pessoa;
 *  4. guarda o texto bruto em `reports` com status "pendente": o worker (worker/triagem.ts) confere, tira dados
 *     pessoais, ajusta tipo e título, ou recusa e retira do mapa.
 */
export const RAIO_JUNTAR_KM = 0.3;
export const JANELA_JUNTAR_MS = 2 * 3_600_000;
export const MAX_POR_JANELA = 5;
export const JANELA_LIMITE_MS = 10 * 60_000;

/** Colunas que o app lê de `events` (as mesmas de /api/ocorrencias). */
export const COLUNAS_EVENTO =
  "id,tipo,categoria,titulo,descricao,lat,lng,bairro,municipio,inicio,expira_em,fonte,url,origem,confianca,severidade,confirmacoes,exemplo";

export const esquemaReporte = z.object({
  texto: z.string().trim().min(MIN_TEXTO).max(LIMITE_TEXTO),
  tipo: z.enum(LISTA_TIPOS as [EventoTipo, ...EventoTipo[]]).optional(),
  lat: z.number(),
  lng: z.number(),
  dispositivo: z.string().trim().min(8).max(64),
});
export type EntradaReporte = z.infer<typeof esquemaReporte>;

/** O endereço que o app mostra NÃO entra aqui: o servidor resolve a rua sozinho (quem chama passa o resultado). */
export interface EnderecoConfiavel {
  rua?: string;
  bairro?: string;
}

export interface LinhaEvento {
  id: string;
  tipo: string;
  lat: number;
  lng: number;
  inicio: string;
  expira_em: string;
  confirmacoes: number;
  [campo: string]: unknown;
}

export interface NovoEvento {
  tipo: EventoTipo;
  titulo: string;
  lat: number;
  lng: number;
  bairro: string;
  municipio: string;
  municipio_ibge: number;
  inicio: string;
  expira_em: string;
  fonte: string;
  origem: "usuario";
  confianca: "relato";
  severidade: 1;
  confirmacoes: 1;
  exemplo: false;
}

export interface NovoRegistro {
  texto: string;
  tipo_sugerido: string | null;
  lat: number;
  lng: number;
  dispositivo_hash: string;
  ip_hash: string;
  status: "pendente" | "juntado" | "recusado";
  event_id: string | null;
  motivo: string | null;
}

/** O que a rota precisa do banco. Em produção é o Supabase; nos testes, uma versão em memória. */
export interface RepositorioReportes {
  contarRecentes(dispositivoHash: string, ipHash: string, desdeISO: string): Promise<{ dispositivo: number; ip: number }>;
  eventosPerto(tipo: EventoTipo, lat: number, lng: number, desdeISO: string, agoraISO: string): Promise<LinhaEvento[]>;
  autorOuJaConfirmou(eventoId: string, dispositivoHash: string): Promise<boolean>;
  confirmar(evento: LinhaEvento, dispositivoHash: string): Promise<LinhaEvento>;
  criarEvento(evento: NovoEvento): Promise<LinhaEvento>;
  /** Grava o registro e devolve o id dele: é o protocolo que a pessoa usa para acompanhar o reporte. */
  registrar(registro: NovoRegistro): Promise<string>;
  buscarReporte(id: string): Promise<{ status: string; motivo: string | null; event_id: string | null } | null>;
  eventoPorId(id: string): Promise<LinhaEvento | null>;
}

export type RespostaReporte =
  | { status: 200; corpo: { decisao: "publicar" | "juntar" | "recusar"; evento?: LinhaEvento; motivo?: string; protocolo?: string } }
  | { status: 429; corpo: { erro: string } };

/** Hash com sal: o banco guarda só o hash do aparelho e do IP, nunca o valor (LGPD). */
export function hashear(valor: string, sal = process.env.REPORTES_SAL ?? "tosaindo-reportes"): string {
  return createHash("sha256").update(`${sal}:${valor}`).digest("hex");
}

/** Só letras, números e pontuação simples: a rua vem do OpenStreetMap, mas vira título público, então passa por filtro. */
export function limparTrecho(valor: string | undefined, max: number): string | undefined {
  const t = valor?.replace(/[^\p{L}\p{N} .,'ºª/-]/gu, "").replace(/\s+/g, " ").trim().slice(0, max);
  return t && t.length >= 3 ? t : undefined;
}

/** A ocorrência mais perto (até 300 m), do mesmo tipo, ativa e das últimas 2 h. */
export function acharParecido(candidatos: readonly LinhaEvento[], tipo: EventoTipo, lat: number, lng: number, agora: Date): LinhaEvento | null {
  let melhor: LinhaEvento | null = null;
  let menor = RAIO_JUNTAR_KM;
  for (const c of candidatos) {
    if (c.tipo !== tipo) continue;
    if (Date.parse(c.expira_em) <= agora.getTime()) continue;
    if (agora.getTime() - Date.parse(c.inicio) > JANELA_JUNTAR_MS) continue;
    const d = distanciaKm([lat, lng], [c.lat, c.lng]);
    if (d <= menor) {
      menor = d;
      melhor = c;
    }
  }
  return melhor;
}

export function montarEvento(entrada: EntradaReporte, endereco: EnderecoConfiavel | null, agora: Date, municipio: Municipio): NovoEvento {
  const tipo = entrada.tipo ?? "outro";
  const rua = limparTrecho(endereco?.rua, 120);
  // Só a capital tem lista de bairros: nas outras cidades, sem bairro da fonte o bairro é o nome da cidade.
  const bairro =
    limparTrecho(endereco?.bairro, 80) ?? (municipio.ibge === CAPITAL.ibge ? resolverBairroMaisPerto(entrada.lat, entrada.lng) : municipio.nome);
  return {
    tipo,
    // Título só com tipo + rua: o texto livre fica de fora até o agente conferir (privacidade).
    titulo: tituloDoReporte(tipo, rua),
    lat: entrada.lat,
    lng: entrada.lng,
    bairro,
    municipio: municipio.nome,
    municipio_ibge: municipio.ibge,
    inicio: agora.toISOString(),
    expira_em: new Date(agora.getTime() + TIPOS[tipo].validadeH * 3_600_000).toISOString(),
    fonte: "Usuários",
    origem: "usuario",
    confianca: "relato",
    severidade: 1,
    confirmacoes: 1,
    exemplo: false,
  };
}

export async function processarReporte(
  repo: RepositorioReportes,
  entrada: EntradaReporte,
  contexto: { ip: string; endereco: EnderecoConfiavel | null; agora?: Date },
): Promise<RespostaReporte> {
  const agora = contexto.agora ?? new Date();
  const municipio = municipioDoPonto(entrada.lat, entrada.lng);
  if (!municipio) {
    return { status: 200, corpo: { decisao: "recusar", motivo: "O ponto está fora do estado do Rio de Janeiro." } };
  }
  const dispositivoHash = hashear(entrada.dispositivo);
  const ipHash = hashear(contexto.ip);

  const recentes = await repo.contarRecentes(dispositivoHash, ipHash, new Date(agora.getTime() - JANELA_LIMITE_MS).toISOString());
  if (recentes.dispositivo >= MAX_POR_JANELA || recentes.ip >= MAX_POR_JANELA) {
    return { status: 429, corpo: { erro: "Muitos reportes em pouco tempo. Tente de novo em alguns minutos." } };
  }

  const tipo = entrada.tipo ?? "outro";
  const base = { texto: entrada.texto, tipo_sugerido: entrada.tipo ?? null, lat: entrada.lat, lng: entrada.lng, dispositivo_hash: dispositivoHash, ip_hash: ipHash };

  const candidatos = await repo.eventosPerto(tipo, entrada.lat, entrada.lng, new Date(agora.getTime() - JANELA_JUNTAR_MS).toISOString(), agora.toISOString());
  const parecido = acharParecido(candidatos, tipo, entrada.lat, entrada.lng, agora);

  if (parecido) {
    if (await repo.autorOuJaConfirmou(parecido.id, dispositivoHash)) {
      const motivo = "Você já reportou ou confirmou essa ocorrência.";
      await repo.registrar({ ...base, status: "recusado", event_id: parecido.id, motivo });
      return { status: 200, corpo: { decisao: "recusar", motivo } };
    }
    const evento = await repo.confirmar(parecido, dispositivoHash);
    const protocolo = await repo.registrar({ ...base, status: "juntado", event_id: parecido.id, motivo: null });
    return { status: 200, corpo: { decisao: "juntar", evento, protocolo } };
  }

  const evento = await repo.criarEvento(montarEvento(entrada, contexto.endereco, agora, municipio));
  const protocolo = await repo.registrar({ ...base, status: "pendente", event_id: evento.id, motivo: null });
  return { status: 200, corpo: { decisao: "publicar", evento, protocolo } };
}

export interface StatusDoReporte {
  status: "pendente" | "publicado" | "juntado" | "recusado";
  motivo: string | null;
  /** A ocorrência pública ligada ao reporte, enquanto ela valer. Nunca o texto bruto, o aparelho ou o IP. */
  evento: LinhaEvento | null;
}

/** Status de um reporte pelo protocolo (id do registro). Null quando não existe. */
export async function consultarReporte(repo: RepositorioReportes, id: string, agora: Date = new Date()): Promise<StatusDoReporte | null> {
  const r = await repo.buscarReporte(id);
  if (!r) return null;
  const status = (["pendente", "publicado", "juntado", "recusado"] as const).find((s) => s === r.status) ?? "pendente";
  let evento: LinhaEvento | null = null;
  if (status !== "recusado" && r.event_id) {
    const e = await repo.eventoPorId(r.event_id);
    if (e && Date.parse(e.expira_em) > agora.getTime()) evento = e;
  }
  return { status, motivo: status === "recusado" ? r.motivo : null, evento };
}

function ok<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(r.error.message);
  return r.data as T;
}

/** Implementação com o Supabase (chave de serviço: só no servidor). */
export function repositorioSupabase(db: SupabaseClient): RepositorioReportes {
  const contar = async (coluna: "dispositivo_hash" | "ip_hash", valor: string, desde: string) => {
    const { count, error } = await db.from("reports").select("id", { count: "exact", head: true }).eq(coluna, valor).gte("criado_em", desde);
    if (error) throw new Error(error.message);
    return count ?? 0;
  };
  return {
    async contarRecentes(dispositivoHash, ipHash, desde) {
      return { dispositivo: await contar("dispositivo_hash", dispositivoHash, desde), ip: await contar("ip_hash", ipHash, desde) };
    },
    async eventosPerto(tipo, lat, lng, desde, agora) {
      const d = 0.004; // ~440 m: só para o banco filtrar; a distância exata é calculada em acharParecido
      const r = await db
        .from("events")
        .select(COLUNAS_EVENTO)
        .eq("tipo", tipo)
        .gt("expira_em", agora)
        .gte("inicio", desde)
        .gte("lat", lat - d)
        .lte("lat", lat + d)
        .gte("lng", lng - d)
        .lte("lng", lng + d)
        .limit(20);
      return ok<LinhaEvento[]>(r) ?? [];
    },
    async autorOuJaConfirmou(eventoId, dispositivoHash) {
      const autor = await db.from("reports").select("id").eq("event_id", eventoId).eq("dispositivo_hash", dispositivoHash).limit(1);
      const conf = await db.from("confirmations").select("event_id").eq("event_id", eventoId).eq("dispositivo_hash", dispositivoHash).limit(1);
      return (ok<unknown[]>(autor)?.length ?? 0) > 0 || (ok<unknown[]>(conf)?.length ?? 0) > 0;
    },
    async confirmar(evento, dispositivoHash) {
      ok(await db.from("confirmations").insert({ event_id: evento.id, dispositivo_hash: dispositivoHash }));
      // shortcut: soma lida-e-gravada (duas confirmações no mesmo milissegundo contam uma); trocar por uma função SQL se virar problema.
      const r = await db.from("events").update({ confirmacoes: evento.confirmacoes + 1 }).eq("id", evento.id).select(COLUNAS_EVENTO).single();
      return ok<LinhaEvento>(r);
    },
    async criarEvento(evento) {
      return ok<LinhaEvento>(await db.from("events").insert(evento).select(COLUNAS_EVENTO).single());
    },
    async registrar(registro) {
      return ok<{ id: string }>(await db.from("reports").insert(registro).select("id").single()).id;
    },
    async buscarReporte(id) {
      const r = await db.from("reports").select("status,motivo,event_id").eq("id", id).maybeSingle();
      return ok<{ status: string; motivo: string | null; event_id: string | null } | null>(r);
    },
    async eventoPorId(id) {
      return ok<LinhaEvento | null>(await db.from("events").select(COLUNAS_EVENTO).eq("id", id).maybeSingle());
    },
  };
}
