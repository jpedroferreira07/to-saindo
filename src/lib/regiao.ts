import { BAIRROS, type Bairro } from "./bairros";
import { dentroDoRio, distanciaKm, type LatLng } from "./geo";
import { slugDoBairro } from "./filtros";

/** Acima disto o bairro mais perto da lista já não descreve bem onde a pessoa está. */
export const DISTANCIA_MAXIMA_KM = 8;
/** Só reavalia a região quando a pessoa andou mais do que isto (evita piscar a tela com o ruído do GPS). */
export const MOVIMENTO_MINIMO_KM = 0.15;

export type Regiao =
  | { situacao: "dentro"; bairro: Bairro; slug: string; distanciaKm: number }
  | { situacao: "sem-bairro" }
  | { situacao: "fora-do-rio" };

/**
 * Em que região da lista a pessoa está, pelo bairro de centro mais próximo.
 * A lista é pequena e os centros são aproximados: o resultado é "perto de X", nunca um limite exato de bairro.
 */
export function regiaoDoPonto(lat: number, lng: number): Regiao {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || !dentroDoRio(lat, lng)) return { situacao: "fora-do-rio" };
  let melhor: Bairro | null = null;
  let menor = Number.POSITIVE_INFINITY;
  for (const b of BAIRROS) {
    const d = distanciaKm([lat, lng], [b.lat, b.lng]);
    if (d < menor) {
      menor = d;
      melhor = b;
    }
  }
  if (!melhor || menor > DISTANCIA_MAXIMA_KM) return { situacao: "sem-bairro" };
  return { situacao: "dentro", bairro: melhor, slug: slugDoBairro(melhor.nome), distanciaKm: menor };
}

/** Andou o bastante para valer uma nova leitura? */
export function mudouDeLugar(antes: LatLng | null, depois: LatLng): boolean {
  return !antes || distanciaKm(antes, depois) >= MOVIMENTO_MINIMO_KM;
}
