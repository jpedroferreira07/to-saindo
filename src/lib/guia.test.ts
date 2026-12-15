import { describe, expect, it } from "vitest";
import { chegou, rumoDoMovimento, restanteDaRota, suavizarRumo } from "./guia";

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

describe("chegada", () => {
  it("chegou quando está a menos de 40 m do fim", () => {
    expect(chegou([[-22.95, -43.18], [-22.93, -43.18]], [-22.9301, -43.18])).toBe(true);
    expect(chegou([[-22.95, -43.18], [-22.93, -43.18]], [-22.94, -43.18])).toBe(false);
  });
});
