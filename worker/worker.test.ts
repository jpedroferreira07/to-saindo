import { describe, expect, it } from "vitest";
import type { Evento } from "../src/lib/eventos";
import { contexto, SISTEMA_ASSISTENTE } from "./assistente";
import { SISTEMA_TRIAGEM } from "./triagem";
import { dataNoRio, horaDeSair, instanteDeChegada, isoDoRio, janelaDeAviso, minutosDoDia, rodaHoje } from "./horario";
import { escolherRota, montarRecomendacao, textoDaRegra } from "./regra";
import { RecomendacaoSchema, type RotaCalculada } from "./tipos";

const agora = new Date("2026-11-30T09:00:00Z"); // segunda 06:00 no Rio
const ROTA_ID = "11111111-1111-4111-8111-111111111111";

function evento(p: Partial<Evento>): Evento {
  return {
    id: "e1", tipo: "acidente", categoria: "mobilidade", titulo: "Acidente na Av. Brasil", bairro: "Bonsucesso", municipio: "Rio de Janeiro",
    lat: -22.86, lng: -43.25, inicio: "2026-11-30T09:40:00Z", expira_em: "2026-11-30T12:00:00Z",
    fonte: "G1 Rio", origem: "noticia", confianca: "confirmado", severidade: 2, confirmacoes: 1, exemplo: false, ...p,
  };
}
const rota = (linha: RotaCalculada["linha"], caminho = "Av. Brasil", duracao_min = 38): RotaCalculada => ({ linha, distancia_m: 20000, duracao_min, caminho });
const RAPIDA = rota([[-22.86, -43.3], [-22.86, -43.2]]);
const LONGE = rota([[-22.95, -43.3], [-22.95, -43.2]], "Linha Amarela", 45);

describe("horário do Rio", () => {
  it("dia e semana no fuso do Rio, mesmo quando em UTC já é outro dia", () => {
    expect(dataNoRio(new Date("2026-12-01T01:30:00Z"))).toEqual({ dia: "2026-11-30", semana: 1 });
    expect(dataNoRio(new Date("2026-11-29T15:00:00Z")).semana).toBe(0);
  });
  it("só roda nos dias marcados", () => {
    expect(rodaHoje([1, 2, 3, 4, 5], agora)).toBe(true);
    expect(rodaHoje([0, 6], agora)).toBe(false);
  });
  it("lê a hora do Postgres e rejeita lixo", () => {
    expect(minutosDoDia("08:00:00")).toBe(480);
    expect(minutosDoDia("24:00")).toBeNull();
    expect(instanteDeChegada("2026-11-30", "abc")).toBeNull();
  });
  it("hora de sair = chegada - duração - folga", () => {
    const chegada = instanteDeChegada("2026-11-30", "08:00:00")!;
    expect(isoDoRio(horaDeSair(chegada, 38, 15))).toBe("2026-11-30T07:07:00-03:00");
  });
  it("janela: gera com 60 min ou menos, não gera antes, não gera depois de chegar", () => {
    const chegada = instanteDeChegada("2026-11-30", "08:00")!;
    const sair = horaDeSair(chegada, 38, 15);
    const em = (min: number) => new Date(sair.getTime() - min * 60_000);
    expect(janelaDeAviso(em(61), sair, chegada).gerar).toBe(false);
    expect(janelaDeAviso(em(60), sair, chegada).gerar).toBe(true);
    expect(janelaDeAviso(em(-10), sair, chegada).gerar).toBe(true);
    expect(janelaDeAviso(new Date(chegada.getTime() + 60_000), sair, chegada).gerar).toBe(false);
  });
});

describe("plano B por regra", () => {
  const chegada = instanteDeChegada("2026-11-30", "08:00")!;
  it("sem ocorrência: fica na rota mais rápida e diz que não há dado", () => {
    const r = montarRecomendacao({ rota: { id: ROTA_ID }, chegada, escolha: escolherRota(RAPIDA, null, [], agora) });
    expect(r.folga_min).toBe(15);
    expect(r.resumo).toMatch(/Não há ocorrência registrada/);
    expect(r.resumo).toMatch(/sem trânsito em tempo real/);
    expect(r.ocorrencias_consideradas).toEqual([]);
  });
  it("acidente grave no caminho: troca pela alternativa que evita", () => {
    const escolha = escolherRota(RAPIDA, LONGE, [evento({})], agora);
    expect(escolha.desviou).toBe(true);
    expect(escolha.rota.caminho).toBe("Linha Amarela");
  });
  it("sem alternativa, cita fonte, horário e confiança da ocorrência", () => {
    const texto = textoDaRegra(escolherRota(RAPIDA, null, [evento({})], agora), new Date("2026-11-30T10:07:00Z"), 15);
    expect(texto).toMatch(/G1 Rio, 06h40, confirmado/);
    expect(texto.length).toBeLessThanOrEqual(280);
  });
  it("severidade 1 não força desvio", () => {
    expect(escolherRota(RAPIDA, LONGE, [evento({ severidade: 1 })], agora).desviou).toBe(false);
  });
  it("desvio enorme não compensa", () => {
    expect(escolherRota(RAPIDA, rota(LONGE.linha, "Longe", 120), [evento({})], agora).desviou).toBe(false);
  });
  it("ocorrência expirada é ignorada", () => {
    expect(escolherRota(RAPIDA, LONGE, [evento({ expira_em: "2026-11-30T08:00:00Z" })], agora).ocorrencias).toEqual([]);
  });
  it("texto com muitas ocorrências continua com até 280 caracteres", () => {
    const muitas = Array.from({ length: 6 }, (_, i) => evento({ id: `e${i}`, titulo: "Alagamento com ponto de bloqueio total na pista central" }));
    expect(textoDaRegra(escolherRota(RAPIDA, null, muitas, agora), agora, 15).length).toBeLessThanOrEqual(280);
  });
});

describe("validação da saída do agente", () => {
  const ok = { rota_id: ROTA_ID, sair_as: "2026-11-30T07:07:00-03:00", caminho: "Linha Amarela", duracao_min: 38, folga_min: 15, resumo: "Saia às 07h07 pela Linha Amarela. Sem ocorrência registrada.", ocorrencias_consideradas: [] };
  it("aceita saída correta", () => expect(RecomendacaoSchema.safeParse(ok).success).toBe(true));
  it.each([
    ["resumo acima de 280", { resumo: "x".repeat(281) }],
    ["rótulo de bairro perigoso", { resumo: "Evite: bairro perigoso na Penha, segundo moradores." }],
    ["rota_id inválido", { rota_id: "abc" }],
    ["data sem fuso", { sair_as: "2026-11-30T07:07:00" }],
    ["duração zero", { duracao_min: 0 }],
    ["folga negativa", { folga_min: -1 }],
  ])("recusa %s", (_n, mudanca) => expect(RecomendacaoSchema.safeParse({ ...ok, ...mudanca }).success).toBe(false));
});

describe("agentes no estado do Rio de Janeiro", () => {
  const AGORA = new Date("2026-11-30T10:00:00Z");

  it("o contexto do assistente traz a cidade de cada ocorrência, para não misturar Niterói com a capital", () => {
    const texto = contexto([evento({ id: "n1", bairro: "Icaraí", municipio: "Niterói" }), evento({ id: "r1" })], AGORA);
    expect(texto).toContain("| cidade: Niterói | bairro: Icaraí");
    expect(texto).toContain("| cidade: Rio de Janeiro | bairro: Bonsucesso");
  });

  it("os prompts falam do estado inteiro; a triagem recusa reporte de fora do estado com motivo educado", () => {
    expect(SISTEMA_ASSISTENTE).toContain("estado do Rio de Janeiro");
    expect(SISTEMA_ASSISTENTE).toMatch(/cidade, bairro/);
    expect(SISTEMA_TRIAGEM).toContain("estado do Rio de Janeiro");
    expect(SISTEMA_TRIAGEM).toMatch(/fora do estado/i);
  });
});
