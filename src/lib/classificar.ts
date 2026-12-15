import { normalizar } from "./bairros";
import type { EventoTipo } from "./tipos";

/**
 * Classificação por palavras-chave, sem rede: serve às notícias (coletor) e ao reporte (o app deduz o tipo no próprio
 * aparelho para a pessoa conferir antes de enviar). A palavra final continua sendo do agente de triagem.
 * Os textos são comparados já normalizados (minúsculas e sem acento).
 */

/** Regras das notícias, na ordem de prioridade: a primeira que casa define o tipo. */
const REGRAS: readonly { tipo: EventoTipo; padrao: RegExp; severidade: 1 | 2 | 3 }[] = [
  { tipo: "tiroteio", padrao: /\b(tiroteio|baleado|baleada|disparos|troca de tiros)\b/, severidade: 2 },
  { tipo: "assalto", padrao: /\b(assalto|assaltad[oa]s?|arrastao|roubo)\b/, severidade: 2 },
  { tipo: "alagamento", padrao: /\b(alagamento|alagad[oa]s?|enchente|bolsao d agua|transbord)/, severidade: 2 },
  { tipo: "arvore_caida", padrao: /\b(queda de arvore|arvore (cai|caiu|caida|tomba)|arvores cairam)/, severidade: 1 },
  { tipo: "acidente", padrao: /\b(acidente|colisao|batida|capot|atropel|engavetamento)/, severidade: 2 },
  { tipo: "transporte", padrao: /\b(metro|brt|supervia|trem|trens|vlt|barcas?)\b.*\b(suspens|interromp|paralis|atras|falha|fechad)/, severidade: 2 },
  { tipo: "transito", padrao: /\b(interdi|engarrafamento|congestionamento|transito lento|transito intenso|desvio)/, severidade: 1 },
  { tipo: "luz_queimada", padrao: /\b(sem luz|falta de luz|apagao|sem energia)\b/, severidade: 1 },
  { tipo: "outro", padrao: /\b(deslizamento|desabamento|queda de barreira)/, severidade: 2 },
];

/** Notícias que contêm estes termos são descartadas mesmo casando uma regra (falsos positivos comuns). */
const DESCARTAR = /\b(natal|natalina|reveillon|aniversario|condenad|julgamento|anos depois|relembr)/;

export function classificar(texto: string): { tipo: EventoTipo; severidade: 1 | 2 | 3 } | null {
  const t = normalizar(texto);
  if (DESCARTAR.test(t)) return null;
  const regra = REGRAS.find((r) => r.padrao.test(t));
  return regra ? { tipo: regra.tipo, severidade: regra.severidade } : null;
}

/**
 * Jeito de falar de quem está na rua (o reporte), antes das regras de notícia: "caiu uma árvore", "poste apagado",
 * "buraco na pista". Sem o filtro DESCARTAR, que é coisa de manchete.
 */
const REGRAS_DO_REPORTE: readonly { tipo: EventoTipo; padrao: RegExp }[] = [
  { tipo: "buraco", padrao: /\b(buraco|buracos|cratera|asfalto (cedeu|afundou)|afundamento)/ },
  { tipo: "arvore_caida", padrao: /\b(arvore|galho)s?\b.*\b(caiu|cairam|caida|tombou|derrubad)|\b(caiu|cairam|tombou) (uma |um )?(arvore|galho)/ },
  { tipo: "luz_queimada", padrao: /\b(poste|postes|lampada|iluminacao)\b.*\b(apagad|queimad|sem luz|escur)|\b(rua|bairro)\b.*\bescur/ },
  { tipo: "alagamento", padrao: /\b(alagad|alagou|alagamento|enchente|agua (na|no|pela) (altura|joelho|canela|rua|pista))/ },
  { tipo: "chuva", padrao: /\b(chuva|chovendo|temporal|tempestade|granizo|ventania)\b/ },
];

/** Tipo deduzido do texto livre do reporte, ou null quando não há pista (a pessoa escolhe). */
export function deduzirTipo(texto: string): EventoTipo | null {
  const t = normalizar(texto);
  const doReporte = REGRAS_DO_REPORTE.find((r) => r.padrao.test(t));
  if (doReporte) return doReporte.tipo;
  return REGRAS.find((r) => r.padrao.test(t))?.tipo ?? null;
}
