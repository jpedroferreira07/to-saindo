import { estaAtivo, haQuanto, horaDoRio, lerLinhaDoBanco, type Evento } from "./eventos";

/**
 * Última lista real recebida do servidor, guardada neste aparelho. Se o servidor cair, a pessoa vê dado verdadeiro
 * com a hora em que chegou, e não uma tela vazia que pareça "nada acontecendo".
 * O prefixo `to-saindo:` faz a chave sair junto em "Apagar meus dados".
 */
const CHAVE = "to-saindo:ultima-lista";

export interface UltimaLista {
  eventos: Evento[];
  recebidaEm: Date;
}

export function guardarUltimaLista(eventos: readonly Evento[], recebidaEm: Date): void {
  try {
    window.localStorage.setItem(CHAVE, JSON.stringify({ recebidaEm: recebidaEm.toISOString(), eventos }));
  } catch {
    // sem armazenamento (modo privado ou cheio): a lista vale só enquanto a página estiver aberta
  }
}

/** Só o que ainda vale. `null` se não há lista guardada, se ela está corrompida ou se a hora é inválida. */
export function lerUltimaLista(agora: Date): UltimaLista | null {
  try {
    const bruto: unknown = JSON.parse(window.localStorage.getItem(CHAVE) ?? "null");
    if (!bruto || typeof bruto !== "object") return null;
    const { eventos, recebidaEm } = bruto as { eventos?: unknown; recebidaEm?: unknown };
    const hora = typeof recebidaEm === "string" ? new Date(recebidaEm) : null;
    if (!Array.isArray(eventos) || !hora || Number.isNaN(hora.getTime())) return null;
    return { eventos: eventos.map(lerLinhaDoBanco).filter((e): e is Evento => e !== null && estaAtivo(e, agora)), recebidaEm: hora };
  } catch {
    return null;
  }
}

/** Aviso completo de falta de conexão: diz de quando é a lista ou, sem lista, que não dá para saber o que acontece agora. */
export function avisoSemServidor(recebidaEm: Date | null, agora: Date | null): string {
  if (!recebidaEm) return "Sem conexão com o servidor: não dá para saber o que está acontecendo agora.";
  const iso = recebidaEm.toISOString();
  return `Sem conexão com o servidor: esta lista é das ${horaDoRio(iso)}${agora ? ` (${haQuanto(iso, agora)})` : ""} e pode faltar coisa nova.`;
}

/** No lugar da contagem quando não há servidor nem lista: "0 ocorrências" pareceria informação. */
export const SEM_DADOS_DE_AGORA = "Sem conexão: não dá para saber o que está acontecendo agora";

/** Versão curta, para ficar ao lado da contagem. */
export function seloSemServidor(recebidaEm: Date | null): string {
  return recebidaEm ? `sem conexão, lista das ${horaDoRio(recebidaEm.toISOString())}` : "sem conexão";
}
