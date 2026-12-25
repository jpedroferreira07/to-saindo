import { afterEach, describe, expect, it, vi } from "vitest";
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

describe("enviarReporte", () => {
  const REPORTE = { texto: "Buraco enorme na pista da direita", tipo: "buraco", lat: -22.9519, lng: -43.1833, dispositivo: "teste" } as const;
  const responder = (status: number, corpo: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(corpo), { status })));
  afterEach(() => vi.unstubAllGlobals());

  it("devolve a decisão e o protocolo quando o servidor confirma", async () => {
    responder(200, { decisao: "publicar", protocolo: "6f1c1f0e-8d5c-4b8e-9b3b-2f1d3c4b5a69" });
    await expect(enviarReporte(REPORTE)).resolves.toMatchObject({ decisao: "publicar", protocolo: "6f1c1f0e-8d5c-4b8e-9b3b-2f1d3c4b5a69" });
  });

  it("sem resposta do servidor, avisa que não foi enviado (nunca diz que publicou)", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("falhou"))));
    await expect(enviarReporte(REPORTE)).rejects.toThrow(/Não conseguimos enviar: o servidor não respondeu/);
    responder(502, { erro: "Não foi possível registrar o reporte agora." });
    await expect(enviarReporte(REPORTE)).rejects.toThrow(/Não conseguimos enviar: o servidor não respondeu/);
  });

  it("no limite de envios, mostra o motivo que o servidor deu", async () => {
    responder(429, { erro: "Muitas tentativas seguidas. Tente de novo em instantes." });
    await expect(enviarReporte(REPORTE)).rejects.toThrow("Muitas tentativas seguidas. Tente de novo em instantes.");
  });

  it("recusa ponto fora do estado antes de enviar", async () => {
    await expect(enviarReporte({ texto: "Teste de ponto fora", lat: 0, lng: 0, dispositivo: "t" })).rejects.toThrow(/fora do estado do Rio de Janeiro/);
  });
});
