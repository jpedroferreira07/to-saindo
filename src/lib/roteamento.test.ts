import { describe, expect, it } from "vitest";
import { rotaPelasRuas } from "./roteamento";

const TIJUCA = [-22.9255, -43.2333] as const;
const COPACABANA = [-22.9711, -43.1822] as const;

function resposta(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
}

const osrmOk = {
  code: "Ok",
  routes: [
    {
      distance: 11347.3,
      duration: 852.4,
      geometry: {
        type: "LineString",
        coordinates: [
          [-43.2333, -22.9255],
          [-43.21, -22.95],
          [-43.1822, -22.9711],
        ],
      },
    },
  ],
};

describe("rota pelas ruas", () => {
  it("sem chave do ORS usa o OSRM, no perfil do meio escolhido, e devolve [lat, lng]", async () => {
    const urls: string[] = [];
    const r = await rotaPelasRuas(TIJUCA, COPACABANA, "a_pe", {
      buscar: (async (url: string) => {
        urls.push(url);
        return resposta(osrmOk);
      }) as typeof fetch,
    });
    expect(urls[0]).toContain("/routed-foot/");
    expect(r.caminho).toHaveLength(3);
    expect(r.caminho[1]).toEqual([-22.95, -43.21]);
    expect(r.distanciaM).toBe(11347);
    expect(r.duracaoS).toBe(852);
  });

  it("se o ORS falhar, cai no OSRM", async () => {
    const urls: string[] = [];
    const r = await rotaPelasRuas(TIJUCA, COPACABANA, "carro", {
      chaveOrs: "chave-de-teste",
      buscar: (async (url: string) => {
        urls.push(url);
        return url.includes("openrouteservice") ? resposta({ erro: "fora" }, 503) : resposta(osrmOk);
      }) as typeof fetch,
    });
    expect(urls).toHaveLength(2);
    expect(r.caminho.length).toBeGreaterThan(2);
  });

  it("nunca inventa linha reta: se todos falharem, lança erro", async () => {
    await expect(
      rotaPelasRuas(TIJUCA, COPACABANA, "carro", { buscar: (async () => resposta({ code: "NoRoute", routes: [] })) as typeof fetch }),
    ).rejects.toThrow();
  });
});
