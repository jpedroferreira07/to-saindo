import { describe, expect, it, vi } from "vitest";
import type { Evento } from "../src/lib/eventos";
import { criarFerramentas, type ContextoAgente, type EstadoAgente } from "./agente";
import type { EventoComCriacao, RecomendacaoExistente } from "./dados";
import { executarRodada, type Repositorio } from "./rodada";
import { RecomendacaoSchema, type Recomendacao, type Rota, type RotaCalculada } from "./tipos";

const ROTA: Rota = {
  id: "11111111-1111-4111-8111-111111111111",
  user_id: "22222222-2222-4222-8222-222222222222",
  nome: "Casa Trabalho", origem_nome: "Casa", origem_lat: -22.86, origem_lng: -43.3,
  destino_nome: "Trabalho", destino_lat: -22.86, destino_lng: -43.2,
  chegada: "08:00:00", dias: [1, 2, 3, 4, 5], modo: "carro", ativa: true,
};
const RAPIDA: RotaCalculada = { linha: [[-22.86, -43.3], [-22.86, -43.2]], distancia_m: 20000, duracao_min: 38, caminho: "Avenida Brasil" };
// Segunda 30/11/2026. Sair às 07h07 (Rio): às 06h30 faltam 37 min; às 05h30 faltam 97 min.
const SEG_0630 = new Date("2026-11-30T09:30:00Z");
const SEG_0530 = new Date("2026-11-30T08:30:00Z");
const DOM_0630 = new Date("2026-11-29T09:30:00Z");

function ocorrencia(id: string, severidade: 1 | 2 | 3, criadoEm: string): EventoComCriacao {
  const evento: Evento = {
    id, tipo: "acidente", categoria: "mobilidade", titulo: "Acidente na Avenida Brasil", bairro: "Bonsucesso", municipio: "Rio de Janeiro",
    lat: -22.86, lng: -43.25, inicio: "2026-11-30T09:10:00Z", expira_em: "2026-11-30T14:00:00Z",
    fonte: "G1 Rio", origem: "noticia", confianca: "confirmado", severidade, confirmacoes: 1, exemplo: false,
  };
  return { evento, criadoEm };
}

/** Repositório em memória que imita a regra única (rota, dia, versão) e o envio reservado uma só vez. */
function repoFalso(eventos: EventoComCriacao[]) {
  const linhas: Array<{ id: string; dia: string; versao: number; por: string; rec: Recomendacao; criado_em: string; enviada_em: string | null }> = [];
  const repo: Repositorio = {
    rotas: async () => [ROTA],
    eventos: async () => eventos,
    recomendacoesDoDia: async (_r, dia): Promise<RecomendacaoExistente[]> =>
      linhas.filter((l) => l.dia === dia).map((l) => ({ id: l.id, versao: l.versao, criado_em: l.criado_em, ocorrencias: l.rec.ocorrencias_consideradas, enviada_em: l.enviada_em })),
    gravar: async (_rota, dia, versao, rec, por) => {
      if (linhas.some((l) => l.dia === dia && l.versao === versao)) return null;
      const id = `rec-${linhas.length + 1}`;
      linhas.push({ id, dia, versao, por, rec, criado_em: new Date().toISOString(), enviada_em: null });
      return id;
    },
    reservarEnvio: async (id) => {
      const l = linhas.find((x) => x.id === id)!;
      if (l.enviada_em) return false;
      l.enviada_em = "agora";
      return true;
    },
  };
  return { repo, linhas };
}

const calcular = vi.fn(async () => RAPIDA);
const agenteQueFalha = vi.fn(async () => {
  throw new Error("PiAgent passou de 20000 ms");
});

describe("rodada do worker", () => {
  it("PiAgent falhou: grava pelo plano B, marcada como regra, e o aviso sai", async () => {
    const { repo, linhas } = repoFalso([]);
    const avisar = vi.fn(async () => {});
    const r = await executarRodada({ repo, agora: SEG_0630, calcular, agente: agenteQueFalha, avisar });
    expect(r.geradas).toHaveLength(1);
    expect(r.geradas[0].por).toBe("regra");
    expect(r.geradas[0].motivoDoPlanoB).toMatch(/20000/);
    expect(linhas[0].rec.folga_min).toBe(15);
    expect(avisar).toHaveBeenCalledTimes(1);
  });

  it("PiAgent respondeu: grava como agente", async () => {
    const { repo } = repoFalso([]);
    const rec: Recomendacao = RecomendacaoSchema.parse({
      rota_id: ROTA.id, sair_as: "2026-11-30T07:07:00-03:00", caminho: "Avenida Brasil", duracao_min: 38, folga_min: 15,
      resumo: "Saia às 07h07 pela Avenida Brasil. Sem ocorrência registrada nas fontes consultadas.", ocorrencias_consideradas: [],
    });
    const agente = vi.fn(async () => ({ recomendacao: rec, consumo: { entrada: 900, saida: 120, cache: 0, total: 1020 }, modelo: "claude-haiku-5-5", duracaoMs: 3000 }));
    const r = await executarRodada({ repo, agora: SEG_0630, calcular, agente });
    expect(r.geradas[0].por).toBe("agente");
    expect(r.geradas[0].consumo?.total).toBe(1020);
  });

  it("deduplicação: rodar de novo não gera outra recomendação nem outro aviso", async () => {
    const { repo, linhas } = repoFalso([]);
    const avisar = vi.fn(async () => {});
    await executarRodada({ repo, agora: SEG_0630, calcular, agente: agenteQueFalha, avisar });
    const segunda = await executarRodada({ repo, agora: new Date(SEG_0630.getTime() + 300_000), calcular, agente: agenteQueFalha, avisar });
    expect(segunda.geradas).toHaveLength(0);
    expect(linhas).toHaveLength(1);
    expect(avisar).toHaveBeenCalledTimes(1);
  });

  it("antes dos 60 min não gera", async () => {
    const { repo, linhas } = repoFalso([]);
    const r = await executarRodada({ repo, agora: SEG_0530, calcular, agente: agenteQueFalha });
    expect(r.geradas).toHaveLength(0);
    expect(linhas).toHaveLength(0);
  });

  it("dia fora da rota não gera; forçar (demo) gera", async () => {
    const { repo } = repoFalso([]);
    expect((await executarRodada({ repo, agora: DOM_0630, calcular, agente: agenteQueFalha })).geradas).toHaveLength(0);
    expect((await executarRodada({ repo, agora: DOM_0630, calcular, agente: agenteQueFalha, forcar: true })).geradas).toHaveLength(1);
  });

  it("ocorrência grave nova depois da primeira gera a versão 2 (Mudou), uma vez só", async () => {
    const eventos: EventoComCriacao[] = [];
    const { repo, linhas } = repoFalso(eventos);
    await executarRodada({ repo, agora: SEG_0630, calcular, agente: agenteQueFalha });
    expect(linhas).toHaveLength(1);
    eventos.push(ocorrencia("e-nova", 3, "2999-01-01T00:00:00Z"));
    const r = await executarRodada({ repo, agora: new Date(SEG_0630.getTime() + 600_000), calcular, agente: agenteQueFalha });
    expect(r.geradas[0].versao).toBe(2);
    expect(linhas[1].rec.resumo).toMatch(/^Mudou:/);
    expect(linhas[1].rec.ocorrencias_consideradas).toContain("e-nova");
    const terceira = await executarRodada({ repo, agora: new Date(SEG_0630.getTime() + 900_000), calcular, agente: agenteQueFalha });
    expect(terceira.geradas).toHaveLength(0);
  });

  it("ocorrência de severidade 1 nova não dispara reavaliação", async () => {
    const eventos: EventoComCriacao[] = [];
    const { repo, linhas } = repoFalso(eventos);
    await executarRodada({ repo, agora: SEG_0630, calcular, agente: agenteQueFalha });
    eventos.push(ocorrencia("leve", 1, "2999-01-01T00:00:00Z"));
    await executarRodada({ repo, agora: new Date(SEG_0630.getTime() + 600_000), calcular, agente: agenteQueFalha });
    expect(linhas).toHaveLength(1);
  });

  it("falha do aviso não desfaz a recomendação; erro do ORS conta como erro e tenta depois", async () => {
    const { repo, linhas } = repoFalso([]);
    const r = await executarRodada({ repo, agora: SEG_0630, calcular, agente: agenteQueFalha, avisar: async () => { throw new Error("push fora"); } });
    expect(r.geradas).toHaveLength(1);
    expect(linhas).toHaveLength(1);
    const { repo: repo2 } = repoFalso([]);
    const orsFora = vi.fn(async () => { throw new Error("OpenRouteService respondeu 503"); });
    const r2 = await executarRodada({ repo: repo2, agora: SEG_0630, calcular: orsFora, agente: agenteQueFalha });
    expect(r2.erros).toBe(1);
    expect(r2.geradas).toHaveLength(0);
  });
});

describe("ferramentas do agente", () => {
  function montar(extra: Partial<ContextoAgente> = {}) {
    const ctx: ContextoAgente = {
      rota: ROTA, chegada: new Date("2026-11-30T11:00:00Z"), agora: SEG_0630,
      eventos: [ocorrencia("e1", 2, "2026-11-30T09:15:00Z").evento], rapida: RAPIDA, versao: 1, ...extra,
    };
    const estado: EstadoAgente = { rotas: new Map([["r1", RAPIDA]]), chamadas: 0, alternativas: 0, salva: null };
    const f = Object.fromEntries(criarFerramentas(ctx, estado).map((t) => [t.name, t]));
    const chamar = (nome: string, params: unknown) => (f[nome].execute as unknown as (id: string, p: unknown) => Promise<{ content: Array<{ text: string }> }>)("t", params);
    return { estado, chamar };
  }
  const salvar = { rota_ref: "r1", folga_min: 20, resumo: "Saia às 07h02 pela Avenida Brasil. Acidente (G1 Rio, 06h10, confirmado) no caminho; leva 38 min sem trânsito em tempo real.", ocorrencias_consideradas: ["e1"] };

  it("salvar usa a duração e a hora calculadas pelo sistema, não as do modelo", async () => {
    const { estado, chamar } = montar();
    await chamar("salvar_recomendacao", salvar);
    expect(estado.salva?.duracao_min).toBe(38);
    expect(estado.salva?.sair_as).toBe("2026-11-30T07:02:00-03:00"); // 08:00 - 38 - 20
    expect(estado.salva?.ocorrencias_consideradas).toEqual(["e1"]);
  });
  it("recusa id de ocorrência que não é do caminho", async () => {
    const { chamar } = montar();
    await expect(chamar("salvar_recomendacao", { ...salvar, ocorrencias_consideradas: ["inventada"] })).rejects.toThrow(/não está perto/);
  });
  it("recusa resumo que rotula o local como perigoso", async () => {
    const { chamar } = montar();
    await expect(chamar("salvar_recomendacao", { ...salvar, resumo: "Evite a Penha, é um bairro perigoso e há acidente por lá." })).rejects.toThrow(/inválida/);
  });
  it("recusa resumo que vaza a referência interna da rota", async () => {
    const { chamar } = montar();
    await expect(chamar("salvar_recomendacao", { ...salvar, resumo: "Saia às 07h02 pela r2 (Avenida Brasil), 38 min sem trânsito em tempo real." })).rejects.toThrow(/referência interna/);
  });
  it("recusa resumo com hora de saída diferente da calculada pelo sistema", async () => {
    const { chamar } = montar();
    await expect(chamar("salvar_recomendacao", { ...salvar, resumo: "Saia às 07h30 pela Avenida Brasil, 38 min sem trânsito em tempo real." })).rejects.toThrow(/hora calculada é 07h02/);
  });
  it("referência de rota inexistente dá erro claro", async () => {
    const { chamar } = montar();
    await expect(chamar("ocorrencias_no_caminho", { rota_ref: "r9" })).rejects.toThrow(/não existe/);
  });
  it("lista ocorrências com fonte, hora e confiança", async () => {
    const { chamar } = montar();
    const r = await chamar("ocorrencias_no_caminho", { rota_ref: "r1" });
    expect(r.content[0].text).toMatch(/"fonte":"G1 Rio".*"hora":"06h10".*"confianca":"confirmado"/);
  });
  it("na versão 2, o resumo ganha o prefixo Mudou:", async () => {
    const { estado, chamar } = montar({ versao: 2 });
    await chamar("salvar_recomendacao", salvar);
    expect(estado.salva?.resumo).toMatch(/^Mudou:/);
  });
  it("limita as chamadas de ferramenta por rodada", async () => {
    const { chamar } = montar();
    for (let i = 0; i < 8; i++) await chamar("rotas_do_usuario", {});
    await expect(chamar("rotas_do_usuario", {})).rejects.toThrow(/Limite/);
  });
  it("limita as rotas alternativas e usa só ocorrências ativas", async () => {
    const calc = vi.fn(async () => ({ ...RAPIDA, caminho: "Linha Amarela", duracao_min: 45 }));
    const { chamar } = montar({ calcular: calc });
    await expect(chamar("calcular_rota", { evitar_ocorrencias: ["nao-existe"] })).rejects.toThrow(/Nenhum/);
    const r = await chamar("calcular_rota", { evitar_ocorrencias: ["e1"] });
    expect(r.content[0].text).toMatch(/"ref":"r2"/);
    await chamar("calcular_rota", { evitar_ocorrencias: ["e1"] });
    await expect(chamar("calcular_rota", { evitar_ocorrencias: ["e1"] })).rejects.toThrow(/Limite de rotas/);
  });
});
