import { distanciaKm, type LatLng } from "./geo";
import { rumoEntre } from "./mapa-dados";

/**
 * Cálculos do guia ao vivo (estilo Waze): para onde o aparelho aponta, quanto falta e se já chegou.
 * Tudo puro, sem GPS nem mapa: o hook useGuia entrega as posições e o mapa só aplica o resultado.
 */

/** Abaixo disto (m/s, ~3,6 km/h) o rumo do GPS oscila e o mapa ficaria girando parado. */
const VELOCIDADE_MIN_MS = 1;
/** Deslocamento mínimo (m) para calcular o rumo pelas duas últimas posições. */
const DESLOCAMENTO_MIN_M = 8;
/** Distância (m) do fim da rota que conta como chegada. */
const RAIO_CHEGADA_M = 40;

export interface Movimento {
  anterior: LatLng | null;
  atual: LatLng;
  /** `coords.heading` do navegador (graus, null quando não sabe). */
  headingGps: number | null;
  /** `coords.speed` do navegador (m/s, null quando não sabe). */
  velocidadeMs: number | null;
}

/** Rumo do movimento em graus (0 = norte), ou null quando não dá para saber (parado ou sem referência): quem chama mantém o anterior. */
export function rumoDoMovimento({ anterior, atual, headingGps, velocidadeMs }: Movimento): number | null {
  if (headingGps !== null && Number.isFinite(headingGps) && velocidadeMs !== null && velocidadeMs >= VELOCIDADE_MIN_MS) return ((headingGps % 360) + 360) % 360;
  if (velocidadeMs !== null && velocidadeMs < VELOCIDADE_MIN_MS) return null;
  if (!anterior || distanciaKm(anterior, atual) * 1000 < DESLOCAMENTO_MIN_M) return null;
  return rumoEntre(anterior, atual);
}

/** Aproxima o rumo do novo valor pelo caminho mais curto (350° -> 10° passa pelo norte). `fator` 1 = pula direto. */
export function suavizarRumo(antes: number | null, novo: number, fator = 0.35): number {
  if (antes === null) return novo;
  const diferenca = ((novo - antes + 540) % 360) - 180;
  return (antes + diferenca * fator + 360) % 360;
}

/** Metros que faltam: do ponto mais próximo da rota até o fim, mais a volta até esse ponto. */
export function restanteDaRota(caminho: readonly LatLng[], posicao: LatLng): number {
  if (caminho.length === 0) return 0;
  let proximo = 0;
  let menor = Infinity;
  caminho.forEach((p, i) => {
    const d = distanciaKm(posicao, p);
    if (d < menor) {
      menor = d;
      proximo = i;
    }
  });
  let km = menor;
  for (let i = proximo; i < caminho.length - 1; i++) km += distanciaKm(caminho[i], caminho[i + 1]);
  return Math.round(km * 1000);
}

/** Até esta distância (m) da linha a pessoa conta como "na rota": cobre o erro do GPS e a largura da rua. */
export const RAIO_NA_ROTA_M = 60;
/** Quanto da rota, depois do segmento seguinte, ainda vale como próximo passo (m). Evita saltar para um trecho que passa perto mais adiante (retorno, viaduto). */
const JANELA_A_FRENTE_M = 400;

export interface Progresso {
  /** Índice do segmento (caminho[indice] → caminho[indice + 1]) em que a pessoa está. */
  indice: number;
  /** Projeção da pessoa sobre a rota. */
  ponto: LatLng;
  /** Distância da pessoa até a rota (m). */
  distanciaM: number;
}

/** Projeta `p` no segmento a→b (plano local: um grau de longitude vale cos(lat) de um de latitude). */
function projetarNoSegmento(p: LatLng, a: LatLng, b: LatLng): LatLng {
  const k = Math.cos((p[0] * Math.PI) / 180);
  const dx = (b[1] - a[1]) * k;
  const dy = b[0] - a[0];
  const tamanho2 = dx * dx + dy * dy;
  if (tamanho2 === 0) return a;
  const t = Math.max(0, Math.min(1, (((p[1] - a[1]) * k) * dx + (p[0] - a[0]) * dy) / tamanho2));
  return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
}

/** O segmento mais próximo de `posicao`, a partir de `primeiro`. O segmento atual e o seguinte sempre entram (um trecho reto longo
 *  não prende a pessoa no fim dele); os demais, só enquanto couberem em `janelaM` metros. */
function maisProximo(caminho: readonly LatLng[], posicao: LatLng, primeiro: number, janelaM: number): Progresso {
  let melhor: Progresso | null = null;
  let adiante = 0;
  for (let i = primeiro; i < caminho.length - 1; i++) {
    const ponto = projetarNoSegmento(posicao, caminho[i], caminho[i + 1]);
    const distanciaM = distanciaKm(posicao, ponto) * 1000;
    if (melhor === null || distanciaM < melhor.distanciaM) melhor = { indice: i, ponto, distanciaM };
    if (i > primeiro) adiante += distanciaKm(caminho[i], caminho[i + 1]) * 1000;
    if (adiante > janelaM) break;
  }
  return melhor as Progresso; // o laço roda ao menos uma vez: primeiro <= caminho.length - 2
}

/**
 * Onde a pessoa está na rota, do segmento `aPartirDe` para a frente (o trecho já percorrido não volta).
 * Primeiro olha só `JANELA_A_FRENTE_M` metros adiante: uma rota que passa duas vezes pelo mesmo lugar não "pula" para o fim.
 * Se a pessoa não está na rota nessa janela (sinal que voltou depois de um tempo, túnel), olha o resto da rota.
 * Rota com menos de 2 pontos: null.
 */
export function progressoNaRota(caminho: readonly LatLng[], posicao: LatLng, aPartirDe = 0): Progresso | null {
  if (caminho.length < 2) return null;
  const primeiro = Math.min(Math.max(0, aPartirDe), caminho.length - 2);
  const perto = maisProximo(caminho, posicao, primeiro, JANELA_A_FRENTE_M);
  return perto.distanciaM <= RAIO_NA_ROTA_M ? perto : maisProximo(caminho, posicao, primeiro, Infinity);
}

/** A rota que falta: da posição da pessoa sobre a linha até o destino. */
export function trechoDaRota(caminho: readonly LatLng[], progresso: Progresso): LatLng[] {
  return [progresso.ponto, ...caminho.slice(progresso.indice + 1)];
}

export function naRota(progresso: Progresso | null): progresso is Progresso {
  return progresso !== null && progresso.distanciaM <= RAIO_NA_ROTA_M;
}

/**
 * O trecho a desenhar. Com a pessoa na rota, a partir dela. Fora da rota (desvio, ou o GPS oscilando perto do limite),
 * continua o último trecho conhecido: a parte já percorrida nunca volta a aparecer. Sem posição na rota até agora: null.
 */
export function trechoParaDesenhar(caminho: readonly LatLng[], atual: Progresso | null, ultimo: Progresso | null): LatLng[] | null {
  if (naRota(atual)) return trechoDaRota(caminho, atual);
  return ultimo ? trechoDaRota(caminho, ultimo) : null;
}

/**
 * Só pede rota nova se a pessoa andou desde o último pedido. Sem isto, quem para longe de qualquer rua (parque, estacionamento,
 * GPS impreciso entre prédios) continuaria "fora da rota" mesmo com a rota nova e o app pediria outra a cada intervalo.
 */
export function deveRecalcular(aqui: LatLng, origemDoUltimoPedido: LatLng | null): boolean {
  return origemDoUltimoPedido === null || distanciaKm(aqui, origemDoUltimoPedido) * 1000 > RAIO_NA_ROTA_M;
}

export function chegou(caminho: readonly LatLng[], posicao: LatLng): boolean {
  const fim = caminho[caminho.length - 1];
  return fim !== undefined && distanciaKm(posicao, fim) * 1000 < RAIO_CHEGADA_M;
}
