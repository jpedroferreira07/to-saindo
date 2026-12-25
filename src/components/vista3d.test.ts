import { beforeEach, describe, expect, it, vi } from "vitest";

const addProtocol = vi.hoisted(() => vi.fn());
vi.mock("maplibre-gl", () => ({ addProtocol }));

import { CAMADA_PREDIOS, ancorasDoEstilo, clarearPredios, erroSoDaVista3d, instalarVista3d, mostrarVista3d, tileDoEndereco } from "./vista3d";

type Camada = { id: string; type: string; source?: string; "source-layer"?: string; layout?: Record<string, unknown>; paint?: Record<string, unknown> };
const rua = (id: string): Camada => ({ id, type: "line", source: "openmaptiles", "source-layer": "transportation" });
const nome = (id: string): Camada => ({ id, type: "symbol", source: "openmaptiles", "source-layer": "transportation_name", paint: { "text-color": "#8a9099" } });

/** Mapa de mentira: guarda camadas e fontes na ordem, como o MapLibre. */
function mapaFalso(falhar: (o: string) => boolean = () => false) {
  const camadas: Camada[] = [{ id: "agua", type: "fill", source: "openmaptiles", "source-layer": "water" }, rua("rua"), nome("seta"), rua("viaduto"), nome("nome-rua")];
  const fontes = new Map<string, unknown>([["openmaptiles", { tiles: ["https://tiles.exemplo.org/planet/v1/{z}/{x}/{y}.pbf"] }]]);
  const achar = (id: string) => camadas.find((c) => c.id === id);
  const m = {
    camadas,
    fontes,
    getStyle: () => ({ layers: camadas }),
    getLayer: achar,
    getSource: (id: string) => fontes.get(id),
    addSource: (id: string, f: unknown) => {
      if (falhar(id)) throw new Error(`fonte ${id}`);
      fontes.set(id, f);
    },
    addLayer: (c: Camada, antes?: string) => {
      const i = camadas.findIndex((x) => x.id === antes);
      camadas.splice(i < 0 ? camadas.length : i, 0, c);
    },
    moveLayer: (id: string, antes: string) => {
      const [c] = camadas.splice(camadas.findIndex((x) => x.id === id), 1);
      camadas.splice(camadas.findIndex((x) => x.id === antes), 0, c);
    },
    setLayoutProperty: (id: string, k: string, v: unknown) => void ((achar(id)!.layout ??= {})[k] = v),
    setPaintProperty: (id: string, k: string, v: unknown) => void ((achar(id)!.paint ??= {})[k] = v),
    getPaintProperty: (id: string, k: string) => achar(id)?.paint?.[k],
    setTerrain: vi.fn(() => {
      if (falhar("terreno")) throw new Error("terreno");
    }),
    setSky: vi.fn(),
    setLight: vi.fn(),
  };
  return m;
}
const opcoes = { tema: "claro", texto: "#000", fundo: "#fff" } as const;
const instalar = (m: ReturnType<typeof mapaFalso>) => instalarVista3d(m as never, opcoes);

beforeEach(() => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("vista 3D", () => {
  it("prédios entram depois da última rua e antes dos nomes; relevo e água, sob as ruas", () => {
    expect(ancorasDoEstilo(mapaFalso().camadas)).toEqual({ ruas: "rua", textos: "nome-rua" });
    const m = mapaFalso();
    instalar(m);
    const ids = m.camadas.map((c) => c.id);
    expect(ids.slice(0, 9)).toEqual(["agua", "relevo-sombra", "agua-3d", "rua", "seta", "viaduto", "predios-sombra", CAMADA_PREDIOS, "nome-rua"]);
  });

  it("nasce desligada; ligar e desligar devolve o mapa ao estado do 2D", () => {
    const m = mapaFalso();
    instalar(m);
    const do3d = m.camadas.filter((c) => c.layout?.visibility !== undefined);
    expect(do3d.length).toBe(6);
    expect(do3d.every((c) => c.layout?.visibility === "none")).toBe(true);
    mostrarVista3d(m as never, true);
    expect(do3d.every((c) => c.layout?.visibility === "visible")).toBe(true);
    expect(m.getPaintProperty("nome-rua", "text-color")).not.toBe("#8a9099");
    mostrarVista3d(m as never, false);
    expect(do3d.every((c) => c.layout?.visibility === "none")).toBe(true);
    expect(m.getPaintProperty("nome-rua", "text-color")).toBe("#8a9099");
    expect(m.setTerrain).toHaveBeenLastCalledWith(null);
  });

  it("sem relevo, os prédios continuam; sem prédios, o resto continua; nada lança erro", () => {
    const semRelevo = mapaFalso((o) => o.startsWith("relevo") || o === "terreno");
    expect(() => (instalar(semRelevo), mostrarVista3d(semRelevo as never, true))).not.toThrow();
    expect(semRelevo.getLayer(CAMADA_PREDIOS)?.layout?.visibility).toBe("visible");
    const semPredios = mapaFalso((o) => o === "predios");
    expect(() => (instalar(semPredios), mostrarVista3d(semPredios as never, true), clarearPredios(semPredios as never, true))).not.toThrow();
    expect(semPredios.getLayer("relevo-sombra")?.layout?.visibility).toBe("visible");
  });

  it("no 3D a rota fica atrás dos prédios translúcidos; no 2D, por cima dos nomes de rua", () => {
    const m = mapaFalso();
    instalar(m);
    for (const id of ["rota-borda", "rota-linha", "grupos"]) m.addLayer({ id, type: "line", source: "rota" });
    const ordem = () => m.camadas.map((c) => c.id).filter((id) => ["rota-borda", "rota-linha", CAMADA_PREDIOS, "nome-rua", "grupos"].includes(id));
    mostrarVista3d(m as never, true);
    expect(ordem()).toEqual(["rota-borda", "rota-linha", CAMADA_PREDIOS, "nome-rua", "grupos"]);
    mostrarVista3d(m as never, false);
    expect(ordem()).toEqual([CAMADA_PREDIOS, "nome-rua", "rota-borda", "rota-linha", "grupos"]);
  });

  it("com rota os prédios ficam translúcidos e depois voltam", () => {
    const m = mapaFalso();
    instalar(m);
    const cheia = m.getPaintProperty(CAMADA_PREDIOS, "fill-extrusion-opacity") as number;
    clarearPredios(m as never, true);
    expect(m.getPaintProperty(CAMADA_PREDIOS, "fill-extrusion-opacity")).toBeLessThan(cheia);
    clarearPredios(m as never, false);
    expect(m.getPaintProperty(CAMADA_PREDIOS, "fill-extrusion-opacity")).toBe(cheia);
  });

  it("só erro das fontes do 3D é ignorado; o do mapa de base ainda conta", () => {
    for (const sourceId of ["relevo", "relevo-sombra", "predios", "marcos"]) expect(erroSoDaVista3d({ sourceId })).toBe(true);
    for (const e of [{ sourceId: "openmaptiles" }, { sourceId: "ocorrencias" }, { error: new Error("estilo") }, null, undefined]) expect(erroSoDaVista3d(e)).toBe(false);
  });

  it("lê zoom e posição do endereço do tile", () => {
    expect(tileDoEndereco("https://t.org/planet/20261220_080001_pt/14/6226/9259.pbf")).toEqual({ z: 14, x: 6226, y: 9259 });
    expect(tileDoEndereco("https://t.org/14/1/2.pbf?v=3")).toEqual({ z: 14, x: 1, y: 2 });
    expect(tileDoEndereco("https://t.org/planet")).toBeNull();
  });

  it("o protocolo usa o endereço original e, se o tile não for legível, devolve os bytes como vieram", async () => {
    vi.resetModules();
    const novo = await import("./vista3d");
    novo.instalarVista3d(mapaFalso() as never, opcoes);
    novo.instalarVista3d(mapaFalso() as never, opcoes);
    expect(addProtocol).toHaveBeenCalledTimes(1); // registrado uma vez só, mesmo com o mapa refeito a cada tema
    const carregar = addProtocol.mock.calls[0][1] as (p: { url: string }, c: AbortController) => Promise<{ data: ArrayBuffer }>;
    const bytes = new Uint8Array([26, 200, 1, 2]).buffer;
    const pedir = vi.fn(async () => new Response(bytes));
    vi.stubGlobal("fetch", pedir);
    const r = await carregar({ url: "predios://t.org/14/1/2.pbf" }, new AbortController());
    expect(pedir).toHaveBeenCalledWith("https://t.org/14/1/2.pbf", expect.anything());
    expect(new Uint8Array(r.data)).toEqual(new Uint8Array(bytes));
    vi.stubGlobal("fetch", async () => new Response(null, { status: 503 }));
    await expect(carregar({ url: "predios://t.org/14/1/2.pbf" }, new AbortController())).rejects.toThrow("503");
    vi.unstubAllGlobals();
  });
});
