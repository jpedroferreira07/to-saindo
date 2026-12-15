import { describe, expect, it } from "vitest";
import { municipioPorNome } from "./municipios";
import {
  acharParecido,
  esquemaReporte,
  hashear,
  limparTrecho,
  MAX_POR_JANELA,
  montarEvento,
  processarReporte,
  consultarReporte,
  type EntradaReporte,
  type LinhaEvento,
  type NovoEvento,
  type NovoRegistro,
  type RepositorioReportes,
} from "./servidor/reportes";

const AGORA = new Date("2026-11-28T15:00:00Z");
const BOTAFOGO = { lat: -22.9519, lng: -43.1833 };
const entrada = (extra: Partial<EntradaReporte> = {}): EntradaReporte => ({
  texto: "Buraco enorme na pista, João da placa ABC1D23 caiu",
  tipo: "buraco",
  ...BOTAFOGO,
  dispositivo: "aparelho-aaaa-1111",
  ...extra,
});

/** Banco em memória com as mesmas regras que a rota espera do Supabase. */
function bancoFalso(inicial: LinhaEvento[] = []) {
  const eventos: LinhaEvento[] = [...inicial];
  const registros: NovoRegistro[] = [];
  const confirmacoes = new Set<string>();
  const repo: RepositorioReportes = {
    async contarRecentes(d, ip) {
      return { dispositivo: registros.filter((r) => r.dispositivo_hash === d).length, ip: registros.filter((r) => r.ip_hash === ip).length };
    },
    async eventosPerto() {
      return eventos;
    },
    async autorOuJaConfirmou(id, d) {
      return registros.some((r) => r.event_id === id && r.dispositivo_hash === d && r.status !== "recusado") || confirmacoes.has(`${id}|${d}`);
    },
    async confirmar(e, d) {
      confirmacoes.add(`${e.id}|${d}`);
      e.confirmacoes += 1;
      if (e.confirmacoes >= 2) e.confianca = "confirmado";
      return e;
    },
    async criarEvento(n: NovoEvento) {
      const e: LinhaEvento = { id: `ev-${eventos.length + 1}`, ...n };
      eventos.push(e);
      return e;
    },
    async registrar(r) {
      registros.push(r);
      return `rep-${registros.length}`;
    },
    async buscarReporte(id) {
      const i = Number(id.replace("rep-", "")) - 1;
      const r = registros[i];
      return r ? { status: r.status, motivo: r.motivo, event_id: r.event_id } : null;
    },
    async eventoPorId(id) {
      return eventos.find((e) => e.id === id) ?? null;
    },
  };
  return { repo, eventos, registros };
}

describe("validação do reporte", () => {
  it("aceita um reporte normal e corta espaços do texto", () => {
    const r = esquemaReporte.safeParse({ ...entrada(), texto: "  Buraco grande  " });
    expect(r.success && r.data.texto).toBe("Buraco grande");
  });

  it("recusa texto curto, tipo inventado e aparelho vazio", () => {
    expect(esquemaReporte.safeParse({ ...entrada(), texto: "oi" }).success).toBe(false);
    expect(esquemaReporte.safeParse({ ...entrada(), tipo: "ovni" }).success).toBe(false);
    expect(esquemaReporte.safeParse({ ...entrada(), dispositivo: "" }).success).toBe(false);
    expect(esquemaReporte.safeParse({ ...entrada(), texto: "x".repeat(281) }).success).toBe(false);
  });
});

describe("processarReporte", () => {
  it("publica como não confirmado, com título tipo + rua e SEM o texto livre", async () => {
    const { repo, registros } = bancoFalso();
    const r = await processarReporte(repo, entrada(), { ip: "1.1.1.1", endereco: { rua: "Rua Voluntários da Pátria", bairro: "Botafogo" }, agora: AGORA });
    expect(r.status).toBe(200);
    if (r.status !== 200) return;
    expect(r.corpo.decisao).toBe("publicar");
    expect(r.corpo.evento?.titulo).toBe("Buraco na Rua Voluntários da Pátria");
    expect(r.corpo.evento?.bairro).toBe("Botafogo");
    expect(r.corpo.evento?.confianca).toBe("relato");
    expect(JSON.stringify(r.corpo)).not.toMatch(/João|ABC1D23/);
    // O texto bruto vai para a fila do agente, só com hashes (nunca o aparelho nem o IP).
    expect(registros).toHaveLength(1);
    expect(registros[0].status).toBe("pendente");
    expect(registros[0].texto).toMatch(/João/);
    expect(registros[0].dispositivo_hash).not.toContain("aparelho");
    expect(registros[0].ip_hash).not.toContain("1.1.1.1");
  });

  it("sem rua conhecida usa o bairro mais perto e título só com o tipo", async () => {
    const { repo } = bancoFalso();
    const r = await processarReporte(repo, entrada(), { ip: "1.1.1.1", endereco: null, agora: AGORA });
    if (r.status !== 200) throw new Error("esperava 200");
    expect(r.corpo.evento?.titulo).toBe("Buraco na pista");
    expect(typeof r.corpo.evento?.bairro).toBe("string");
  });

  it("junta com a ocorrência parecida (mesmo tipo, até 300 m, 2 h) e vira confirmado", async () => {
    const { repo, eventos } = bancoFalso();
    await processarReporte(repo, entrada(), { ip: "1.1.1.1", endereco: null, agora: AGORA });
    const depois = await processarReporte(repo, entrada({ dispositivo: "outro-aparelho-22", lat: BOTAFOGO.lat + 0.001 }), {
      ip: "2.2.2.2",
      endereco: null,
      agora: new Date(AGORA.getTime() + 30 * 60_000),
    });
    if (depois.status !== 200) throw new Error("esperava 200");
    expect(depois.corpo.decisao).toBe("juntar");
    expect(depois.corpo.evento?.confirmacoes).toBe(2);
    expect(depois.corpo.evento?.confianca).toBe("confirmado");
    expect(eventos).toHaveLength(1);
  });

  it("devolve o protocolo (id do registro) ao publicar e ao juntar", async () => {
    const { repo } = bancoFalso();
    const a = await processarReporte(repo, entrada(), { ip: "1.1.1.1", endereco: null, agora: AGORA });
    const b = await processarReporte(repo, entrada({ dispositivo: "outro-aparelho-22" }), { ip: "2.2.2.2", endereco: null, agora: AGORA });
    if (a.status !== 200 || b.status !== 200) throw new Error("esperava 200");
    expect(a.corpo.protocolo).toBe("rep-1");
    expect(b.corpo.protocolo).toBe("rep-2");
  });

  it("consulta o status pelo protocolo: em análise, com a ocorrência pública, e recusado com motivo", async () => {
    const { repo, registros } = bancoFalso();
    await processarReporte(repo, entrada(), { ip: "1.1.1.1", endereco: null, agora: AGORA });
    const pendente = await consultarReporte(repo, "rep-1", AGORA);
    expect(pendente?.status).toBe("pendente");
    expect(pendente?.evento?.titulo).toBe("Buraco na pista");
    expect(JSON.stringify(pendente)).not.toMatch(/João|ABC1D23|dispositivo|ip_hash/);
    registros[0].status = "recusado";
    registros[0].motivo = "Não descreve uma ocorrência.";
    const recusado = await consultarReporte(repo, "rep-1", AGORA);
    expect(recusado).toEqual({ status: "recusado", motivo: "Não descreve uma ocorrência.", evento: null });
    expect(await consultarReporte(repo, "rep-99", AGORA)).toBeNull();
  });

  it("consulta não devolve a ocorrência que já expirou", async () => {
    const { repo } = bancoFalso();
    await processarReporte(repo, entrada(), { ip: "1.1.1.1", endereco: null, agora: AGORA });
    const muitoDepois = new Date(AGORA.getTime() + 30 * 24 * 3_600_000);
    expect((await consultarReporte(repo, "rep-1", muitoDepois))?.evento).toBeNull();
  });

  it("o mesmo aparelho não confirma o próprio reporte", async () => {
    const { repo } = bancoFalso();
    await processarReporte(repo, entrada(), { ip: "1.1.1.1", endereco: null, agora: AGORA });
    const de_novo = await processarReporte(repo, entrada(), { ip: "1.1.1.1", endereco: null, agora: new Date(AGORA.getTime() + 60_000) });
    if (de_novo.status !== 200) throw new Error("esperava 200");
    expect(de_novo.corpo.decisao).toBe("recusar");
    expect(de_novo.corpo.motivo).toMatch(/já reportou/);
  });

  it("tipo diferente ou longe de 300 m ou fora de 2 h cria outra ocorrência", async () => {
    const { repo, eventos } = bancoFalso();
    await processarReporte(repo, entrada(), { ip: "1.1.1.1", endereco: null, agora: AGORA });
    await processarReporte(repo, entrada({ dispositivo: "aparelho-bbbb-2222", tipo: "alagamento" }), { ip: "2.2.2.2", endereco: null, agora: AGORA });
    await processarReporte(repo, entrada({ dispositivo: "aparelho-cccc-3333", lat: BOTAFOGO.lat + 0.01 }), { ip: "3.3.3.3", endereco: null, agora: AGORA });
    await processarReporte(repo, entrada({ dispositivo: "aparelho-dddd-4444" }), { ip: "4.4.4.4", endereco: null, agora: new Date(AGORA.getTime() + 3 * 3_600_000) });
    expect(eventos).toHaveLength(4);
  });

  // Os pontos andam para oeste (em terra): ao norte e ao sul de Botafogo já é Baía de Guanabara ou oceano, e o reporte seria recusado.
  it(`passa de ${MAX_POR_JANELA} reportes em 10 min: 429`, async () => {
    const { repo } = bancoFalso();
    for (let i = 0; i < MAX_POR_JANELA; i++) {
      const r = await processarReporte(repo, entrada({ tipo: i % 2 ? "alagamento" : "buraco", lng: BOTAFOGO.lng - i * 0.02 }), { ip: "9.9.9.9", endereco: null, agora: AGORA });
      expect(r.status).toBe(200);
    }
    const r = await processarReporte(repo, entrada({ lng: BOTAFOGO.lng - 0.1 }), { ip: "9.9.9.9", endereco: null, agora: AGORA });
    expect(r.status).toBe(429);
  });

  it("reporte em Niterói é aceito e sai com o município e o bairro da própria cidade", async () => {
    const { repo } = bancoFalso();
    const r = await processarReporte(repo, entrada({ lat: -22.905, lng: -43.108 }), { ip: "1.1.1.1", endereco: { rua: "Rua Gavião Peixoto", bairro: "Icaraí" }, agora: AGORA });
    if (r.status !== 200) throw new Error("esperava 200");
    expect(r.corpo.decisao).toBe("publicar");
    expect(r.corpo.evento).toMatchObject({ municipio: "Niterói", municipio_ibge: 3303302, bairro: "Icaraí" });
  });

  it("fora da capital sem bairro conhecido, o bairro é o nome do município (nunca um bairro da capital)", async () => {
    const { repo } = bancoFalso();
    const r = await processarReporte(repo, entrada({ lat: -22.371, lng: -41.786 }), { ip: "1.1.1.1", endereco: null, agora: AGORA });
    if (r.status !== 200) throw new Error("esperava 200");
    expect(r.corpo.evento).toMatchObject({ municipio: "Macaé", bairro: "Macaé" });
  });

  it("ponto no meio da Baía de Guanabara é recusado, com motivo, sem gravar nada", async () => {
    const { repo, eventos, registros } = bancoFalso();
    const r = await processarReporte(repo, entrada({ lat: -22.86, lng: -43.15 }), { ip: "1.1.1.1", endereco: null, agora: AGORA });
    if (r.status !== 200) throw new Error("esperava 200");
    expect(r.corpo.decisao).toBe("recusar");
    expect(r.corpo.motivo).toMatch(/fora do estado do Rio de Janeiro/);
    expect(eventos).toHaveLength(0);
    expect(registros).toHaveLength(0);
  });

  it("ponto fora do estado é recusado sem gravar nada", async () => {
    const { repo, eventos, registros } = bancoFalso();
    const r = await processarReporte(repo, entrada({ lat: -23.5, lng: -46.6 }), { ip: "1.1.1.1", endereco: null, agora: AGORA });
    if (r.status !== 200) throw new Error("esperava 200");
    expect(r.corpo.decisao).toBe("recusar");
    expect(eventos).toHaveLength(0);
    expect(registros).toHaveLength(0);
  });
});

describe("peças do reporte", () => {
  it("limparTrecho tira símbolos e tags, e ignora texto curto", () => {
    expect(limparTrecho("Rua <b>Teste</b>; DROP", 120)).not.toMatch(/[<>;]/);
    expect(limparTrecho("Av. Atlântica", 120)).toBe("Av. Atlântica");
    expect(limparTrecho("!!", 120)).toBeUndefined();
    expect(limparTrecho("a".repeat(300), 10)).toHaveLength(10);
  });

  it("montarEvento: validade por tipo e fonte Usuários", () => {
    const e = montarEvento(entrada(), null, AGORA, municipioPorNome("Rio de Janeiro")!);
    expect(e.fonte).toBe("Usuários");
    expect(Date.parse(e.expira_em) - Date.parse(e.inicio)).toBe(72 * 3_600_000);
  });

  it("acharParecido ignora expirado e de outro tipo", () => {
    const base = { id: "a", tipo: "buraco", ...BOTAFOGO, inicio: AGORA.toISOString(), expira_em: new Date(AGORA.getTime() + 1000).toISOString(), confirmacoes: 1 };
    expect(acharParecido([base], "buraco", BOTAFOGO.lat, BOTAFOGO.lng, AGORA)?.id).toBe("a");
    expect(acharParecido([base], "chuva", BOTAFOGO.lat, BOTAFOGO.lng, AGORA)).toBeNull();
    expect(acharParecido([base], "buraco", BOTAFOGO.lat, BOTAFOGO.lng, new Date(AGORA.getTime() + 5000))).toBeNull();
  });

  it("hashear é estável e não revela o valor", () => {
    expect(hashear("abc", "sal")).toBe(hashear("abc", "sal"));
    expect(hashear("abc", "sal")).not.toBe(hashear("abc", "outro"));
    expect(hashear("abc", "sal")).toHaveLength(64);
  });
});
