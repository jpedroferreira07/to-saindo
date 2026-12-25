import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Coleta } from "@/lib/coletores/comum";

const vazia = (fonte: string): Coleta => ({ fonte, linhas: [], descartadas: 0 });
const risco = vi.hoisted(() => vi.fn());
const chamadas = vi.hoisted(() => [] as unknown[][]);
const erroDoBanco = vi.hoisted(() => ({ atual: null as { message: string } | null }));

vi.mock("@/lib/coletores/alertario", () => ({ coletarAlertaRio: async () => vazia("Alerta Rio") }));
vi.mock("@/lib/coletores/fogocruzado", () => ({ coletarFogoCruzado: async () => vazia("Fogo Cruzado") }));
vi.mock("@/lib/coletores/cemaden", () => ({ coletarCemaden: async () => vazia("Cemaden") }));
vi.mock("@/lib/coletores/inmet", () => ({ coletarInmet: async () => vazia("INMET") }));
vi.mock("@/lib/coletores/cor", () => ({ coletarInterdicoes: async () => Promise.reject(new Error("COR fora do ar")) }));
vi.mock("@/lib/coletores/noticias", () => ({ coletarNoticias: async () => vazia("Notícias") }));
vi.mock("@/lib/coletores/cemaden-rj", () => ({ coletarCemadenRj: risco }));
vi.mock("@/lib/servidor/supabase", () => ({
  clienteServico: () => {
    // Imita a consulta encadeada do Supabase e guarda cada passo.
    const consulta: Record<string, unknown> = { then: (ok: (v: unknown) => void) => ok({ error: erroDoBanco.atual, count: null }) };
    for (const metodo of ["from", "update", "eq", "in", "gt", "upsert"]) {
      consulta[metodo] = (...args: unknown[]) => {
        chamadas.push([metodo, ...args]);
        return consulta;
      };
    }
    return consulta;
  },
}));

const SEGREDO = "segredo-de-teste-com-mais-de-24";
const pedir = async (segredo = SEGREDO) => {
  const { POST } = await import("./route");
  return POST(new Request("http://localhost/api/coletar", { method: "POST", headers: { "x-segredo": segredo } }));
};

describe("POST /api/coletar", () => {
  beforeEach(() => {
    vi.stubEnv("COLETAR_SEGREDO", SEGREDO);
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    chamadas.length = 0;
    erroDoBanco.atual = null;
    risco.mockResolvedValue({ ...vazia("Cemaden-RJ (Defesa Civil)"), encerrados: ["deslizamento-3303906"] });
  });

  it("sem o segredo certo não coleta nada", async () => {
    expect((await pedir("errado")).status).toBe(401);
    expect(chamadas).toHaveLength(0);
  });

  it("encerra só as linhas daquela fonte que ainda estão valendo", async () => {
    expect((await pedir()).status).toBe(200);
    expect(chamadas.map((c) => c[0])).toEqual(["from", "update", "eq", "in", "gt"]);
    expect(chamadas[2]).toEqual(["eq", "fonte", "Cemaden-RJ (Defesa Civil)"]);
    expect(chamadas[3]).toEqual(["in", "id_externo", ["deslizamento-3303906"]]);
    expect(chamadas[4][1]).toBe("expira_em");
  });

  it("falha ao encerrar vira aviso, e uma fonte fora do ar não derruba as outras", async () => {
    erroDoBanco.atual = { message: "tempo esgotado" };
    const corpo = await (await pedir()).json();
    const daFonte = (nome: string) => corpo.fontes.find((f: { fonte: string }) => f.fonte.startsWith(nome));
    expect(daFonte("Cemaden-RJ").avisos[0]).toContain("tempo esgotado");
    expect(daFonte("COR").erro).toBe("COR fora do ar");
    expect(corpo.erros).toBe(1);
  });
});
