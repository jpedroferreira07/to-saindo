import { describe, expect, it } from "vitest";
import { ALTURA_PADRAO, alturaEstimada, numeroDaPosicao, tileDePredios } from "./predios-estimados";

/* Codificador mínimo de Mapbox Vector Tile, só para montar os casos de teste. */
type Pt = [number, number];
const varint = (v: number): number[] => (v < 128 ? [v] : [(v % 128) | 128, ...varint(Math.floor(v / 128))]);
const campo = (n: number, d: number[]): number[] => [...varint(n * 8 + 2), ...varint(d.length), ...d];
const texto = (s: string): number[] => [...new TextEncoder().encode(s)];
const zig = (v: number) => (v < 0 ? -v * 2 - 1 : v * 2);

function geometria(aneis: Pt[][]): number[] {
  const r: number[] = [];
  let [x, y] = [0, 0];
  for (const a of aneis) {
    a.forEach(([px, py], i) => {
      if (i === 0) r.push(9);
      if (i === 1) r.push((a.length - 1) * 8 + 2);
      r.push(zig(px - x), zig(py - y));
      [x, y] = [px, py];
    });
    r.push(15);
  }
  return r.flatMap(varint);
}
/** Quadrado no sentido de contorno externo do MVT (área positiva). */
const quadrado = (x: number, y: number, lado: number): Pt[] => [[x, y], [x + lado, y], [x + lado, y + lado], [x, y + lado]];

interface Predio {
  altura: number;
  aneis: Pt[][];
  id?: number;
}
function camada(nome: string, predios: Predio[]): number[] {
  const alturas = [...new Set(predios.map((p) => p.altura))];
  return [
    ...varint(15 * 8), 2,
    ...campo(1, texto(nome)),
    ...predios.flatMap((p) => campo(2, [...(p.id ? [8, ...varint(p.id)] : []), ...campo(2, [0, alturas.indexOf(p.altura)]), 24, 3, ...campo(4, geometria(p.aneis))])),
    ...campo(3, texto("render_height")),
    ...alturas.flatMap((a) => campo(4, [40, ...varint(a)])),
    ...varint(5 * 8), ...varint(4096),
  ];
}
const tile = (...camadas: number[][]) => new Uint8Array(camadas.flatMap((c) => campo(3, c)));

/** Leitura independente do código testado: usa o decodificador que o próprio MapLibre usa. */
async function ler(b: Uint8Array): Promise<Array<{ altura: unknown; aneis: Pt[][] }>> {
  const { VectorTile } = await import("@mapbox/vector-tile");
  const { PbfReader } = await import("pbf");
  const c = new VectorTile(new PbfReader(b) as never).layers.building;
  if (!c) return [];
  return Array.from({ length: c.length }, (_, i) => {
    const f = c.feature(i);
    return { altura: f.properties.render_height, aneis: f.loadGeometry().map((a) => a.slice(0, -1).map((p): Pt => [p.x, p.y])) };
  });
}
const CENTRO = { z: 14, x: 6226, y: 9259 };
const CASARIO = Array.from({ length: 60 }, (_, i) => quadrado(100 + (i % 10) * 300, 100 + Math.floor(i / 10) * 300, 14 + (i % 5) * 9));

describe("altura estimada", () => {
  it("cresce com a base e nunca inventa torre (no máximo 4 andares)", () => {
    for (const area of [0, 10, 39, 40, 120, 199, 200, 500, 899, 900, 5000, 1e6]) {
      for (const n of [0, 0.39, 0.5, 0.8, 0.9999]) {
        const h = alturaEstimada(area, n);
        expect(h).toBeGreaterThanOrEqual(4);
        expect(h).toBeLessThanOrEqual(13);
      }
    }
    expect(alturaEstimada(20, 0.99)).toBe(4);
    expect(alturaEstimada(500, 0)).toBeGreaterThan(alturaEstimada(120, 0));
  });

  it("o número da posição é estável, fica entre 0 e 1 e espalha vizinhos", () => {
    expect(numeroDaPosicao(25_500_000, 37_900_000)).toBe(numeroDaPosicao(25_500_000, 37_900_000));
    const ns = Array.from({ length: 1000 }, (_, i) => numeroDaPosicao(25_500_000 + i, 37_900_000));
    expect(Math.min(...ns)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ns)).toBeLessThan(1);
    const media = ns.reduce((a, b) => a + b, 0) / ns.length;
    expect(media).toBeGreaterThan(0.45);
    expect(media).toBeLessThan(0.55);
  });
});

describe("tile de prédios", () => {
  it("separa a feature fundida em alturas variadas sem perder nem deformar prédio", async () => {
    const saida = await ler(tileDePredios(tile(camada("building", [{ altura: ALTURA_PADRAO, aneis: CASARIO, id: 22_758_650 }])), CENTRO));
    expect(new Set(saida.map((f) => f.altura)).size).toBeGreaterThanOrEqual(3);
    const chave = (a: Pt[]) => a.join(";");
    expect(saida.flatMap((f) => f.aneis).map(chave).sort()).toEqual(CASARIO.map(chave).sort());
  });

  it("dá o mesmo resultado a cada carregamento e muda com o lugar", () => {
    const t = tile(camada("building", [{ altura: ALTURA_PADRAO, aneis: CASARIO }]));
    expect(tileDePredios(t, CENTRO)).toEqual(tileDePredios(t, CENTRO));
    expect(tileDePredios(t, CENTRO)).not.toEqual(tileDePredios(t, { ...CENTRO, x: CENTRO.x + 1 }));
  });

  it("não toca em prédio com altura conhecida", async () => {
    const saida = await ler(tileDePredios(tile(camada("building", [{ altura: 99, aneis: [quadrado(500, 500, 80)], id: 5_000_000_000 }])), CENTRO));
    expect(saida).toEqual([{ altura: 99, aneis: [quadrado(500, 500, 80)] }]);
  });

  it("mantém o pátio interno junto do prédio", async () => {
    const patio = quadrado(1020, 1020, 20).reverse();
    const saida = await ler(tileDePredios(tile(camada("building", [{ altura: ALTURA_PADRAO, aneis: [quadrado(1000, 1000, 60), patio, quadrado(2000, 2000, 10)] }])), CENTRO));
    expect(saida.find((f) => f.aneis.some((a) => a[0][0] === 1000))?.aneis).toContainEqual(patio);
  });

  it("prédio cortado na emenda do tile fica na altura padrão, para não nascer um degrau", async () => {
    const saida = await ler(tileDePredios(tile(camada("building", [{ altura: ALTURA_PADRAO, aneis: [quadrado(-20, 300, 80), quadrado(4060, 300, 80)] }])), CENTRO));
    expect(saida.map((f) => f.altura)).toEqual([ALTURA_PADRAO]);
  });

  it("devolve só a camada de prédios; sem estimar, ela sai intacta", async () => {
    const predios = camada("building", [{ altura: ALTURA_PADRAO, aneis: CASARIO }]);
    const t = tile(camada("water", [{ altura: 1, aneis: [quadrado(0, 0, 100)] }]), predios);
    expect(tileDePredios(t, CENTRO, false)).toEqual(tile(predios));
    expect(tileDePredios(tile(), CENTRO)).toHaveLength(0);
  });

  it("tile cortado lança erro (quem chama usa o original)", () => {
    const t = tile(camada("building", [{ altura: ALTURA_PADRAO, aneis: CASARIO }]));
    expect(() => tileDePredios(t.slice(0, t.length - 30), CENTRO)).toThrow(RangeError);
  });
});
