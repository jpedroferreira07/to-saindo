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

export function chegou(caminho: readonly LatLng[], posicao: LatLng): boolean {
  const fim = caminho[caminho.length - 1];
  return fim !== undefined && distanciaKm(posicao, fim) * 1000 < RAIO_CHEGADA_M;
}
