import { describe, expect, it } from "vitest";
import { lerCalor, lerEstagio, lerSituacao, situacaoRelevante } from "./cidade";

describe("Estágio e calor da cidade (COR)", () => {
  it("lê o estágio com a hora em que começou", () => {
    const json = { cor: "#f2c94c", estagio: "Estágio 2", mensagem: "", id: 1, inicio: "2026-12-19T20:05:14Z" };
    expect(lerEstagio(json)).toEqual({ nivel: 2, desde: "2026-12-19T20:05:14Z" });
    expect(lerEstagio({ estagio: "Estágio 4", inicio: "ontem" })).toEqual({ nivel: 4, desde: null });
  });

  it("lê o calor, com ou sem maiúscula", () => {
    expect(lerCalor("calor 5")).toEqual({ nivel: 5 });
    expect(lerCalor("Calor 1")).toEqual({ nivel: 1 });
  });

  it("formato desconhecido é null, nunca um nível inventado", () => {
    for (const ruim of [null, "", "calor", "calor 9", "calor 12", { erro: 1 }]) expect(lerCalor(ruim)).toBeNull();
    for (const ruim of [null, "Estágio 2", {}, { estagio: "Atenção" }, { estagio: "Estágio 0" }]) expect(lerEstagio(ruim)).toBeNull();
  });

  it("valida a resposta da nossa rota", () => {
    const boa = { estagio: { nivel: 2, desde: null }, calor: { nivel: 5 } };
    expect(lerSituacao(boa)).toEqual(boa);
    expect(lerSituacao({ estagio: { nivel: 8, desde: null }, calor: null })).toBeNull();
    expect(lerSituacao("oi")).toBeNull();
  });

  it("só mostra o que foge do normal: estágio a partir do 2 e calor a partir do 3", () => {
    expect(situacaoRelevante({ estagio: { nivel: 1, desde: null }, calor: { nivel: 2 } })).toBeNull();
    expect(situacaoRelevante({ estagio: { nivel: 1, desde: null }, calor: { nivel: 3 } })).toEqual({ estagio: null, calor: { nivel: 3 } });
    expect(situacaoRelevante({ estagio: { nivel: 2, desde: null }, calor: null })).toEqual({ estagio: { nivel: 2, desde: null }, calor: null });
    expect(situacaoRelevante(null)).toBeNull();
  });
});
