import type { EventoTipo } from "./tipos";

/**
 * Reportes enviados deste aparelho, para a pessoa acompanhar o que aconteceu com cada um (protocolo + status).
 * Fica só no aparelho (localStorage): o id do reporte é um UUID aleatório, a "senha" para consultar o status.
 * shortcut: sem conta, trocar de aparelho perde a lista; ligar à conta (Supabase Auth) se a pessoa pedir.
 */
export interface MeuReporte {
  /** Id do reporte no banco (UUID). */
  id: string;
  criadoEm: string;
  tipo: EventoTipo;
  titulo: string;
}

interface Armazem {
  getItem(chave: string): string | null;
  setItem(chave: string, valor: string): void;
}

const CHAVE = "tosaindo:meus-reportes";
const MAXIMO = 20;

/** "TS-1A2B3C4D": os 8 primeiros caracteres do id, para mostrar e ditar. A consulta usa o id inteiro. */
export function protocoloCurto(id: string): string {
  return `TS-${id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

function armazemPadrao(): Armazem | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // navegação privada ou armazenamento bloqueado
  }
}

export function meusReportes(armazem: Armazem | null = armazemPadrao()): MeuReporte[] {
  try {
    const bruto = JSON.parse(armazem?.getItem(CHAVE) ?? "[]");
    if (!Array.isArray(bruto)) return [];
    return bruto.filter(
      (r): r is MeuReporte => typeof r?.id === "string" && typeof r?.criadoEm === "string" && typeof r?.tipo === "string" && typeof r?.titulo === "string",
    );
  } catch {
    return [];
  }
}

/** Guarda (ou atualiza) um reporte no topo da lista; ficam os 20 mais novos. */
export function lembrarReporte(reporte: MeuReporte, armazem: Armazem | null = armazemPadrao()): void {
  if (!armazem) return;
  const lista = [reporte, ...meusReportes(armazem).filter((r) => r.id !== reporte.id)].slice(0, MAXIMO);
  try {
    armazem.setItem(CHAVE, JSON.stringify(lista));
  } catch {
    // Armazenamento cheio: o reporte foi enviado do mesmo jeito; só não entra na lista.
  }
}
