import type { SupabaseClient } from "@supabase/supabase-js";
import type { Evento } from "../src/lib/eventos";
import { gerarComAgente, type Consumo, type ContextoAgente } from "./agente";
import {
  eventosAtivos,
  gravarRecomendacao,
  recomendacoesDoDia,
  reservarEnvio,
  rotasAtivas,
  type EventoComCriacao,
  type RecomendacaoExistente,
} from "./dados";
import { dataNoRio, FOLGA_PADRAO_MIN, horaDeSair, instanteDeChegada, janelaDeAviso } from "./horario";
import { calcularRota } from "./ors";
import { bloqueios, escolherRota, montarRecomendacao, noCaminho } from "./regra";
import type { GeradaPor, Recomendacao, Rota, RotaCalculada } from "./tipos";

const HORA_MS = 3_600_000;
/** Antes de chamar o ORS, descarta rotas cuja chegada está longe demais (nenhuma rota leva mais de 3 h). */
const LIMITE_PRE_FILTRO_MS = 4 * HORA_MS;

/** Tudo que a rodada precisa do mundo de fora. Os testes trocam por versões falsas. */
export interface Repositorio {
  rotas(): Promise<Rota[]>;
  eventos(agora: Date): Promise<EventoComCriacao[]>;
  recomendacoesDoDia(rotaId: string, dia: string): Promise<RecomendacaoExistente[]>;
  gravar(rota: Rota, dia: string, versao: 1 | 2, rec: Recomendacao, por: GeradaPor): Promise<string | null>;
  reservarEnvio(recomendacaoId: string, agora: Date): Promise<boolean>;
}

export function repositorioSupabase(db: SupabaseClient): Repositorio {
  return {
    rotas: () => rotasAtivas(db),
    eventos: (agora) => eventosAtivos(db, agora),
    recomendacoesDoDia: (rotaId, dia) => recomendacoesDoDia(db, rotaId, dia),
    gravar: (rota, dia, versao, rec, por) => gravarRecomendacao(db, rota, dia, versao, rec, por),
    reservarEnvio: (id, agora) => reservarEnvio(db, id, agora),
  };
}

export interface OpcoesRodada {
  repo: Repositorio;
  agora?: Date;
  /** Demo: ignora dia da semana e janela de 60 min (a deduplicação continua valendo). */
  forcar?: boolean;
  /** Chamado depois de gravar, já com o envio reservado. Falha dele não desfaz a recomendação. */
  avisar?: (recomendacaoId: string, rota: Rota, rec: Recomendacao, versao: 1 | 2) => Promise<void>;
  agente?: typeof gerarComAgente;
  calcular?: typeof calcularRota;
  timeoutAgenteMs?: number;
  log?: (mensagem: string) => void;
}

export interface Geracao {
  rotaId: string;
  versao: 1 | 2;
  por: GeradaPor;
  consumo?: Consumo;
  motivoDoPlanoB?: string;
  recomendacaoId: string;
}

export interface ResultadoRodada {
  geradas: Geracao[];
  ignoradas: number;
  erros: number;
}

function curto(id: string): string {
  return id.slice(0, 8);
}

/** Uma rodada: avalia todas as rotas ativas e gera as recomendações que estiverem na hora. Nunca lança por causa de uma rota. */
export async function executarRodada(op: OpcoesRodada): Promise<ResultadoRodada> {
  const agora = op.agora ?? new Date();
  const log = op.log ?? (() => {});
  const resultado: ResultadoRodada = { geradas: [], ignoradas: 0, erros: 0 };
  const rotas = await op.repo.rotas();
  if (rotas.length === 0) {
    log("nenhuma rota ativa");
    return resultado;
  }
  const eventos = await op.repo.eventos(agora);
  for (const rota of rotas) {
    try {
      const g = await processarRota(rota, eventos, agora, op, log);
      if (g) resultado.geradas.push(g);
      else resultado.ignoradas += 1;
    } catch (erro) {
      resultado.erros += 1;
      log(`rota ${curto(rota.id)}: erro, tenta de novo na próxima rodada (${erro instanceof Error ? erro.message : String(erro)})`);
    }
  }
  return resultado;
}

async function processarRota(
  rota: Rota,
  eventos: EventoComCriacao[],
  agora: Date,
  op: OpcoesRodada,
  log: (m: string) => void,
): Promise<Geracao | null> {
  const { dia: hoje, semana } = dataNoRio(agora);
  if (!op.forcar && !rota.dias.includes(semana)) return null;

  let dia = hoje;
  let chegada = instanteDeChegada(dia, rota.chegada);
  if (!chegada) throw new Error(`hora de chegada inválida (${rota.chegada})`);
  if (chegada <= agora) {
    if (!op.forcar) return null;
    // Demo: a hora de chegada de hoje já passou; usa a de amanhã.
    chegada = new Date(chegada.getTime() + 24 * HORA_MS);
    dia = dataNoRio(chegada).dia;
  }
  if (!op.forcar && chegada.getTime() - agora.getTime() > LIMITE_PRE_FILTRO_MS) return null;

  const existentes = await op.repo.recomendacoesDoDia(rota.id, dia);
  if (existentes.some((r) => r.versao === 2)) return null;
  const v1 = existentes.find((r) => r.versao === 1);

  // Reavaliação só se surgiu ocorrência grave depois da primeira recomendação (evita chamar o ORS à toa).
  let novas: EventoComCriacao[] = [];
  if (v1) {
    novas = eventos.filter((e) => e.criadoEm > v1.criado_em && e.evento.severidade >= 2 && !v1.ocorrencias.includes(e.evento.id));
    if (novas.length === 0) return null;
  }

  const calcular = op.calcular ?? calcularRota;
  const rapida = await calcular(rota);
  const lista = eventos.map((e) => e.evento);

  if (v1) {
    if (noCaminho(rapida, novas.map((e) => e.evento), agora).filter((o) => o.evento.severidade >= 2).length === 0) return null;
  } else if (!op.forcar) {
    const saida = horaDeSair(chegada, rapida.duracao_min, FOLGA_PADRAO_MIN);
    if (!janelaDeAviso(agora, saida, chegada).gerar) return null;
  }
  const versao: 1 | 2 = v1 ? 2 : 1;

  const ctx: ContextoAgente = { rota, chegada, agora, eventos: lista, rapida, versao, calcular };
  let rec: Recomendacao | null = null;
  let por: GeradaPor = "agente";
  let consumo: Consumo | undefined;
  let motivoDoPlanoB: string | undefined;
  try {
    const r = await (op.agente ?? gerarComAgente)(ctx, { timeoutMs: op.timeoutAgenteMs });
    rec = r.recomendacao;
    consumo = r.consumo;
    log(`rota ${curto(rota.id)} v${versao}: PiAgent ${r.modelo} em ${(r.duracaoMs / 1000).toFixed(1)} s, tokens entrada=${r.consumo.entrada} saída=${r.consumo.saida} cache=${r.consumo.cache}`);
  } catch (erro) {
    motivoDoPlanoB = erro instanceof Error ? erro.message : String(erro);
    log(`rota ${curto(rota.id)} v${versao}: PiAgent falhou (${motivoDoPlanoB}); usando o plano B por regra`);
  }

  if (!rec) {
    por = "regra";
    const alternativa = await alternativaSeHouverBloqueio(rota, rapida, lista, agora, calcular, log);
    rec = montarRecomendacao({ rota, chegada, escolha: escolherRota(rapida, alternativa, lista, agora), mudou: versao === 2 });
  }

  const id = await op.repo.gravar(rota, dia, versao, rec, por);
  if (!id) {
    log(`rota ${curto(rota.id)} v${versao}: já existia, nada a fazer`);
    return null;
  }
  log(`rota ${curto(rota.id)} v${versao}: gravada (${por})`);

  if (op.avisar && (await op.repo.reservarEnvio(id, agora))) {
    try {
      await op.avisar(id, rota, rec, versao);
    } catch (erro) {
      log(`rota ${curto(rota.id)}: aviso falhou (${erro instanceof Error ? erro.message : String(erro)}); a recomendação continua no app`);
    }
  }
  return { rotaId: rota.id, versao, por, consumo, motivoDoPlanoB, recomendacaoId: id };
}

async function alternativaSeHouverBloqueio(
  rota: Rota,
  rapida: RotaCalculada,
  eventos: readonly Evento[],
  agora: Date,
  calcular: typeof calcularRota,
  log: (m: string) => void,
): Promise<RotaCalculada | null> {
  const graves = bloqueios(noCaminho(rapida, eventos, agora)).map((o) => o.evento);
  if (graves.length === 0) return null;
  try {
    return await calcular(rota, graves.slice(0, 5));
  } catch (erro) {
    log(`rota ${curto(rota.id)}: sem alternativa (${erro instanceof Error ? erro.message : String(erro)})`);
    return null;
  }
}
