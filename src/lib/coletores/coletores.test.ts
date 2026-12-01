import { afterEach, describe, expect, it, vi } from "vitest";
import { classificarChuva, lerChuvas } from "./alertario";
import { lerCemaden } from "./cemaden";
import { filtrarValidas, nomeProprio, textoDoXml } from "./comum";
import { coletarFogoCruzado, dataDoFogoCruzado, lerOcorrencias } from "./fogocruzado";
import { bairroCitado, classificar, expiraNoticia, lerNoticias } from "./noticias";
import { normalizar } from "../bairros";

const AGORA = new Date("2026-11-28T15:30:00Z"); // 12h30 no Rio

describe("Alerta Rio", () => {
  it("classifica pela régua oficial e ignora chuva fraca", () => {
    expect(classificarChuva(0)).toBeNull();
    expect(classificarChuva(4.9)).toBeNull();
    expect(classificarChuva(5)).toEqual({ rotulo: "Chuva moderada", severidade: 1 });
    expect(classificarChuva(30)?.severidade).toBe(2);
    expect(classificarChuva(51)?.severidade).toBe(3);
    expect(classificarChuva(Number.NaN)).toBeNull();
  });

  it("vira uma linha por estação com chuva, com id fixo e horário do Rio", () => {
    const xml = `<estacoes>
      <estacao id="4" nome="Tijuca" type="plv"><localizacao latitude="-22.931944" longitude="-43.221667"/><chuvas h01="12.4" hora="2026-11-28T12:10:00"/></estacao>
      <estacao id="6" nome="Copacabana" type="plv"><localizacao latitude="-22.98" longitude="-43.19"/><chuvas h01="0.0" hora="2026-11-28T12:10:00"/></estacao>
      <estacao id="9" nome="Quebrada" type="plv"><localizacao latitude="x" longitude="-43.19"/><chuvas h01="20" hora="2026-11-28T12:10:00"/></estacao>
    </estacoes>`;
    const { linhas, descartadas } = lerChuvas(xml, AGORA);
    expect(linhas).toHaveLength(1);
    expect(descartadas).toBe(1); // a estação com latitude inválida
    expect(linhas[0]).toMatchObject({
      municipio: "Rio de Janeiro",
      municipio_ibge: 3304557,
      tipo: "chuva",
      bairro: "Tijuca",
      id_externo: "estacao-4",
      confianca: "oficial",
      inicio: "2026-11-28T15:10:00.000Z",
    });
    expect(linhas[0].titulo).toContain("12,4 mm");
  });
});

describe("Cemaden", () => {
  // 2026-11-28 15:30 UTC (o Cemaden informa a hora em UTC).
  const estacao = (extra: Record<string, unknown> = {}) => ({
    idestacao: 3705, uf: "RJ", codibge: 3302502, cidade: "MAGÉ", nomeestacao: "Pau Grande",
    ultimovalor: 0.6, datahoraUltimovalor: "28/11/26 15:20", acc1hr: 12.4, ...extra,
  });

  it("vira uma linha com o município, a hora em UTC e a estação no título", () => {
    const { linhas } = lerCemaden([estacao()], AGORA);
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({
      tipo: "chuva",
      titulo: "Chuva moderada: 12,4 mm na última hora (Pau Grande)",
      municipio: "Magé",
      municipio_ibge: 3302502,
      bairro: "Magé",
      inicio: "2026-11-28T15:20:00.000Z",
      fonte: "Cemaden",
      origem: "oficial",
      confianca: "oficial",
      severidade: 1,
      id_externo: "municipio-3302502",
    });
  });

  it("aceita acc1hr como número ou como texto, e ignora chuva fraca e valor ausente", () => {
    const comoTexto = lerCemaden([estacao({ acc1hr: "12.4" })], AGORA).linhas[0];
    expect(comoTexto.titulo).toBe(lerCemaden([estacao()], AGORA).linhas[0].titulo);
    expect(lerCemaden([estacao({ acc1hr: 4.9 }), estacao({ acc1hr: null }), estacao({ acc1hr: "sem dado" })], AGORA).linhas).toHaveLength(0);
  });

  it("estação da capital é ignorada (o Alerta Rio é mais detalhado)", () => {
    expect(lerCemaden([estacao({ codibge: 3304557, cidade: "RIO DE JANEIRO" })], AGORA).linhas).toHaveLength(0);
  });

  it("várias estações do mesmo município viram uma só, a de mais chuva", () => {
    const { linhas } = lerCemaden([estacao({ acc1hr: 6, nomeestacao: "Fraca" }), estacao({ acc1hr: 31.5, nomeestacao: "Forte" }), estacao({ acc1hr: 9, nomeestacao: "Média" })], AGORA);
    expect(linhas).toHaveLength(1);
    expect(linhas[0].titulo).toBe("Chuva forte: 31,5 mm na última hora (Forte)");
    expect(linhas[0].severidade).toBe(2);
  });

  it("leitura velha (mais de 2 h), data ilegível, município desconhecido e formato errado são descartados", () => {
    const { linhas } = lerCemaden(
      [
        estacao({ datahoraUltimovalor: "28/11/26 12:00" }),
        estacao({ datahoraUltimovalor: "ontem" }),
        estacao({ codibge: 999 }),
        { idestacao: 1 },
        null,
      ],
      AGORA,
    );
    expect(linhas).toHaveLength(0);
  });

  it("o centro do balão é o do município (a API não dá a coordenada da estação)", () => {
    const l = lerCemaden([estacao()], AGORA).linhas[0];
    expect(l.lat).toBeLessThan(-22);
    expect(l.lat).toBeGreaterThan(-23.4);
    expect(l.lng).toBeLessThan(-42.5);
  });
});

describe("Fogo Cruzado", () => {
  it("trata o 'Z' como horário de Brasília", () => {
    expect(dataDoFogoCruzado("2026-11-27T19:00:00.000Z")).toBe("2026-11-27T22:00:00.000Z");
    expect(dataDoFogoCruzado("ontem")).toBeNull();
  });

  const base = {
    id: "abc",
    date: "2026-11-28T11:00:00.000Z", // 11h no Rio = 14h UTC
    latitude: "-22.86250847\t",
    longitude: " -43.24132626",
    neighborhood: { name: "MARE" },
    city: { name: "Rio de Janeiro" },
    contextInfo: { mainReason: { name: "Operação policial" }, clippings: [], massacre: false },
    policeAction: true,
    victims: [{ situation: "Wounded", age: 30, race: "x" }],
  };

  const niteroi = { ...base, id: "nit", latitude: "-22.905", longitude: "-43.108", neighborhood: { name: "ICARAI" }, city: { name: "Niterói" } };

  it("aceita as cidades do estado, com o município certo e sem usar a lista de bairros da capital", () => {
    const { linhas } = lerOcorrencias([base, niteroi], AGORA);
    expect(linhas.map((l) => l.municipio)).toEqual(["Rio de Janeiro", "Niterói"]);
    expect(linhas[1]).toMatchObject({ municipio_ibge: 3303302, bairro: "Icarai", titulo: "Disparos registrados em Icarai, Niterói" });
    expect(linhas[0]).toMatchObject({ municipio_ibge: 3304557, titulo: "Disparos registrados em Maré" });
  });

  it("fora da capital, sem bairro na fonte, o bairro é o nome da cidade", () => {
    const { linhas } = lerOcorrencias([{ ...niteroi, neighborhood: null }], AGORA);
    expect(linhas[0]).toMatchObject({ bairro: "Niterói", titulo: "Disparos registrados em Niterói" });
  });

  it("descarta cidade desconhecida ou ausente", () => {
    const { linhas } = lerOcorrencias([{ ...base, id: "x", city: { name: "Atlântida" } }, { ...base, id: "y", city: null }], AGORA);
    expect(linhas).toHaveLength(0);
  });

  it("mapeia sem guardar dados de vítimas", () => {
    const { linhas } = lerOcorrencias([base], AGORA);
    expect(linhas).toHaveLength(1);
    const l = linhas[0];
    // "MARE" casa com "Maré" da lista de bairros (com acento); sem casar, cairia em nomeProprio.
    expect(l).toMatchObject({ tipo: "tiroteio", bairro: "Maré", severidade: 2, id_externo: "abc", confianca: "confirmado" });
    expect(l.lat).toBeCloseTo(-22.8625);
    expect(JSON.stringify(l)).not.toMatch(/race|age|Wounded/);
  });

  it("descarta o que já expirou (3 h depois do ocorrido)", () => {
    const { linhas } = lerOcorrencias([{ ...base, date: "2026-11-28T08:00:00.000Z" }], AGORA);
    expect(linhas).toHaveLength(0);
  });

  it("morte vira severidade 3", () => {
    const { linhas } = lerOcorrencias([{ ...base, policeAction: false, victims: [{ situation: "Dead" }] }], AGORA);
    expect(linhas[0].severidade).toBe(3);
  });
});

describe("Fogo Cruzado: consulta", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("busca o estado inteiro, sem filtrar por cidade", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        urls.push(String(url));
        const json = (corpo: unknown) => new Response(JSON.stringify(corpo), { status: 200 });
        if (url.includes("/auth/login")) return json({ data: { accessToken: "token-de-teste-123" } });
        if (url.includes("/states")) return json({ data: [{ id: "estado-rj", name: "Rio de Janeiro" }] });
        return json({ data: [], pageMeta: { hasNextPage: false } });
      }),
    );
    await coletarFogoCruzado(AGORA, { email: "a@b.c", senha: "x" });
    const consulta = urls.find((u) => u.includes("/occurrences"));
    expect(consulta).toContain("idState=estado-rj");
    expect(consulta).not.toContain("idCities");
    expect(urls.some((u) => u.includes("/cities"))).toBe(false);
  });
});

describe("Notícias", () => {
  it("classifica por palavras-chave e descarta falsos positivos", () => {
    expect(classificar("Tiroteio fecha a Linha Amarela")?.tipo).toBe("tiroteio");
    expect(classificar("Queda de árvore interdita rua em Botafogo")?.tipo).toBe("arvore_caida");
    expect(classificar("Acidente deixa trânsito lento na Avenida Brasil")?.tipo).toBe("acidente");
    expect(classificar("Árvore de Natal da Lagoa é inaugurada")).toBeNull();
    expect(classificar("Prefeitura anuncia novo parque")).toBeNull();
  });

  it("acha o bairro como palavra inteira e exige sinal do Rio para 'Centro'", () => {
    expect(bairroCitado(normalizar("Alagamento em Copacabana"))?.nome).toBe("Copacabana");
    expect(bairroCitado(normalizar("Acidente no centro de Manaus"))).toBeNull();
    expect(bairroCitado(normalizar("Interdição no Centro do Rio"))?.nome).toBe("Centro");
  });

  const rss = (titulo: string, quando: string, guid = titulo) => `<item><title>${titulo} - G1</title>
    <link>https://news.google.com/x?${encodeURIComponent(guid)}</link><guid isPermaLink="false">${guid}</guid>
    <pubDate>${quando}</pubDate><source url="https://g1.globo.com">G1</source></item>`;

  it("só vira ocorrência o que é recente, do Rio, com tipo e bairro", () => {
    const xml = `<rss><channel>
      ${rss("Alagamento em Copacabana &amp; Ipanema após chuva", "Sat, 28 Nov 2026 14:00:00 GMT", "a")}
      ${rss("Alagamento em Copacabana deixa ruas fechadas", "Sat, 28 Nov 2026 14:05:00 GMT", "b")}
      ${rss("Assalto em Copacabana na semana passada", "Sat, 21 Nov 2026 14:00:00 GMT", "c")}
      ${rss("Acidente em Botafogo, em São Paulo", "Sat, 28 Nov 2026 14:00:00 GMT", "d")}
      ${rss("Show na Lapa reúne milhares", "Sat, 28 Nov 2026 14:00:00 GMT", "e")}
    </channel></rss>`;
    const { linhas } = lerNoticias(xml, AGORA);
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({
      tipo: "alagamento",
      bairro: "Copacabana",
      fonte: "G1",
      origem: "noticia",
      titulo: "Alagamento em Copacabana & Ipanema após chuva",
    });
  });

  it("aceita notícia de até 24 h e ela fica no mapa até 24 h depois de publicada", () => {
    const agora = new Date("2026-11-28T18:00:00Z");
    const xml = `<rss><channel>
      ${rss("Tiroteio no Complexo da Maré fecha a Linha Vermelha", "Sat, 28 Nov 2026 00:00:00 GMT", "velha-18h")}
      ${rss("Assalto em Copacabana assusta moradores", "Fri, 27 Nov 2026 16:00:00 GMT", "velha-26h")}
    </channel></rss>`;
    const { linhas } = lerNoticias(xml, agora);
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ tipo: "tiroteio", expira_em: "2026-11-29T00:00:00.000Z" });
    // tipo que já dura mais que 24 h (buraco: 72 h) mantém a validade dele
    expect(expiraNoticia("buraco", "2026-11-28T00:00:00.000Z")).toBe("2026-12-01T00:00:00.000Z");
  });
});

describe("comum", () => {
  it("nomeProprio e textoDoXml", () => {
    expect(nomeProprio("CIDADE DE DEUS")).toBe("Cidade de Deus");
    expect(textoDoXml("<![CDATA[<b>Oi</b> &amp; tchau]]>")).toBe("Oi & tchau");
  });

  it("filtrarValidas descarta fora do estado, município desconhecido e formato errado sem derrubar o resto", () => {
    const ok = {
      tipo: "buraco", titulo: "Buraco na pista", descricao: null, lat: -22.9, lng: -43.2, bairro: "Centro",
      municipio: "Rio de Janeiro", municipio_ibge: 3304557,
      inicio: "2026-11-28T15:00:00.000Z", expira_em: "2026-11-29T15:00:00.000Z", fonte: "Teste", url: null,
      origem: "usuario", confianca: "relato", severidade: 1, id_externo: "1",
    };
    const niteroi = { ...ok, lat: -22.905, lng: -43.108, municipio: "Niterói", municipio_ibge: 3303302, id_externo: "2" };
    const r = filtrarValidas(
      "Teste",
      [ok, niteroi, { ...ok, lat: -23.5 }, { ...ok, municipio_ibge: 1 }, { ...ok, tipo: "ovni" }, { ...ok, municipio: undefined }, null],
      AGORA,
    );
    expect(r.linhas.map((l) => l.municipio)).toEqual(["Rio de Janeiro", "Niterói"]);
    expect(r.descartadas).toBe(5);
  });
});
