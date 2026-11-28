import { horaDoRio, type Evento } from "../src/lib/eventos";
import { ocorrenciasNoCaminho, type NoCaminho } from "../src/lib/trajeto";
import { FOLGA_PADRAO_MIN, horaDeSair, isoDoRio } from "./horario";
import { RecomendacaoSchema, type Recomendacao, type Rota, type RotaCalculada } from "./tipos";

/** Raio do plano B: ocorrência de severidade 2+ a até 500 m da rota conta como bloqueio. */
export const RAIO_BLOQUEIO_KM = 0.5;
/** Pior que isso e a alternativa não compensa (o desvio não vale o aviso). */
const FATOR_MAX_DESVIO = 1.5;

const ROTULO_CONFIANCA = { oficial: "oficial", confirmado: "confirmado", relato: "não confirmado" } as const;

/** Ocorrências ativas no caminho (até `raioKm`), as mais graves primeiro. */
export function noCaminho(rota: RotaCalculada, eventos: readonly Evento[], agora: Date, raioKm = RAIO_BLOQUEIO_KM): NoCaminho[] {
  return ocorrenciasNoCaminho(rota.linha, eventos, agora, raioKm);
}

export function bloqueios(ocorrencias: readonly NoCaminho[]): NoCaminho[] {
  return ocorrencias.filter((o) => o.evento.severidade >= 2);
}

export interface Escolha {
  rota: RotaCalculada;
  ocorrencias: NoCaminho[];
  /** true quando trocou a rota mais rápida por uma que evita ocorrência grave. */
  desviou: boolean;
}

/** Rota mais rápida, a menos que ela tenha bloqueio e a alternativa tenha menos (e não seja um desvio enorme). */
export function escolherRota(
  rapida: RotaCalculada,
  alternativa: RotaCalculada | null,
  eventos: readonly Evento[],
  agora: Date,
): Escolha {
  const naRapida = noCaminho(rapida, eventos, agora);
  const escolhaRapida: Escolha = { rota: rapida, ocorrencias: naRapida, desviou: false };
  if (!alternativa || bloqueios(naRapida).length === 0) return escolhaRapida;
  const naAlt = noCaminho(alternativa, eventos, agora);
  const melhor = bloqueios(naAlt).length < bloqueios(naRapida).length;
  const aceitavel = alternativa.duracao_min <= rapida.duracao_min * FATOR_MAX_DESVIO + 10;
  return melhor && aceitavel ? { rota: alternativa, ocorrencias: naAlt, desviou: true } : escolhaRapida;
}

export function descreverOcorrencia(o: NoCaminho): string {
  const e = o.evento;
  return `${e.titulo} (${e.fonte}, ${horaDoRio(e.inicio)}, ${ROTULO_CONFIANCA[e.confianca]})`;
}

/** Texto de modelo do plano B. Cita fonte, horário e confiança; nunca rotula o local; cabe em 280 caracteres. */
export function textoDaRegra(escolha: Escolha, saida: Date, folgaMin: number): string {
  const { rota, ocorrencias, desviou } = escolha;
  const hora = horaDoRio(saida.toISOString());
  const base = `Saia às ${hora} por ${rota.caminho}: ${rota.duracao_min} min sem trânsito em tempo real e ${folgaMin} min de folga.`;
  const desvio = desviou ? " Evitei um trecho com ocorrência." : "";
  if (ocorrencias.length === 0) return `${base}${desvio} Não há ocorrência registrada no caminho nas fontes consultadas.`.slice(0, 280);
  for (let n = Math.min(2, ocorrencias.length); n >= 1; n--) {
    const itens = ocorrencias.slice(0, n).map(descreverOcorrencia).join("; ");
    const resto = ocorrencias.length > n ? ` e mais ${ocorrencias.length - n}` : "";
    const texto = `${base}${desvio} No caminho: ${itens}${resto}.`;
    if (texto.length <= 280) return texto;
  }
  return `${base}${desvio} Há ${ocorrencias.length} ocorrência(s) no caminho; veja o mapa.`.slice(0, 280);
}

function marcarMudou(resumo: string, mudou?: boolean): string {
  return mudou && !/^mudou:/i.test(resumo) ? `Mudou: ${resumo}`.slice(0, 280) : resumo;
}

/** Monta e valida a saída. Lança ZodError se algo estiver fora do formato (nunca grava dado inválido). */
export function montarRecomendacao(args: {
  rota: Pick<Rota, "id">;
  chegada: Date;
  escolha: Escolha;
  folgaMin?: number;
  resumo?: string;
  /** Reavaliação (versão 2): o texto começa com "Mudou:". */
  mudou?: boolean;
}): Recomendacao {
  const folga = args.folgaMin ?? FOLGA_PADRAO_MIN;
  const saida = horaDeSair(args.chegada, args.escolha.rota.duracao_min, folga);
  return RecomendacaoSchema.parse({
    rota_id: args.rota.id,
    sair_as: isoDoRio(saida),
    caminho: args.escolha.rota.caminho,
    duracao_min: args.escolha.rota.duracao_min,
    folga_min: folga,
    resumo: marcarMudou(args.resumo ?? textoDaRegra(args.escolha, saida, folga), args.mudou),
    ocorrencias_consideradas: args.escolha.ocorrencias.map((o) => o.evento.id),
  });
}
