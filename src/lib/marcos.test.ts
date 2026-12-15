import { describe, expect, it } from "vitest";
import { MARCOS, marcosParaGeoJson } from "./marcos";
import { municipioDoPonto } from "./municipio-do-ponto";

describe("pontos marcantes do mapa 3D", () => {
  it("cada um tem nome e cai em terra, dentro do município do Rio de Janeiro", () => {
    expect(MARCOS.length).toBeGreaterThanOrEqual(6);
    for (const m of MARCOS) {
      expect(m.nome.length).toBeGreaterThan(2);
      expect(municipioDoPonto(m.lat, m.lng)?.nome, m.nome).toBe("Rio de Janeiro");
    }
  });

  it("nomes não se repetem", () => {
    expect(new Set(MARCOS.map((m) => m.nome)).size).toBe(MARCOS.length);
  });

  it("vira GeoJSON com [lng, lat] e o nome como propriedade", () => {
    const g = marcosParaGeoJson();
    expect(g.features).toHaveLength(MARCOS.length);
    expect(g.features[0].geometry.coordinates).toEqual([MARCOS[0].lng, MARCOS[0].lat]);
    expect(g.features[0].properties.nome).toBe(MARCOS[0].nome);
  });
});
