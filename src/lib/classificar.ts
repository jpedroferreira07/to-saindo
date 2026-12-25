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

/**
 * Manchete que cita uma ocorrência mas não fala de algo acontecendo agora: festa, desdobramento na polícia e na Justiça,
 * enterro, estado de saúde da vítima, bicho resgatado, retrospectiva. Vale para todos os tipos.
 */
const NAO_E_AGORA = new RegExp(
  [
    /\b(natal|natalina|reveillon|aniversario|condenad|julgamento|anos depois|relembr|retrospectiva)/,
    /\b(indici(a|ad[oa]|ou)|investiga|inquerito|diz (o )?delegado|segundo (o )?delegado|conclui|descarta|contesta|justica|homicidio)/,
    /\bpres[oa]s? (pel[ao]|por|suspeit[oa]) |\bsuspeit[oa]s? de (matar|participar|assalt|roub)|\bassassino\b/,
    /\b(sepultad|enterrad|velorio|luto|homenage|quem (era|eram|sao)|saiba o que|identificad[oa]s? as? vitimas?)/,
    /\b(recebe alta|internad|doac(ao|oes)|rifa|perde (a visao|rim)|estado estavel|meningite|ajudam? a identificar)/,
    /\b(apos|ha|depois de) (\w+ )?(dois|duas|tres|quatro|cinco|seis|sete|\d+) dias\b|\bdias (depois|apos)\b|\bsemana passada\b/,
    /\b(cachorr|cadel|gatinh|filhote|viraliza|reacende|debate|aumentam|estatistica|balanco|procon)/,
  ]
    .map((r) => r.source)
    .join("|"),
);

/** Precisa citar uma via para ser trânsito: "interditado" também se diz de clínica, loja, casa e ferro-velho. */
const VIA =
  /\b(ruas?|calcadas?|avenidas?|av|estradas?|rodovias?|vias?|vialagos|pistas?|faixas?|pontes?|tunel|tuneis|viaduto|elevado|trechos?|acessos?|orla|serra|dutra|rio santos|transito|trafego|passagem de nivel|(br|rj) ?\d+)\b/;

/** Falsos positivos próprios de cada tipo de notícia. */
const DESCARTAR_DO_TIPO: Partial<Record<EventoTipo, RegExp>> = {
  // Prisão, golpe e simulação contam o fim da história; "arrastão da dengue" é mutirão de limpeza.
  assalto: /\b(pres[oa]s?|prende|prisao|apreend|detem|detid|recupera|fals[oa]|inventa|simula|golpe d[eo] falso|dengue|recolhe|toneladas|milionario)/,
  // Fora da rua: montanha, fábrica, barco.
  acidente: /\b(rapel|montanhista|escalador|trilha|pedra da gavea|dedo de deus|csn|usina|ferroviari[oa]|embarcacao|rebocador|acidentes? de trabalho|simulacao|simulado|decreta|quase atropel|escapa de)/,
  // Obra, limpeza e prevenção falam de alagamento que não está acontecendo.
  alagamento: /\b(obras?|limpeza|prevenir|reduzir|evitar|combater|contra (alagamento|enchente)|risco de|lixo|cacamba|auxilia|recua)/,
  // Via já liberada ou interdição que ainda vai acontecer.
  transito: /\b(liberad|reabert|reabre|suspens[ao]|sera|serao|tera|terao|ficara|ficarao|provocara|ladrao|imove(l|is))/,
  outro: /\b(reabert|reabre|liberad|aluguel)/,
};

/** Tipo de uma manchete, ou null se ela não descreve uma ocorrência de agora. Na dúvida, fica de fora: um alerta falso custa mais que um a menos. */
export function classificar(texto: string): { tipo: EventoTipo; severidade: 1 | 2 | 3 } | null {
  const t = normalizar(texto);
  if (NAO_E_AGORA.test(t)) return null;
  const regra = REGRAS.find((r) => r.padrao.test(t) && !DESCARTAR_DO_TIPO[r.tipo]?.test(t) && (r.tipo !== "transito" || VIA.test(t)));
  return regra ? { tipo: regra.tipo, severidade: regra.severidade } : null;
}

/**
 * Jeito de falar de quem está na rua (o reporte), antes das regras de notícia: "caiu uma árvore", "poste apagado",
 * "buraco na pista". Sem os filtros acima, que são coisa de manchete.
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
