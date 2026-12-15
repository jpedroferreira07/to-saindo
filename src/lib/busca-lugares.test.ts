import { describe, expect, it, vi } from "vitest";
import { buscarComFallback, buscarNasRuas, lerPhoton, type Rua } from "./servidor/busca-lugares";
import type { Endereco } from "./servidor/nominatim";

const RUAS: Rua[] = [
  { nome: "Rua Conde de Bonfim", municipio: "Rio de Janeiro", lat: -22.9246, lng: -43.2331 },
  { nome: "Rua Conde de Irajá", municipio: "Rio de Janeiro", lat: -22.9531, lng: -43.1893 },
  { nome: "Avenida Brasil", municipio: "Rio de Janeiro", lat: -22.8636, lng: -43.2597 },
  { nome: "Avenida Brasil", municipio: "Niterói", lat: -22.89, lng: -43.12 },
  { nome: "Rua São Clemente", municipio: "Rio de Janeiro", lat: -22.9519, lng: -43.1936 },
];
const DO_PHOTON: Endereco[] = [{ nome: "Rua Conde de Bonfim, Tijuca, Rio de Janeiro", lat: -22.9246, lng: -43.2331, municipio: "Rio de Janeiro" }];

describe("busca nas ruas (plano B)", () => {
  it("acha por prefixo de cada palavra, sem acento e sem diferenciar maiúsculas", () => {
    expect(buscarNasRuas("conde bon", RUAS).map((r) => r.nome)).toEqual(["Rua Conde de Bonfim, Rio de Janeiro"]);
    expect(buscarNasRuas("SAO clem", RUAS).map((r) => r.nome)).toEqual(["Rua São Clemente, Rio de Janeiro"]);
  });

  it("a ordem das palavras não importa e todas precisam casar", () => {
    expect(buscarNasRuas("bonfim conde", RUAS)).toHaveLength(1);
    expect(buscarNasRuas("conde xyz", RUAS)).toEqual([]);
  });

  it("nome que começa com o que foi digitado vem antes; respeita o limite", () => {
    const r = buscarNasRuas("avenida", RUAS, 1);
    expect(r).toHaveLength(1);
    expect(buscarNasRuas("brasil", RUAS)).toHaveLength(2);
  });

  it("empate entre municípios: a capital vem primeiro", () => {
    const ruas: Rua[] = [
      { nome: "Avenida Atlântica", municipio: "Belford Roxo", lat: -22.76, lng: -43.4 },
      { nome: "Avenida Atlântica", municipio: "Rio de Janeiro", lat: -22.97, lng: -43.18 },
    ];
    expect(buscarNasRuas("atlantica", ruas).map((r) => r.municipio)).toEqual(["Rio de Janeiro", "Belford Roxo"]);
  });

  it("consulta vazia ou curta demais não devolve nada", () => {
    expect(buscarNasRuas("  ", RUAS)).toEqual([]);
    expect(buscarNasRuas("a", RUAS)).toEqual([]);
  });
});

describe("leitura da resposta do Photon", () => {
  const resposta = (lng: number, lat: number, extra = {}) => ({
    features: [{ geometry: { coordinates: [lng, lat] }, properties: { name: "Rua Conde de Bonfim", district: "Tijuca", city: "Rio de Janeiro", ...extra } }],
  });

  it("vira endereço com nome, bairro e município do desenho do estado", () => {
    const r = lerPhoton(resposta(-43.2331, -22.9246));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ lat: -22.9246, lng: -43.2331, bairro: "Tijuca", municipio: "Rio de Janeiro" });
    expect(r[0].nome).toContain("Rua Conde de Bonfim");
  });

  it("a mesma rua em vários trechos vira uma sugestão só", () => {
    const f = { geometry: { coordinates: [-43.2331, -22.9246] }, properties: { name: "Rua Conde de Bonfim", district: "Tijuca", city: "Rio de Janeiro" } };
    expect(lerPhoton({ features: [f, { ...f, geometry: { coordinates: [-43.24, -22.93] } }] })).toHaveLength(1);
  });

  it("descarta o que cai fora do estado (Minas, mar)", () => {
    expect(lerPhoton(resposta(-43.9, -19.9))).toEqual([]);
    expect(lerPhoton(resposta(-42.0, -23.2))).toEqual([]);
  });

  it("resposta fora do formato lança erro (conta como Photon falhando)", () => {
    expect(() => lerPhoton({ nada: 1 })).toThrow();
  });
});

describe("Photon primeiro, lista de ruas como plano B", () => {
  it("busca com resultado no Photon devolve o resultado do Photon, sem olhar a lista", async () => {
    const photon = vi.fn().mockResolvedValue(DO_PHOTON);
    const ruas = vi.fn().mockReturnValue([]);
    const r = await buscarComFallback("conde de bonfim", { photon, ruas });
    expect(r).toEqual(DO_PHOTON);
    expect(ruas).not.toHaveBeenCalled();
  });

  it("Photon sem resultado: devolve os dados da lista de ruas", async () => {
    const photon = vi.fn().mockResolvedValue([]);
    const r = await buscarComFallback("conde de bonfim", { photon, ruas: (q) => buscarNasRuas(q, RUAS) });
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ nome: expect.stringContaining("Conde de Bonfim"), municipio: "Rio de Janeiro", lat: -22.9246 });
  });

  it("Photon falhando (erro de rede, HTTP, formato): devolve os dados da lista de ruas", async () => {
    const photon = vi.fn().mockRejectedValue(new Error("Photon respondeu HTTP 503"));
    const r = await buscarComFallback("avenida brasil", { photon, ruas: (q) => buscarNasRuas(q, RUAS) });
    expect(r.map((x) => x.municipio).sort()).toEqual(["Niterói", "Rio de Janeiro"]);
  });

  it("os dois sem resultado: lista vazia", async () => {
    const r = await buscarComFallback("rua que nao existe", { photon: async () => [], ruas: (q) => buscarNasRuas(q, RUAS) });
    expect(r).toEqual([]);
  });
});
