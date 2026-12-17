import { describe, expect, it } from "vitest";
import { comprimentoKm } from "./geo";
import {
  chegou,
  deveRecalcular,
  naRota,
  progressoNaRota,
  RAIO_NA_ROTA_M,
  rumoDoMovimento,
  restanteDaRota,
  suavizarRumo,
  trechoDaRota,
  trechoParaDesenhar,
} from "./guia";

describe("rumo do guia", () => {
  it("usa o rumo do GPS quando o aparelho está andando", () => {
    expect(rumoDoMovimento({ anterior: null, atual: [-22.95, -43.18], headingGps: 90, velocidadeMs: 8 })).toBe(90);
  });

  it("parado, ignora o rumo do GPS (ele oscila) e mantém o que tinha", () => {
    expect(rumoDoMovimento({ anterior: null, atual: [-22.95, -43.18], headingGps: 90, velocidadeMs: 0.2 })).toBeNull();
  });

  it("sem rumo do GPS, calcula pelo deslocamento quando andou mais de 8 m", () => {
    const r = rumoDoMovimento({ anterior: [-22.95, -43.18], atual: [-22.9495, -43.18], headingGps: null, velocidadeMs: null });
    expect(r).not.toBeNull();
    expect(Math.min(r as number, 360 - (r as number))).toBeLessThan(2); // para o norte
    expect(rumoDoMovimento({ anterior: [-22.95, -43.18], atual: [-22.95001, -43.18], headingGps: null, velocidadeMs: null })).toBeNull();
  });

  it("suaviza pelo caminho mais curto, passando pelo norte sem dar a volta", () => {
    expect(suavizarRumo(350, 10, 0.5)).toBeCloseTo(0, 5);
    expect(suavizarRumo(10, 350, 0.5)).toBeCloseTo(0, 5);
    expect(suavizarRumo(null, 123)).toBe(123);
  });
});

describe("restante da rota", () => {
  const caminho: Array<[number, number]> = [[-22.95, -43.18], [-22.94, -43.18], [-22.93, -43.18]]; // ~2,2 km para o norte

  it("no começo é a rota inteira; no meio, a metade; no fim, zero", () => {
    const total = restanteDaRota(caminho, [-22.95, -43.18]);
    expect(total).toBeGreaterThan(2100);
    expect(total).toBeLessThan(2300);
    expect(restanteDaRota(caminho, [-22.94, -43.18])).toBeCloseTo(total / 2, -1);
    expect(restanteDaRota(caminho, [-22.93, -43.18])).toBeLessThan(5);
  });

  it("fora do caminho conta a volta até o ponto mais próximo da rota", () => {
    expect(restanteDaRota(caminho, [-22.95, -43.17])).toBeGreaterThan(restanteDaRota(caminho, [-22.95, -43.18]));
  });

  it("rota vazia não quebra", () => {
    expect(restanteDaRota([], [-22.95, -43.18])).toBe(0);
  });
});

describe("progresso na rota", () => {
  const caminho: Array<[number, number]> = [[-22.95, -43.18], [-22.94, -43.18], [-22.93, -43.18]];

  it("no meio do primeiro trecho, o que falta começa na pessoa e segue até o destino", () => {
    const p = progressoNaRota(caminho, [-22.945, -43.18]);
    expect(p?.indice).toBe(0);
    expect(p?.distanciaM).toBeLessThan(1);
    const trecho = trechoDaRota(caminho, p!);
    expect(trecho).toHaveLength(3);
    expect(trecho[0][0]).toBeCloseTo(-22.945, 5);
    expect(trecho[2]).toEqual(caminho[2]);
  });

  it("avança junto com a pessoa: o trecho encolhe a cada posição", () => {
    const antes = trechoDaRota(caminho, progressoNaRota(caminho, [-22.945, -43.18])!);
    const depois = trechoDaRota(caminho, progressoNaRota(caminho, [-22.935, -43.18])!);
    expect(depois).toHaveLength(2);
    expect(comprimentoKm(depois)).toBeLessThan(comprimentoKm(antes));
  });

  it("fora da rota informa a distância (quem chama decide se recorta ou recalcula)", () => {
    const p = progressoNaRota(caminho, [-22.945, -43.178]);
    expect(p?.distanciaM).toBeGreaterThan(RAIO_NA_ROTA_M);
  });

  it("não volta atrás: partindo do segmento 1, o início da rota é ignorado", () => {
    const p = progressoNaRota(caminho, [-22.9499, -43.18], 1);
    expect(p?.indice).toBe(1);
  });

  it("rota que volta a passar perto do começo não faz a pessoa saltar para o fim", () => {
    // ida para o norte e volta para o sul, 20 m ao lado: ~3 km de rota
    const ida: Array<[number, number]> = [[-22.95, -43.18], [-22.93, -43.18], [-22.93, -43.1798], [-22.95, -43.1798]];
    const p = progressoNaRota(ida, [-22.9499, -43.18]);
    expect(p?.indice).toBe(0);
  });

  it("sinal que volta depois de um tempo, bem à frente na rota, ainda é achado", () => {
    const longa: Array<[number, number]> = Array.from({ length: 30 }, (_, i) => [-22.95 + i * 0.002, -43.18]); // ~6,4 km
    const p = progressoNaRota(longa, [-22.95 + 20.5 * 0.002, -43.18], 0);
    expect(p?.indice).toBe(20);
    expect(p!.distanciaM).toBeLessThan(RAIO_NA_ROTA_M);
  });

  it("rota curta demais ou posição sobre o destino não quebram", () => {
    expect(progressoNaRota([], [-22.95, -43.18])).toBeNull();
    expect(progressoNaRota([[-22.95, -43.18]], [-22.95, -43.18])).toBeNull();
    const fim = progressoNaRota(caminho, [-22.93, -43.18]);
    expect(trechoDaRota(caminho, fim!)).toHaveLength(2);
  });
});

describe("trecho a desenhar", () => {
  const caminho: Array<[number, number]> = [[-22.95, -43.18], [-22.94, -43.18], [-22.93, -43.18]];

  it("na rota, começa na pessoa", () => {
    const atual = progressoNaRota(caminho, [-22.935, -43.18]);
    expect(trechoParaDesenhar(caminho, atual, null)?.[0][0]).toBeCloseTo(-22.935, 5);
  });

  it("GPS saindo da rota mantém o último trecho: a parte percorrida não reaparece", () => {
    const ultimo = progressoNaRota(caminho, [-22.935, -43.18])!;
    const fora = progressoNaRota(caminho, [-22.935, -43.175]);
    expect(naRota(fora)).toBe(false);
    expect(trechoParaDesenhar(caminho, fora, ultimo)).toEqual(trechoDaRota(caminho, ultimo));
  });

  it("sem nunca ter estado na rota, não recorta nada", () => {
    expect(trechoParaDesenhar(caminho, progressoNaRota(caminho, [-22.935, -43.17]), null)).toBeNull();
  });
});

describe("recalcular ao sair da rota", () => {
  it("pede na primeira vez", () => {
    expect(deveRecalcular([-22.94, -43.18], null)).toBe(true);
  });

  it("parado no mesmo lugar depois do pedido, não pede de novo", () => {
    expect(deveRecalcular([-22.9401, -43.18], [-22.94, -43.18])).toBe(false); // ~11 m
  });

  it("depois de andar mais que o raio da rota, pede de novo", () => {
    expect(deveRecalcular([-22.941, -43.18], [-22.94, -43.18])).toBe(true); // ~110 m
  });
});

describe("chegada", () => {
  it("chegou quando está a menos de 40 m do fim", () => {
    expect(chegou([[-22.95, -43.18], [-22.93, -43.18]], [-22.9301, -43.18])).toBe(true);
    expect(chegou([[-22.95, -43.18], [-22.93, -43.18]], [-22.94, -43.18])).toBe(false);
  });
});
