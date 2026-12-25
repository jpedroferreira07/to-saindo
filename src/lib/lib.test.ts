import { describe, expect, it, vi } from "vitest";
import { normalizar, resolverBairro } from "./bairros";
import { listarOcorrencias } from "./api";
import { responder } from "./assistente";
import { estaAtivo, eventosExemplo, haQuanto, horaDoRio, lerLinhaDoBanco, quandoFoi, type Evento } from "./eventos";
import { FILTROS_PADRAO, bairrosDaCidade, cidadeInicial, localDoEvento, filtrarEventos, lerFiltros, maisNovosPrimeiro, paraQuery, slugDoBairro } from "./filtros";
import { CAPITAL, municipioPorNome } from "./municipios";
import { dentroDoRetanguloDoEstado, distanciaAoSegmentoKm, distanciaKm } from "./geo";
import { caminhoParaLinha, circuloPoligono, eventosParaPontos, grupoAbreComoLista, nomeDoBalao, pontoNoCaminho, rumoEntre } from "./mapa-dados";
import { deduzirTipo } from "./classificar";
import { lembrarReporte, meusReportes, protocoloCurto } from "./meus-reportes";
import { contarPorTipo, ladoDoHexagono, hexagonosDe } from "./hexagonos";
import { MODOS } from "./modos";
import { CHAVE_MUDO, GerenteDeSom, type AudioLike } from "./som";
import { TIPOS } from "./tipos";
import { ocorrenciasNoCaminho } from "./trajeto";

const AGORA = new Date("2026-11-28T09:30:00Z");

describe("eventos", () => {
  it("diz quando começa o que ainda não começou, sem confundir com diferença de relógio", () => {
    const agora = new Date("2026-12-23T01:00:00Z"); // 22h no Rio
    expect(haQuanto("2026-12-23T02:30:00Z", agora)).toBe("começa às 23h30");
    expect(quandoFoi("2026-12-23T02:30:00Z", agora)).toBe("começa às 23h30");
    expect(haQuanto("2026-12-23T01:03:00Z", agora)).toBe("agora há pouco");
    expect(quandoFoi("2026-12-23T00:55:00Z", agora)).toBe("há 5 min · registrado às 21h55");
    expect(quandoFoi("2026-12-23T00:55:00Z", null)).toBe("registrado às 21h55");
    expect(haQuanto("data ruim", agora)).toBe("agora há pouco");
  });

  it("marca todos os exemplos como fictícios e ativos", () => {
    const lista = eventosExemplo(AGORA);
    expect(lista.length).toBeGreaterThan(10);
    expect(lista.every((e) => e.exemplo && estaAtivo(e, AGORA))).toBe(true);
  });

  it("com o servidor no ar, a lista traz só as ocorrências reais (nenhuma notícia fictícia somada)", async () => {
    const real = { ...eventosExemplo(AGORA)[0], id: "real-1", exemplo: false, fonte: "Alerta Rio" };
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([real]), { status: 200 })));
    try {
      const r = await listarOcorrencias(AGORA);
      expect(r.map((e) => e.id)).toEqual(["real-1"]);
      expect(r.some((e) => e.exemplo)).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([
    ["a rede cai", () => Promise.reject(new TypeError("falhou"))],
    ["o servidor devolve 503", () => Promise.resolve(new Response("{}", { status: 503 }))],
    ["a resposta não é uma lista", () => Promise.resolve(new Response('{"erro":"x"}', { status: 200 }))],
  ])("quando %s, dá erro em vez de inventar ocorrências", async (_caso, resposta) => {
    vi.stubGlobal("fetch", vi.fn(resposta));
    try {
      await expect(listarOcorrencias(AGORA)).rejects.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("evento expirado não está ativo", () => {
    const [e] = eventosExemplo(AGORA);
    expect(estaAtivo(e, new Date(Date.parse(e.expira_em) + 1))).toBe(false);
  });

  it("validade por tipo: tiroteio dura menos que buraco", () => {
    expect(TIPOS.tiroteio.validadeH).toBeLessThan(TIPOS.buraco.validadeH);
  });

  it("formata a hora no fuso do Rio", () => {
    expect(horaDoRio("2026-11-28T09:35:00Z")).toBe("06h35");
    expect(horaDoRio("lixo")).toBe("--h--");
  });

  it("rejeita linha do banco fora do formato", () => {
    const boa = {
      id: 1, tipo: "chuva", titulo: "Chuva forte", fonte: "Alerta Rio", confianca: "oficial",
      inicio: "2026-11-28T09:00:00Z", expira_em: "2026-11-28T15:00:00Z", lat: -22.9, lng: -43.2, severidade: 2,
      bairro: "Centro", url: "javascript:alert(1)",
    };
    const lida = lerLinhaDoBanco(boa);
    expect(lida?.exemplo).toBe(false);
    expect(lida?.url).toBeUndefined(); // só http(s) passa
    expect(lida?.municipio).toBe("Rio de Janeiro"); // linha antiga, sem município
    expect(lerLinhaDoBanco({ ...boa, municipio: "Niterói" })?.municipio).toBe("Niterói");
    expect(lerLinhaDoBanco({ ...boa, municipio: "" })?.municipio).toBe("Rio de Janeiro");
    expect(lerLinhaDoBanco({ ...boa, imagem: "https://exemplo.com/foto.jpg" })?.imagem).toBe("https://exemplo.com/foto.jpg");
    expect(lerLinhaDoBanco({ ...boa, imagem: "http://exemplo.com/foto.jpg" })?.imagem).toBeUndefined(); // imagem só por https
    // Foto de reporte conferida: vira a imagem da ocorrência e fica marcada; só https.
    const comFoto = lerLinhaDoBanco({ ...boa, foto_url: "https://x.supabase.co/storage/v1/object/public/reportes-fotos/a.jpg" });
    expect(comFoto?.imagem).toContain("reportes-fotos");
    expect(comFoto?.fotoDeReporte).toBe(true);
    expect(lerLinhaDoBanco({ ...boa, foto_url: "http://x.com/a.jpg" })?.imagem).toBeUndefined();
    expect(lerLinhaDoBanco({ ...boa, imagem: "https://exemplo.com/n.jpg" })?.fotoDeReporte).toBeUndefined();
    expect(lerLinhaDoBanco({ ...boa, tipo: "invasao" })).toBeNull();
    expect(lerLinhaDoBanco({ ...boa, severidade: 9 })).toBeNull();
    expect(lerLinhaDoBanco({ ...boa, lat: "x" })).toBeNull();
    expect(lerLinhaDoBanco(null)).toBeNull();
  });
});

describe("filtros na URL", () => {
  const params = (q: string) => new URLSearchParams(q);

  it("lê aba, bairro e tipos; valor estranho cai no padrão", () => {
    expect(lerFiltros(params("aba=feed&bairro=tijuca&tipos=chuva,buraco"))).toEqual({
      aba: "feed", cidade: null, bairro: "tijuca", tipos: ["chuva", "buraco"],
    });
    expect(lerFiltros(params("aba=x&bairro=<script>&tipos=hack,chuva,chuva"))).toEqual({
      aba: "mapa", cidade: null, bairro: null, tipos: ["chuva"],
    });
  });

  it("link antigo ?bairro=tijuca continua valendo: cidade vazia é a capital e só mostra a Tijuca dela", () => {
    const f = lerFiltros(params("bairro=tijuca"));
    expect(f).toMatchObject({ cidade: null, bairro: "tijuca" });
    const todos = eventosExemplo(AGORA);
    const outra = { ...todos[0], id: "x", municipio: "Niterói", bairro: "Tijuca" };
    const r = filtrarEventos([...todos, outra], f);
    expect(r.length).toBeGreaterThan(0);
    expect(r.every((e) => e.municipio === CAPITAL.nome && e.bairro === "Tijuca")).toBe(true);
  });

  it("cidade na URL: ida e volta com o bairro, e cidade inventada cai na capital", () => {
    const f = { aba: "mapa" as const, cidade: "niteroi", bairro: "icarai", tipos: [] };
    expect(paraQuery(f, false)).toBe("cidade=niteroi&bairro=icarai");
    expect(lerFiltros(params("cidade=niteroi&bairro=icarai"))).toMatchObject({ cidade: "niteroi", bairro: "icarai" });
    expect(lerFiltros(params("cidade=xpto")).cidade).toBeNull();
    expect(lerFiltros(params("cidade=<script>")).cidade).toBeNull();
    // A capital não precisa aparecer na URL: é o padrão.
    expect(lerFiltros(params("cidade=rio-de-janeiro")).cidade).toBeNull();
  });

  it("ida e volta da query e padrão vazio", () => {
    expect(paraQuery(FILTROS_PADRAO)).toBe("aba=mapa");
    expect(paraQuery(FILTROS_PADRAO, false)).toBe("");
    const f = { aba: "feed" as const, cidade: null, bairro: "tijuca", tipos: ["chuva" as const] };
    expect(lerFiltros(params(paraQuery(f)))).toEqual(f);
    // Na tela inicial a aba sai da URL (recarregar não pode pular para o Feed), mas bairro e tipos ficam.
    expect(paraQuery(f, false)).toBe("bairro=tijuca&tipos=chuva");
  });

  it("filtra por bairro e tipo, e ordena do mais novo", () => {
    const todos = eventosExemplo(AGORA);
    const chuva = filtrarEventos(todos, { cidade: null, bairro: null, tipos: ["chuva"] });
    expect(chuva.length).toBeGreaterThan(0);
    expect(chuva.every((e) => e.tipo === "chuva")).toBe(true);
    const b = todos[0].bairro;
    expect(filtrarEventos(todos, { cidade: null, bairro: slugDoBairro(b), tipos: [] }).every((e) => e.bairro === b)).toBe(true);
    const ord = maisNovosPrimeiro(todos).map((e) => Date.parse(e.inicio));
    expect([...ord].sort((x, y) => y - x)).toEqual(ord);
  });
});

describe("cidade e bairros do seletor", () => {
  const base = eventosExemplo(AGORA)[0];
  const em = (municipio: string, bairro: string) => ({ ...base, id: `${municipio}-${bairro}`, municipio, bairro });
  const niteroi = municipioPorNome("Niterói")!;

  it("filtra pela cidade e, se houver, pelo bairro", () => {
    const lista = [em("Niterói", "Icaraí"), em("Niterói", "Centro"), em("Macaé", "Macaé"), em("Rio de Janeiro", "Tijuca")];
    expect(filtrarEventos(lista, { cidade: "niteroi", bairro: null, tipos: [] })).toHaveLength(2);
    expect(filtrarEventos(lista, { cidade: "niteroi", bairro: "icarai", tipos: [] }).map((e) => e.bairro)).toEqual(["Icaraí"]);
    expect(filtrarEventos(lista, { cidade: "macae", bairro: null, tipos: [] })).toHaveLength(1);
    expect(filtrarEventos(lista, { cidade: null, bairro: null, tipos: [] }).map((e) => e.bairro)).toEqual(["Tijuca"]);
  });

  it("bairros: a capital usa a lista fixa; as outras, os bairros com ocorrência, em ordem alfabética e sem repetir", () => {
    const lista = [em("Niterói", "Icaraí"), em("Niterói", "Centro"), em("Niterói", "Icaraí"), em("Macaé", "Macaé")];
    expect(bairrosDaCidade(lista, niteroi)).toEqual(["Centro", "Icaraí"]);
    const capital = bairrosDaCidade([], CAPITAL);
    expect(capital.length).toBeGreaterThan(30);
    expect(capital).toContain("Tijuca");
  });

  it("rótulo do local: capital só o bairro; outras cidades 'Bairro · Cidade' (ou só a cidade quando o bairro é ela)", () => {
    expect(localDoEvento(em("Rio de Janeiro", "Tijuca"))).toBe("Tijuca");
    expect(localDoEvento(em("Niterói", "Icaraí"))).toBe("Icaraí · Niterói");
    expect(localDoEvento(em("Macaé", "Macaé"))).toBe("Macaé");
  });

  it("cidade inicial: sem localização, erro ou fora do estado é a capital; dentro de Niterói é Niterói", () => {
    expect(cidadeInicial(null)).toBe(CAPITAL);
    expect(cidadeInicial({ situacao: "fora-do-estado" })).toBe(CAPITAL);
    expect(cidadeInicial({ situacao: "sem-bairro" })).toBe(CAPITAL);
    const dentro = { situacao: "dentro" as const, municipio: niteroi, bairro: { nome: "Niterói", lat: niteroi.lat, lng: niteroi.lng }, slug: niteroi.slug, distanciaKm: 1 };
    expect(cidadeInicial(dentro)).toBe(niteroi);
  });
});

describe("assistente local: cidade na pergunta", () => {
  const base = eventosExemplo(AGORA)[0];
  const em = (municipio: string, bairro: string, titulo: string) => ({ ...base, id: titulo, municipio, bairro, titulo, tipo: "acidente" as const, categoria: "mobilidade" as const });
  const lista = [em("Niterói", "Icaraí", "Acidente em Icaraí"), em("Macaé", "Macaé", "Acidente em Macaé"), em("Rio de Janeiro", "Tijuca", "Acidente na Tijuca")];

  it("'como está Niterói?' lista só as ocorrências de Niterói", () => {
    const r = responder("como está Niterói?", lista, AGORA);
    expect(r.texto).toContain("Acidente em Icaraí");
    expect(r.texto).not.toContain("Macaé");
    expect(r.texto).not.toContain("Tijuca");
    expect(r.texto).toContain("em Niterói");
  });

  it("cidade sem ocorrência: diz que nada foi registrado ali, sem misturar com outras cidades", () => {
    const r = responder("como está Petrópolis?", lista, AGORA);
    expect(r.texto).toMatch(/Nenhuma .* registrada em Petrópolis/);
  });

  it("bairro da capital continua valendo e só pega a capital; sem lugar, vale o estado todo", () => {
    expect(responder("como está a Tijuca?", lista, AGORA).texto).toContain("Acidente na Tijuca");
    expect(responder("como está a Tijuca?", lista, AGORA).texto).not.toContain("Icaraí");
    const geral = responder("o que está acontecendo agora?", lista, AGORA).texto;
    expect(geral).toContain("no estado do Rio de Janeiro");
    expect(geral).toContain("Macaé");
  });

  it("a lista mostra a cidade fora da capital", () => {
    expect(responder("acidentes no estado", lista, AGORA).texto).toContain("Icaraí, Niterói");
  });
});

describe("ocorrências no caminho", () => {
  const caminho: Array<[number, number]> = [[-22.9, -43.2], [-22.9, -43.1]];
  const base = eventosExemplo(AGORA)[0];
  const ev = (id: string, lat: number, sev: 1 | 2 | 3) => ({ ...base, id, lat, lng: -43.15, severidade: sev });

  it("pega só o que está a até 500 m, graves primeiro", () => {
    const lista = [ev("perto", -22.9015, 1), ev("grave", -22.9, 3), ev("longe", -22.91, 3)];
    expect(ocorrenciasNoCaminho(caminho, lista, AGORA).map((x) => x.evento.id)).toEqual(["grave", "perto"]);
  });

  it("expirada nunca entra", () => {
    const depois = new Date(Date.parse(base.expira_em) + 1);
    expect(ocorrenciasNoCaminho(caminho, [ev("x", -22.9, 3)], depois)).toEqual([]);
  });
});

describe("tipo deduzido do texto do reporte", () => {
  it("reconhece o jeito de falar de quem está na rua", () => {
    expect(deduzirTipo("Tem um buraco enorme na pista da direita")).toBe("buraco");
    expect(deduzirTipo("caiu uma árvore em cima do carro")).toBe("arvore_caida");
    expect(deduzirTipo("poste apagado a rua toda escura")).toBe("luz_queimada");
    expect(deduzirTipo("chuva muito forte agora")).toBe("chuva");
    expect(deduzirTipo("Rua alagada, água na altura do joelho")).toBe("alagamento");
    expect(deduzirTipo("acidente entre dois carros")).toBe("acidente");
  });

  it("sem pista no texto devolve null (a pessoa escolhe)", () => {
    expect(deduzirTipo("aconteceu alguma coisa aqui")).toBeNull();
  });
});

describe("protocolo do reporte", () => {
  it("é curto, legível e vem do id", () => {
    expect(protocoloCurto("1a2b3c4d-0000-4000-8000-000000000000")).toBe("TS-1A2B3C4D");
  });

  it("guarda os últimos reportes do aparelho, mais novo primeiro, sem repetir e com limite", () => {
    const guardado = new Map<string, string>();
    const armazem = { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v) };
    for (let i = 0; i < 25; i++) lembrarReporte({ id: `id-${i}`, criadoEm: `2026-12-15T10:${String(i).padStart(2, "0")}:00Z`, tipo: "buraco", titulo: "Buraco" }, armazem);
    lembrarReporte({ id: "id-24", criadoEm: "2026-12-15T11:00:00Z", tipo: "buraco", titulo: "Buraco" }, armazem);
    const lista = meusReportes(armazem);
    expect(lista).toHaveLength(20);
    expect(lista[0].id).toBe("id-24");
    expect(new Set(lista.map((r) => r.id)).size).toBe(20);
  });

  it("armazenamento corrompido vira lista vazia", () => {
    expect(meusReportes({ getItem: () => "{não é json", setItem: () => undefined })).toEqual([]);
  });
});

describe("hexágonos e resumo do mapa", () => {
  const ev = (id: string, lat: number, lng: number, tipo: Evento["tipo"] = "transito"): Evento => ({ ...eventosExemplo(new Date("2026-12-15T12:00:00Z"))[0], id, lat, lng, tipo });

  it("pontos a poucos metros caem no mesmo hexágono; longe, em outro", () => {
    const c = hexagonosDe([ev("a", -22.95, -43.18), ev("b", -22.9501, -43.1801), ev("c", -22.80, -43.40)], 900);
    expect(c.features).toHaveLength(2);
    const contagens = c.features.map((f) => f.properties.n).sort();
    expect(contagens).toEqual([1, 2]);
    expect(Math.max(...c.features.map((f) => f.properties.peso))).toBe(1);
  });

  it("cada hexágono é um anel fechado de 6 lados que contém os seus pontos", () => {
    const c = hexagonosDe([ev("a", -22.95, -43.18)], 900);
    const anel = c.features[0].geometry.coordinates[0];
    expect(anel).toHaveLength(7);
    expect(anel[0]).toEqual(anel[6]);
    const [cx, cy] = c.features[0].properties.centro;
    expect(distanciaKm([cy, cx], [-22.95, -43.18])).toBeLessThan(0.9);
  });

  it("sem ocorrências, sem hexágonos", () => {
    expect(hexagonosDe([], 900).features).toEqual([]);
  });

  it("o lado do hexágono encolhe conforme o zoom aproxima", () => {
    expect(ladoDoHexagono(7)).toBeGreaterThan(ladoDoHexagono(11));
    expect(ladoDoHexagono(11)).toBeGreaterThan(ladoDoHexagono(14));
  });

  it("resumo conta por tipo, do mais frequente ao menos", () => {
    const r = contarPorTipo([ev("a", 0, 0, "chuva"), ev("b", 0, 0, "transito"), ev("c", 0, 0, "transito")]);
    expect(r).toEqual([{ tipo: "transito", n: 2 }, { tipo: "chuva", n: 1 }]);
  });
});

describe("dados do mapa", () => {
  it("pontos têm uma feição por evento, com [lng, lat]", () => {
    const lista = eventosExemplo(AGORA);
    const pontos = eventosParaPontos(lista);
    expect(pontos.features).toHaveLength(lista.length);
    expect(pontos.features[0].geometry.coordinates).toEqual([lista[0].lng, lista[0].lat]);
  });

  it("ocorrências no mesmo ponto (notícias no centro do bairro) ficam lado a lado, perto do ponto original", () => {
    const [e] = eventosExemplo(AGORA);
    const lista = [
      { ...e, id: "a", lat: -22.978, lng: -43.233 },
      { ...e, id: "b", lat: -22.978, lng: -43.233 },
      { ...e, id: "c", lat: -22.978, lng: -43.233 },
      { ...e, id: "sozinho", lat: -22.9, lng: -43.1 },
    ];
    const coords = eventosParaPontos(lista).features.map((f) => f.geometry.coordinates);
    const [a, b, c, sozinho] = coords.map(([lng, lat]) => [lat, lng] as [number, number]);
    expect(sozinho).toEqual([-22.9, -43.1]);
    for (const [p, q] of [[a, b], [a, c], [b, c]]) expect(distanciaKm(p, q) * 1000).toBeGreaterThan(15);
    for (const p of [a, b, c]) expect(distanciaKm(p, [-22.978, -43.233]) * 1000).toBeLessThan(40);
  });

  it("grupo que só se separa além do zoom de agrupamento abre como lista", () => {
    expect(grupoAbreComoLista(15, 14)).toBe(true);
    expect(grupoAbreComoLista(13, 14)).toBe(false);
    expect(grupoAbreComoLista(14, 14)).toBe(false);
  });

  it("balão tracejado só para relato", () => {
    const [e] = eventosExemplo(AGORA);
    expect(nomeDoBalao({ ...e, confianca: "relato" })).not.toBe(nomeDoBalao({ ...e, confianca: "oficial" }));
  });

  it("círculo fecha o polígono", () => {
    const c = circuloPoligono(-22.9, -43.2, 50);
    expect(c[0]).toEqual(c[c.length - 1]);
  });

  it("ponto no caminho nas pontas e no meio, rumo para leste", () => {
    const cam: Array<[number, number]> = [[-22.9, -43.2], [-22.9, -43.1]];
    expect(pontoNoCaminho(cam, 0).ponto).toEqual(cam[0]);
    expect(pontoNoCaminho(cam, 1).ponto[1]).toBeCloseTo(-43.1, 5);
    expect(pontoNoCaminho(cam, 0.5).ponto[1]).toBeCloseTo(-43.15, 3);
    expect(rumoEntre(cam[0], cam[1])).toBeCloseTo(90, 0);
    expect(caminhoParaLinha(cam).coordinates[0]).toEqual([-43.2, -22.9]);
  });
});

describe("limite do estado (retângulo, usado no navegador)", () => {
  it("aceita o Centro e Niterói e recusa São Paulo", () => {
    expect(dentroDoRetanguloDoEstado(-22.905, -43.108)).toBe(true);
    expect(dentroDoRetanguloDoEstado(-22.9, -43.2)).toBe(true);
    expect(dentroDoRetanguloDoEstado(-23.55, -46.63)).toBe(false);
  });
});

describe("bairros", () => {
  it("ignora acento, caixa e pontuação", () => {
    expect(normalizar("  Glória!! ")).toBe("gloria");
    expect(resolverBairro("CAMPO GRANDE")?.nome).toBe("Campo Grande");
    expect(resolverBairro("tijuca")?.nome).toBe("Tijuca");
  });
  it("acha pelo começo e por nome contido", () => {
    expect(resolverBairro("copa")?.nome).toBe("Copacabana");
    expect(resolverBairro("Av. Brasil, Bonsucesso")?.nome).toBe("Bonsucesso");
  });
  it("não casa texto curto ou desconhecido", () => {
    expect(resolverBairro("ab")).toBeNull();
    expect(resolverBairro("")).toBeNull();
    expect(resolverBairro("Atlantis")).toBeNull();
  });
});

describe("geo", () => {
  it("mede distâncias plausíveis", () => {
    // Centro → Copacabana: cerca de 7 km.
    const d = distanciaKm([-22.9068, -43.1823], [-22.9711, -43.1863]);
    expect(d).toBeGreaterThan(6);
    expect(d).toBeLessThan(8.5);
  });
  it("distância ao segmento usa o ponto mais próximo, não a reta infinita", () => {
    const a: [number, number] = [-22.9, -43.2];
    const b: [number, number] = [-22.9, -43.1];
    const longe: [number, number] = [-22.9, -43.4];
    expect(distanciaAoSegmentoKm([-22.88, -43.15], a, b)).toBeLessThan(2.5);
    expect(distanciaAoSegmentoKm(longe, a, b)).toBeGreaterThan(15);
    expect(distanciaAoSegmentoKm([-22.9, -43.15], a, a)).toBeGreaterThan(0);
  });
});

describe("som", () => {
  function falsoAudio() {
    const criados: Array<AudioLike & { tocando: boolean; terminar: () => void }> = [];
    const criar = (src: string) => {
      let fim: (() => void) | null = null;
      const a = {
        src,
        currentTime: 0,
        preload: "",
        tocando: false,
        play: vi.fn(async () => { a.tocando = true; }),
        pause: vi.fn(() => { a.tocando = false; }),
        addEventListener: (_t: "ended", fn: () => void) => { fim = fn; },
        removeEventListener: () => { fim = null; },
        terminar: () => { a.tocando = false; fim?.(); },
      };
      criados.push(a);
      return a;
    };
    return { criar, criados };
  }
  const memoria = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
  };

  it("trocar de meio corta o som atual", async () => {
    const { criar, criados } = falsoAudio();
    const g = new GerenteDeSom(criar, memoria());
    await g.tocar(["/sons/carro.mp3"]);
    await g.tocar(["/sons/trem.mp3"]);
    expect(criados[0].tocando).toBe(false);
    expect(criados[1].tocando).toBe(true);
  });

  it("toca a lista em sequência (sinal e depois a voz)", async () => {
    const { criar, criados } = falsoAudio();
    const g = new GerenteDeSom(criar, memoria());
    await g.tocar(["/sons/sinal.mp3", "/sons/voz-metro.mp3"]);
    criados[0].terminar();
    await Promise.resolve();
    expect(criados).toHaveLength(2);
    expect(criados[1].src).toBe("/sons/voz-metro.mp3");
  });

  it("trocar de meio no meio do sinal cancela a voz antiga", async () => {
    const { criar, criados } = falsoAudio();
    const g = new GerenteDeSom(criar, memoria());
    await g.tocar(["/sons/sinal.mp3", "/sons/voz-metro.mp3"]);
    await g.tocar(["/sons/barca.mp3"]);
    criados[0].terminar();
    await Promise.resolve();
    expect(criados.map((c) => c.src)).toEqual(["/sons/sinal.mp3", "/sons/barca.mp3"]);
  });

  it("mudo lembra o estado e não toca", async () => {
    const { criar, criados } = falsoAudio();
    const arm = memoria();
    const g = new GerenteDeSom(criar, arm);
    g.definirMudo(true);
    expect(arm.m.get(CHAVE_MUDO)).toBe("1");
    expect(await g.tocar(["/sons/carro.mp3"])).toBe(false);
    expect(criados).toHaveLength(0);
    expect(new GerenteDeSom(criar, arm).estaMudo()).toBe(true);
  });

  it("segue sem som se o navegador recusar ou a lista for vazia", async () => {
    const recusa = () => ({
      src: "", currentTime: 0, preload: "", play: async () => { throw new Error("NotAllowedError"); },
      pause() {}, addEventListener() {}, removeEventListener() {},
    });
    const g = new GerenteDeSom(recusa, memoria());
    expect(await g.tocar(["/sons/carro.mp3"])).toBe(false);
    expect(await g.tocar([])).toBe(false);
  });

  it("todo meio tem rótulo e letreiro", () => {
    expect(MODOS).toHaveLength(8);
    expect(MODOS.every((m) => m.rotulo && m.letreiro)).toBe(true);
  });
});

import { mudouDeLugar, regiaoDoPonto } from "./regiao";

describe("região da pessoa (Perto de mim)", () => {
  it("acha o bairro mais perto dentro da capital", async () => {
    const r = await regiaoDoPonto(-22.9711, -43.1863); // Copacabana
    expect(r.situacao).toBe("dentro");
    if (r.situacao === "dentro") {
      expect(r.municipio.nome).toBe("Rio de Janeiro");
      expect(r.bairro.nome).toBe("Copacabana");
      expect(r.slug).toBe("copacabana");
    }
  });

  it("fora da capital a região é o município (Icaraí fica em Niterói)", async () => {
    const r = await regiaoDoPonto(-22.905, -43.108);
    expect(r.situacao).toBe("dentro");
    if (r.situacao === "dentro") {
      expect(r.municipio.nome).toBe("Niterói");
      expect(r.bairro.nome).toBe("Niterói");
      expect(r.slug).toBe("niteroi");
    }
  });

  it("fora do estado, no mar e coordenada inválida viram 'fora-do-estado'", async () => {
    expect((await regiaoDoPonto(-23.55, -46.63)).situacao).toBe("fora-do-estado"); // São Paulo
    expect((await regiaoDoPonto(-23.2, -43.1)).situacao).toBe("fora-do-estado"); // oceano
    expect((await regiaoDoPonto(Number.NaN, -43.2)).situacao).toBe("fora-do-estado");
  });

  it("só reavalia quando a pessoa andou o bastante", () => {
    expect(mudouDeLugar(null, [-22.9, -43.2])).toBe(true);
    expect(mudouDeLugar([-22.9, -43.2], [-22.9001, -43.2001])).toBe(false); // ~15 m
    expect(mudouDeLugar([-22.9, -43.2], [-22.91, -43.2])).toBe(true); // ~1,1 km
  });
});

import { mascararCep, traduzirErroAuth, validarEmail, validarNome, validarRota, validarSenha, type NovaRota } from "./conta";

describe("conta: validações", () => {
  it("e-mail, senha e nome", () => {
    expect(validarEmail("ana@exemplo.com")).toBeNull();
    expect(validarEmail("sem-arroba")).not.toBeNull();
    expect(validarSenha("curta1")).toMatch(/8 caracteres/);
    expect(validarSenha("senhaboa123")).toBeNull();
    expect(validarSenha("ana@exemplo.com", "ANA@exemplo.com")).toMatch(/igual ao e-mail/);
    expect(validarSenha("a".repeat(73))).toMatch(/72/);
    expect(validarNome("A")).not.toBeNull();
    expect(validarNome("Ana")).toBeNull();
  });

  it("CEP com máscara e só números", () => {
    expect(mascararCep("20040020")).toBe("20040-020");
    expect(mascararCep("2004-0020x99")).toBe("20040-020");
    expect(mascararCep("200")).toBe("200");
  });

  const base: NovaRota = {
    nome: "Casa → Trabalho",
    origem: { nome: "Minha casa", lat: -22.93, lng: -43.22 },
    destino: { nome: "Centro", lat: -22.9, lng: -43.18 },
    chegada: "08:00",
    dias: [1, 2, 3, 4, 5],
    modo: "carro",
  };
  it("rota: aceita a válida e explica cada problema", () => {
    expect(validarRota(base)).toBeNull();
    expect(validarRota({ ...base, destino: null })).toMatch(/para onde/);
    expect(validarRota({ ...base, destino: { nome: "SP", lat: -23.55, lng: -46.63 } })).toMatch(/fora do estado do Rio de Janeiro/);
    expect(validarRota({ ...base, destino: { nome: "Caxias", lat: -22.7856, lng: -43.3117 } })).toBeNull(); // Duque de Caxias
    expect(validarRota({ ...base, origem: { nome: "Icaraí", lat: -22.905, lng: -43.108 } })).toBeNull(); // Niterói
    expect(validarRota({ ...base, destino: base.origem })).toMatch(/mesmo lugar/);
    expect(validarRota({ ...base, chegada: "25:00" })).toMatch(/hora/);
    expect(validarRota({ ...base, dias: [] })).toMatch(/dia da semana/);
    expect(validarRota({ ...base, dias: [9] })).toMatch(/inválido/);
  });

  it("erros do login em português, sem revelar se o e-mail existe", () => {
    expect(traduzirErroAuth("Invalid login credentials")).toBe("E-mail ou senha incorretos.");
    expect(traduzirErroAuth("User already registered")).not.toMatch(/já existe|exists/i);
    expect(traduzirErroAuth("qualquer coisa estranha")).toMatch(/Tente de novo/);
  });
});
