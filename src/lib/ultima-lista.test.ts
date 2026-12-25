import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eventosExemplo, type Evento } from "./eventos";
import { avisoSemServidor, guardarUltimaLista, lerUltimaLista, seloSemServidor } from "./ultima-lista";

const AGORA = new Date("2026-12-25T21:00:00Z");
const depois = (min: number) => new Date(AGORA.getTime() + min * 60_000);
const evento = (id: string, validadeMin: number): Evento => ({
  ...eventosExemplo(AGORA)[0],
  id,
  exemplo: false,
  expira_em: depois(validadeMin).toISOString(),
});

describe("última lista real", () => {
  const loja = new Map<string, string>();
  beforeEach(() => {
    loja.clear();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => loja.get(k) ?? null, setItem: (k: string, v: string) => void loja.set(k, v) } });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("devolve o que guardou, com a hora, e tira o que já expirou", () => {
    guardarUltimaLista([evento("curta", 30), evento("longa", 300)], AGORA);
    const r = lerUltimaLista(depois(60));
    expect(r?.eventos.map((e) => e.id)).toEqual(["longa"]);
    expect(r?.recebidaEm).toEqual(AGORA);
  });

  it("sem nada guardado, corrompida ou sem armazenamento, devolve null", () => {
    expect(lerUltimaLista(AGORA)).toBeNull();
    for (const ruim of ["{", "[]", '{"eventos":[]}', '{"eventos":1,"recebidaEm":"2026-12-25T21:00:00Z"}', '{"eventos":[],"recebidaEm":"ontem"}']) {
      loja.set("to-saindo:ultima-lista", ruim);
      expect(lerUltimaLista(AGORA)).toBeNull();
    }
    vi.stubGlobal("window", {});
    expect(lerUltimaLista(AGORA)).toBeNull();
    expect(() => guardarUltimaLista([], AGORA)).not.toThrow();
  });

  it("o aviso diz de quando é a lista e nunca sugere que não há nada acontecendo", () => {
    expect(avisoSemServidor(AGORA, depois(12))).toBe("Sem conexão com o servidor: esta lista é das 18h00 (há 12 min) e pode faltar coisa nova.");
    expect(avisoSemServidor(null, AGORA)).toMatch(/não dá para saber/);
    expect(seloSemServidor(AGORA)).toBe("sem conexão, lista das 18h00");
    expect(seloSemServidor(null)).toBe("sem conexão");
  });
});
