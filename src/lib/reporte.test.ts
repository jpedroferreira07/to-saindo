import { describe, expect, it } from "vitest";
import { enviarReporte, tituloDoReporte } from "./api";
import { descricaoDoLocal } from "./useEnderecoDoPonto";

describe("tituloDoReporte", () => {
  it("junta o tipo e a rua com a preposição certa", () => {
    expect(tituloDoReporte("buraco", "Rua Voluntários da Pátria")).toBe("Buraco na Rua Voluntários da Pátria");
    expect(tituloDoReporte("alagamento", "Avenida Brasil")).toBe("Alagamento na Avenida Brasil");
    expect(tituloDoReporte("acidente", "Túnel Rebouças")).toBe("Acidente no Túnel Rebouças");
    expect(tituloDoReporte("buraco", "Botafogo Praia")).toBe("Buraco em Botafogo Praia");
  });

  it("sem rua devolve só o tipo; tipo 'outro' ou ausente vira 'Reporte'", () => {
    expect(tituloDoReporte("buraco")).toBe("Buraco na pista");
    expect(tituloDoReporte(undefined, "Rua Teste")).toBe("Reporte na Rua Teste");
    expect(tituloDoReporte("outro", "  ")).toBe("Reporte");
  });
});

describe("descricaoDoLocal", () => {
  it("mostra rua e bairro, e explica quando não achou", () => {
    expect(descricaoDoLocal({ endereco: { rua: "Rua X", bairro: "Tijuca" }, carregando: false })).toBe("Rua X, Tijuca");
    expect(descricaoDoLocal({ endereco: { bairro: "Tijuca" }, carregando: false })).toBe("Tijuca");
    expect(descricaoDoLocal({ endereco: undefined, carregando: true })).toBe("Procurando a rua…");
    expect(descricaoDoLocal({ endereco: null, carregando: false })).toMatch(/Rua não encontrada/);
    expect(descricaoDoLocal({ endereco: null, carregando: false }, true)).toBe("Fora do estado do Rio de Janeiro");
  });
});

describe("enviarReporte (plano B, sem servidor)", () => {
  it("guarda o texto como descrição, a rua no título e o bairro do endereço", async () => {
    const r = await enviarReporte({
      texto: "Buraco enorme na pista da direita",
      tipo: "buraco",
      lat: -22.9519,
      lng: -43.1833,
      dispositivo: "teste",
      endereco: { rua: "Rua Voluntários da Pátria", bairro: "Botafogo" },
    });
    expect(r.origem).toBe("exemplo");
    expect(r.dados.evento?.titulo).toBe("Buraco na Rua Voluntários da Pátria");
    expect(r.dados.evento?.descricao).toBe("Buraco enorme na pista da direita");
    expect(r.dados.evento?.bairro).toBe("Botafogo");
    expect(r.dados.evento?.lat).toBe(-22.9519);
  });

  it("recusa ponto fora do estado antes de enviar", async () => {
    await expect(enviarReporte({ texto: "Teste de ponto fora", lat: 0, lng: 0, dispositivo: "t" })).rejects.toThrow(/fora do estado do Rio de Janeiro/);
  });
});
