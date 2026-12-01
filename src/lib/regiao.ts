import { BAIRROS, type Bairro } from "./bairros";
import { dentroDoRetanguloDoEstado, distanciaKm, type LatLng } from "./geo";
import { CAPITAL, type Municipio } from "./municipios";
import { slugDoBairro } from "./filtros";

/** Acima disto o bairro mais perto da lista já não descreve bem onde a pessoa está. */
export const DISTANCIA_MAXIMA_KM = 8;
/** Só reavalia a região quando a pessoa andou mais do que isto (evita piscar a tela com o ruído do GPS). */
export const MOVIMENTO_MINIMO_KM = 0.15;

export type Regiao =
  | { situacao: "dentro"; municipio: Municipio; bairro: Bairro; slug: string; distanciaKm: number }
  | { situacao: "sem-bairro" }
  | { situacao: "fora-do-estado" };

/**
 * Onde a pessoa está: o município pelo desenho do estado e, na capital, o bairro de centro mais próximo.
 * Fora da capital não há lista de bairros: o "bairro" é o próprio município. O resultado é "perto de X", nunca um limite exato.
 * É assíncrona porque a malha do estado (~140 KB) só é baixada quando alguém liga a localização.
 */
export async function regiaoDoPonto(lat: number, lng: number): Promise<Regiao> {
  if (!dentroDoRetanguloDoEstado(lat, lng)) return { situacao: "fora-do-estado" };
  const { municipioDoPonto } = await import("./municipio-do-ponto");
  const municipio = municipioDoPonto(lat, lng);
  if (!municipio) return { situacao: "fora-do-estado" };
  if (municipio.ibge !== CAPITAL.ibge) {
    const bairro: Bairro = { nome: municipio.nome, lat: municipio.lat, lng: municipio.lng };
    return { situacao: "dentro", municipio, bairro, slug: municipio.slug, distanciaKm: distanciaKm([lat, lng], [municipio.lat, municipio.lng]) };
  }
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
  return { situacao: "dentro", municipio, bairro: melhor, slug: slugDoBairro(melhor.nome), distanciaKm: menor };
}

/** Andou o bastante para valer uma nova leitura? */
export function mudouDeLugar(antes: LatLng | null, depois: LatLng): boolean {
  return !antes || distanciaKm(antes, depois) >= MOVIMENTO_MINIMO_KM;
}
