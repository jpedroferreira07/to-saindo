import { describe, expect, it } from "vitest";
import { rotulaRiscoSemDado } from "./tipos";

describe("rótulo de risco só com dado", () => {
  it("barra o rótulo solto, sem número de ocorrências", () => {
    expect(rotulaRiscoSemDado("Evite a Penha, é um bairro perigoso e há acidente por lá.")).toBe(true);
    expect(rotulaRiscoSemDado("Atenção: área de risco na Maré às 18h.")).toBe(true); // hora não é dado de ocorrência
    expect(rotulaRiscoSemDado("Essa região perigosa é melhor evitar.")).toBe(true);
  });

  it("deixa passar quando cita quantas ocorrências, de que tipo", () => {
    expect(rotulaRiscoSemDado("Área de risco: 5 assaltos nas últimas 24 h na Penha (Fogo Cruzado). Se puder, desvie.")).toBe(false);
    expect(rotulaRiscoSemDado("A região é de risco hoje: 3 tiroteios registrados desde as 06h, segundo o Fogo Cruzado.")).toBe(false);
  });

  it("nunca vale para rotular a comunidade ou as pessoas, nem com número", () => {
    expect(rotulaRiscoSemDado("Comunidade perigosa: 4 tiroteios hoje.")).toBe(true);
    expect(rotulaRiscoSemDado("Evite a comunidade, houve 4 tiroteios.")).toBe(true);
  });

  it("texto sem rótulo de risco passa", () => {
    expect(rotulaRiscoSemDado("Acidente na Avenida Brasil às 08h, segundo o COR.")).toBe(false);
  });
});
