/**
 * Horário do Rio e a regra de "quando sair". Tudo aqui é puro (sem rede nem banco), para ser testado.
 * O Rio não tem horário de verão desde 2019, então America/Sao_Paulo é sempre UTC-3.
 */
const OFFSET_RIO = "-03:00";
const MIN = 60_000;

/** Antecedência com que o aviso é gerado (docs/PLANO-APP.md, 14.4). */
export const ANTECEDENCIA_MIN = 60;
/** Folga fixa do plano B por regra. */
export const FOLGA_PADRAO_MIN = 15;

const PARTES = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  weekday: "short",
  hourCycle: "h23",
});

const DIAS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Data (AAAA-MM-DD) e dia da semana (0 = domingo) no Rio. */
export function dataNoRio(agora: Date): { dia: string; semana: number } {
  const p = Object.fromEntries(PARTES.formatToParts(agora).map((x) => [x.type, x.value]));
  return { dia: `${p.year}-${p.month}-${p.day}`, semana: DIAS.indexOf(p.weekday) };
}

/** "08:00" ou "08:00:00" (coluna `time` do Postgres) -> minutos desde a meia-noite. null se inválido. */
export function minutosDoDia(hora: string): number | null {
  const m = /^(\d{2}):(\d{2})(?::\d{2})?$/.exec(hora);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** Instante de chegada desejado, no dia `dia` (AAAA-MM-DD) do Rio. null se a hora for inválida. */
export function instanteDeChegada(dia: string, chegada: string): Date | null {
  const min = minutosDoDia(chegada);
  if (min === null) return null;
  const hh = String(Math.floor(min / 60)).padStart(2, "0");
  const mm = String(min % 60).padStart(2, "0");
  const data = new Date(`${dia}T${hh}:${mm}:00${OFFSET_RIO}`);
  return Number.isNaN(data.getTime()) ? null : data;
}

/** Hora de sair = chegada - duração da rota - folga. */
export function horaDeSair(chegada: Date, duracaoMin: number, folgaMin: number): Date {
  return new Date(chegada.getTime() - (duracaoMin + folgaMin) * MIN);
}

/** ISO com o fuso do Rio ("2026-11-29T07:05:00-03:00"), o formato da saída do agente. */
export function isoDoRio(data: Date): string {
  const rio = new Date(data.getTime() - 3 * 60 * MIN).toISOString().slice(0, 19);
  return `${rio}${OFFSET_RIO}`;
}

export interface Janela {
  /** Falta pouco para sair (<= 60 min) e a pessoa ainda não deveria ter chegado. */
  gerar: boolean;
  minutosAteSair: number;
}

/**
 * Hora de gerar a recomendação? Sim quando faltam até 60 min para sair. Se a hora de sair já passou mas a
 * chegada desejada ainda não, ainda vale gerar (o worker pode ter ficado fora do ar); depois da chegada, não.
 */
export function janelaDeAviso(agora: Date, sair: Date, chegada: Date): Janela {
  const minutosAteSair = Math.round((sair.getTime() - agora.getTime()) / MIN);
  return { gerar: minutosAteSair <= ANTECEDENCIA_MIN && agora < chegada, minutosAteSair };
}

/** A rota vale hoje? `dias` é 0 (domingo) a 6 (sábado), no horário do Rio. */
export function rodaHoje(dias: readonly number[], agora: Date): boolean {
  return dias.includes(dataNoRio(agora).semana);
}
