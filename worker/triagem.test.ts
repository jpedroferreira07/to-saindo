import { describe, expect, it } from "vitest";
import { SaidaTriagem, triarPendentes, type ReportePendente, type RepositorioTriagem } from "./triagem";

const reporte = (id: string, extra: Partial<ReportePendente> = {}): ReportePendente => ({
  id,
  texto: "Buraco enorme, o João da placa ABC1D23 caiu nele",
  tipo_sugerido: "buraco",
  evento: { id: `ev-${id}`, tipo: "buraco", titulo: "Buraco na Rua Teste", bairro: "Botafogo", inicio: "2026-11-28T15:00:00Z" },
  ...extra,
});

function repoFalso(lista: ReportePendente[]) {
  const publicados: Array<{ id: string; titulo: string; descricao: string | null }> = [];
  const recusados: Array<{ id: string; motivo: string }> = [];
  const repo: RepositorioTriagem = {
    async pendentes(limite) {
      return lista.slice(0, limite);
    },
    async publicar(r, s) {
      publicados.push({ id: r.id, titulo: s.titulo, descricao: s.descricao });
    },
    async recusar(r, motivo) {
      recusados.push({ id: r.id, motivo });
    },
  };
  return { repo, publicados, recusados };
}

const boa = { decisao: "publicar", tipo: "buraco", titulo: "Buraco na Rua Teste", descricao: "Buraco grande na pista, uma pessoa caiu.", severidade: 2 } as const;

describe("SaidaTriagem", () => {
  it("aceita uma saída válida e exige motivo ao recusar", () => {
    expect(SaidaTriagem.safeParse(boa).success).toBe(true);
    expect(SaidaTriagem.safeParse({ ...boa, decisao: "recusar" }).success).toBe(false);
    expect(SaidaTriagem.safeParse({ ...boa, decisao: "recusar", motivo: "Spam." }).success).toBe(true);
  });

  it("recusa tipo inventado, título curto e severidade fora de 1 a 3", () => {
    expect(SaidaTriagem.safeParse({ ...boa, tipo: "ovni" }).success).toBe(false);
    expect(SaidaTriagem.safeParse({ ...boa, titulo: "ab" }).success).toBe(false);
    expect(SaidaTriagem.safeParse({ ...boa, severidade: 4 }).success).toBe(false);
    expect(SaidaTriagem.safeParse({ ...boa, descricao: "x".repeat(281) }).success).toBe(false);
  });
});

describe("triarPendentes", () => {
  it("publica com a descrição limpa que o agente devolveu (nunca o texto bruto)", async () => {
    const { repo, publicados } = repoFalso([reporte("r1")]);
    const r = await triarPendentes({ repo, agente: async () => ({ saida: SaidaTriagem.parse(boa) }) });
    expect(r).toEqual({ publicados: 1, recusados: 0, erros: 0 });
    expect(publicados[0].descricao).not.toMatch(/João|ABC1D23/);
  });

  it("recusa com o motivo do agente", async () => {
    const { repo, recusados } = repoFalso([reporte("r1")]);
    const r = await triarPendentes({ repo, agente: async () => ({ saida: SaidaTriagem.parse({ ...boa, decisao: "recusar", motivo: "Parece uma piada." }) }) });
    expect(r.recusados).toBe(1);
    expect(recusados[0].motivo).toBe("Parece uma piada.");
  });

  it("falha do agente não derruba a rodada: o reporte fica pendente e os outros seguem", async () => {
    const { repo, publicados, recusados } = repoFalso([reporte("r1"), reporte("r2")]);
    const logs: string[] = [];
    const r = await triarPendentes({
      repo,
      log: (m) => logs.push(m),
      agente: async (x) => {
        if (x.id === "r1") throw new Error("PiAgent passou de 20000 ms");
        return { saida: SaidaTriagem.parse(boa) };
      },
    });
    expect(r).toEqual({ publicados: 1, recusados: 0, erros: 1 });
    expect(publicados.map((p) => p.id)).toEqual(["r2"]);
    expect(recusados).toHaveLength(0);
    expect(logs.join("\n")).toMatch(/fica pendente/);
  });

  it("reporte sem ocorrência (apagada) é encerrado sem chamar o agente", async () => {
    const { repo, recusados } = repoFalso([reporte("r1", { evento: null })]);
    let chamado = false;
    await triarPendentes({
      repo,
      agente: async () => {
        chamado = true;
        return { saida: SaidaTriagem.parse(boa) };
      },
    });
    expect(chamado).toBe(false);
    expect(recusados).toHaveLength(1);
  });

  it("respeita o limite por rodada", async () => {
    const { repo, publicados } = repoFalso([reporte("a"), reporte("b"), reporte("c")]);
    await triarPendentes({ repo, limite: 2, agente: async () => ({ saida: SaidaTriagem.parse(boa) }) });
    expect(publicados).toHaveLength(2);
  });
});
