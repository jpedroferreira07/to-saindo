/**
 * Geometria das regiões de desfoque de foto (rostos no aparelho, placas no worker). Pura: sem canvas, sem rede.
 * Coordenadas em pixels da imagem, com origem no canto de cima à esquerda.
 */
export interface Caixa {
  x: number;
  y: number;
  largura: number;
  altura: number;
}

const finito = (n: number) => Number.isFinite(n);

/** Aumenta a caixa em `margem` (0,2 = 20% de cada lado) e a prende dentro da imagem. Caixa vazia ou fora da imagem vira null. */
export function expandirCaixa(c: Caixa, margem: number, larguraImg: number, alturaImg: number): Caixa | null {
  if (![c.x, c.y, c.largura, c.altura].every(finito) || c.largura <= 0 || c.altura <= 0) return null;
  const dx = c.largura * margem;
  const dy = c.altura * margem;
  const x0 = Math.max(0, Math.floor(c.x - dx));
  const y0 = Math.max(0, Math.floor(c.y - dy));
  const x1 = Math.min(larguraImg, Math.ceil(c.x + c.largura + dx));
  const y1 = Math.min(alturaImg, Math.ceil(c.y + c.altura + dy));
  if (x1 <= x0 || y1 <= y0) return null;
  return { x: x0, y: y0, largura: x1 - x0, altura: y1 - y0 };
}

/** Caixa com valores de 0 a 1 (como o agente devolve) para pixels, presa dentro da imagem. */
export function normalizadaParaPixels(c: Caixa, larguraImg: number, alturaImg: number): Caixa | null {
  if (![c.x, c.y, c.largura, c.altura].every(finito)) return null;
  const x = Math.round(Math.min(Math.max(c.x, 0), 1) * larguraImg);
  const y = Math.round(Math.min(Math.max(c.y, 0), 1) * alturaImg);
  const largura = Math.min(Math.round(c.largura * larguraImg), larguraImg - x);
  const altura = Math.min(Math.round(c.altura * alturaImg), alturaImg - y);
  return largura > 0 && altura > 0 ? { x, y, largura, altura } : null;
}

/** Reduz para caber em `maximo` no lado maior, sem ampliar. */
export function dimensoesReduzidas(largura: number, altura: number, maximo: number): { largura: number; altura: number } {
  const escala = Math.min(1, maximo / Math.max(largura, altura));
  return { largura: Math.round(largura * escala), altura: Math.round(altura * escala) };
}

/** Lado do bloco do pixelado: a região vira ~8 blocos de largura (ilegível), nunca menor que 6 px. */
export function blocoDoPixelado(c: Caixa): number {
  return Math.max(6, Math.round(Math.max(c.largura, c.altura) / 8));
}
