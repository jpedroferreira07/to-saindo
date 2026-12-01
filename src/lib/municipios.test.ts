import { describe, expect, it } from "vitest";
import { ESTADO_BOUNDS, dentroDoRetanguloDoEstado, pontoNoPoligono } from "./geo";
import { BAIRROS } from "./bairros";
import { dentroDoEstado, municipioDoPonto } from "./municipio-do-ponto";
import { CAPITAL, MUNICIPIOS, municipioPorIbge, municipioPorNome, municipioPorSlug } from "./municipios";

describe("municípios do estado do RJ", () => {
  it("tem os 92 municípios, com slugs e códigos únicos", () => {
    expect(MUNICIPIOS).toHaveLength(92);
    expect(new Set(MUNICIPIOS.map((m) => m.slug)).size).toBe(92);
    expect(new Set(MUNICIPIOS.map((m) => m.ibge)).size).toBe(92);
  });

  it("acha município por nome sem depender de acento ou caixa", () => {
    expect(municipioPorNome("NITERÓI")?.ibge).toBe(3303302);
    expect(municipioPorNome("niteroi")?.nome).toBe("Niterói");
    expect(municipioPorNome("Atlântida")).toBeNull();
  });

  it("acha por slug e por código do IBGE; a capital é o Rio de Janeiro", () => {
    expect(municipioPorSlug("duque-de-caxias")?.nome).toBe("Duque de Caxias");
    expect(municipioPorSlug(null)).toBeNull();
    expect(municipioPorIbge(3302403)?.nome).toBe("Macaé");
    expect(municipioPorIbge(1)).toBeNull();
    expect(CAPITAL.nome).toBe("Rio de Janeiro");
    expect(CAPITAL.ibge).toBe(3304557);
  });
});

describe("município de um ponto", () => {
  it("devolve o município certo em pontos conhecidos", () => {
    expect(municipioDoPonto(-22.905, -43.108)?.nome).toBe("Niterói"); // Icaraí
    expect(municipioDoPonto(-22.371, -41.786)?.nome).toBe("Macaé");
    expect(municipioDoPonto(-22.9227, -43.2366)?.nome).toBe("Rio de Janeiro"); // Tijuca
    expect(municipioDoPonto(-22.7856, -43.3117)?.nome).toBe("Duque de Caxias");
  });

  it("devolve null no mar e fora do estado", () => {
    expect(municipioDoPonto(-23.2, -43.1)).toBeNull(); // oceano
    expect(municipioDoPonto(-22.86, -43.15)).toBeNull(); // meio da Baía de Guanabara
    expect(municipioDoPonto(-21.76, -43.35)).toBeNull(); // Juiz de Fora/MG
    expect(municipioDoPonto(-23.55, -46.63)).toBeNull(); // São Paulo
    expect(municipioDoPonto(Number.NaN, -43.1)).toBeNull();
  });

  it("todo centro de bairro da capital cai no Rio de Janeiro (a orla não pode ficar fora da malha)", () => {
    const fora = BAIRROS.filter((b) => municipioDoPonto(b.lat, b.lng)?.nome !== "Rio de Janeiro").map((b) => b.nome);
    expect(fora).toEqual([]);
  });

  it("o centro de cada um dos 92 municípios cai dentro do próprio município (senão as ocorrências dele seriam descartadas)", () => {
    const fora = MUNICIPIOS.filter((m) => municipioDoPonto(m.lat, m.lng)?.ibge !== m.ibge).map((m) => m.nome);
    expect(fora).toEqual([]);
  });

  it("dentroDoRetanguloDoEstado é a versão barata, sem o desenho do estado", () => {
    expect(dentroDoRetanguloDoEstado(-22.905, -43.108)).toBe(true);
    expect(dentroDoRetanguloDoEstado(-23.55, -46.63)).toBe(false);
    expect(dentroDoRetanguloDoEstado(Number.NaN, -43.1)).toBe(false);
  });

  it("dentroDoEstado acompanha municipioDoPonto", () => {
    expect(dentroDoEstado(-22.905, -43.108)).toBe(true);
    expect(dentroDoEstado(-21.76, -43.35)).toBe(false);
  });

  it("o retângulo do estado cobre o centro de todo município", () => {
    const [[oeste, sul], [leste, norte]] = ESTADO_BOUNDS;
    for (const m of MUNICIPIOS) {
      expect(m.lng).toBeGreaterThanOrEqual(oeste);
      expect(m.lng).toBeLessThanOrEqual(leste);
      expect(m.lat).toBeGreaterThanOrEqual(sul);
      expect(m.lat).toBeLessThanOrEqual(norte);
    }
  });

  it("pontoNoPoligono: dentro, fora e anel com buraco tratado pelo chamador", () => {
    const quadrado: [number, number][] = [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]];
    expect(pontoNoPoligono([2, 2], quadrado)).toBe(true); // [lat, lng] = [2, 2]
    expect(pontoNoPoligono([5, 2], quadrado)).toBe(false);
    expect(pontoNoPoligono([2, -1], quadrado)).toBe(false);
  });
});
