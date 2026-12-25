import { afterEach, describe, expect, it, vi } from "vitest";
import { classificarChuva, lerChuvas } from "./alertario";
import { lerCemaden } from "./cemaden";
import { filtrarValidas, nomeProprio, textoDoXml } from "./comum";
import { lerInmet } from "./inmet";
import { coletarFogoCruzado, dataDoFogoCruzado, lerOcorrencias } from "./fogocruzado";
import { FONTES_NOTICIAS, FONTE_CAPITAL, type FonteNoticia } from "./fontes-noticias";
import { bairroCitado, classificar, coletarNoticias, expiraNoticia, lerNoticias, municipioCitado } from "./noticias";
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

  // Manchetes reais de dezembro de 2026 que entravam no mapa como ocorrência confirmada.
  it.each([
    "Clínica de estética é interditada durante fiscalização em Madureira",
    "Ferro-velho em São João de Meriti é interditado após denúncias anônimas",
    "Tráfego na RJ-145 é liberado em meia pista após interdição em Valença",
    "RJ-157 é reaberta em Barra Mansa após interdição por deslizamento",
    "Serra de Teresópolis será totalmente interditada nesta segunda-feira",
    "Arrastão da Dengue chega aos bairros City Petrópolis e Jardim Ipanema neste sábado",
    "Homem inventa assalto para tentar receber ressarcimento de banco e acaba preso em Piraí (RJ)",
    "Barra do Piraí inicia obras para reduzir alagamentos em Ipiabas",
    "Caçamba do programa Jogue Limpo transborda e acumula lixo em rua de Duque de Caxias",
    "Mãe e filha vítimas de atropelamento serão sepultadas em Maricá nesta quarta-feira",
    "Polícia investiga atropelamento que matou ciclista no Leblon",
    "Obreiro baleado na porta de igreja em Cabo Frio morre após cinco dias internado",
    "Montanhista morre após acidente durante rapel em Teresópolis",
  ])("não é ocorrência de agora: %s", (titulo) => {
    expect(classificar(titulo)).toBeNull();
  });

  it.each([
    ["Carreta tomba e interdita pista da Serra das Araras, em Piraí", "transito"],
    ["Avenida Atlântica é interditada para shows gratuitos em Copacabana", "transito"],
    ["Deslizamento de terra interdita a RJ-157 em Barra Mansa após chuva", "transito"],
    ["Rio Muriaé transborda em trecho da Beira-Rio, no Centro de Itaperuna", "alagamento"],
    ["Motoristas voltam na contramão durante arrastão na avenida Brasil, em Guadalupe, no Rio", "assalto"],
    ["Intenso tiroteio entre facções assusta comunidade em Bangu; veja vídeo", "tiroteio"],
    ["Delegado é baleado durante uma ação da própria Polícia Civil em Niterói", "tiroteio"],
    ["Motociclista morre em acidente com carro na BR-040, em Petrópolis", "acidente"],
    ["Deslizamento de terra destrói casa em Barra do Piraí", "outro"],
  ])("continua entrando: %s", (titulo, tipo) => {
    expect(classificar(titulo)?.tipo).toBe(tipo);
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

  it("a notícia vale por um tempo próprio de cada tipo e, passado ele, nem entra", () => {
    const agora = new Date("2026-11-28T18:00:00Z");
    const xml = `<rss><channel>
      ${rss("Tiroteio no Complexo da Maré fecha a Linha Vermelha", "Sat, 28 Nov 2026 13:00:00 GMT", "de-5h")}
      ${rss("Assalto em Botafogo assusta moradores", "Sat, 28 Nov 2026 11:00:00 GMT", "de-7h")}
      ${rss("Assalto em Copacabana assusta moradores", "Fri, 27 Nov 2026 16:00:00 GMT", "de-26h")}
    </channel></rss>`;
    const { linhas } = lerNoticias(xml, agora);
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({ tipo: "tiroteio", expira_em: "2026-11-28T19:00:00.000Z" });
    expect(expiraNoticia("transito", "2026-11-28T00:00:00.000Z")).toBe("2026-11-28T12:00:00.000Z");
    // tipo que já dura mais (buraco: 72 h) mantém a validade dele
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

describe("INMET: avisos meteorológicos", () => {
  // AGORA = 2026-11-28 12h30 em Brasília. O INMET escreve as horas em Brasília ("2026-11-28 09:15:00.0").
  const aviso = (o: { id?: number; evento?: string; severidade?: string; inicio?: string; fim?: string; areas?: string; status?: string }) => {
    const { id = 100, evento = "Chuvas Intensas", severidade = "Perigo Potencial", inicio = "2026-11-28 09:00:00.0", fim = "2026-11-28 23:59:00.0", areas = "Sul Fluminense", status = "Alert" } = o;
    return `<item><title>Aviso de ${evento}. Severidade Grau: ${severidade}</title><link>https://apiprevmet3.inmet.gov.br/avisos/rss/${id}</link>
      <description><![CDATA[<table><tr><th align="left">Status</th><td>${status}</td></tr><tr><th align="left">Evento</th><td>${evento}</td></tr>
      <tr><th align="left">Severidade</th><td>${severidade}</td></tr><tr><th align="left">Início</th><td>${inicio}</td></tr>
      <tr><th align="left">Fim</th><td>${fim}</td></tr><tr><th align="left">Descrição</th><td>Chuva entre 20 e 30 mm/h ou até 50 mm/dia, ventos intensos. Baixo risco de alagamentos.</td></tr>
      <tr><th align="left">Área</th><td>Aviso para as Áreas: ${areas}</td></tr></table>]]></description></item>`;
  };
  const feed = (...itens: string[]) => `<rss><channel>${itens.join("")}</channel></rss>`;

  it("aviso em vigor vira uma linha por município da mesorregião, oficial e com o fim do aviso como validade", () => {
    const { linhas } = lerInmet(feed(aviso({})), AGORA);
    const nomes = linhas.map((l) => l.municipio);
    expect(nomes).toContain("Volta Redonda");
    expect(nomes).toContain("Angra dos Reis");
    expect(nomes).not.toContain("Niterói"); // Niterói é da Metropolitana
    const vr = linhas.find((l) => l.municipio === "Volta Redonda")!;
    expect(vr).toMatchObject({
      tipo: "chuva", fonte: "INMET", origem: "oficial", confianca: "oficial", severidade: 1,
      titulo: "Aviso do INMET: Chuvas Intensas (Perigo Potencial)", bairro: "Volta Redonda",
      inicio: "2026-11-28T12:00:00.000Z", expira_em: "2026-11-29T02:59:00.000Z", id_externo: "aviso-3306305",
      url: "https://apiprevmet3.inmet.gov.br/avisos/rss/100",
    });
    expect(vr.descricao).toContain("Chuva entre 20 e 30 mm/h");
  });

  it("severidade pelo grau: Perigo Potencial 1, Perigo 2, Grande Perigo 3", () => {
    const sev = (grau: string) => lerInmet(feed(aviso({ severidade: grau })), AGORA).linhas[0].severidade;
    expect([sev("Perigo Potencial"), sev("Perigo"), sev("Grande Perigo")]).toEqual([1, 2, 3]);
  });

  it("a Metropolitana inclui a capital; evento que não é de chuva vira 'outro'", () => {
    const { linhas } = lerInmet(feed(aviso({ evento: "Onda de Calor", areas: "Metropolitana do Rio de Janeiro, Baixadas" })), AGORA);
    expect(linhas.map((l) => l.municipio)).toEqual(expect.arrayContaining(["Rio de Janeiro", "Niterói", "Duque de Caxias"]));
    expect(linhas.every((l) => l.tipo === "outro")).toBe(true);
  });

  it("avisos de outros estados, cancelados, já terminados ou que começam só daqui a mais de 3 h ficam de fora", () => {
    const itens = [
      aviso({ id: 1, areas: "Metropolitana de Curitiba, Zona da Mata" }),
      aviso({ id: 2, status: "Cancel" }),
      aviso({ id: 3, fim: "2026-11-28 12:00:00.0" }),
      aviso({ id: 4, inicio: "2026-11-28 16:00:00.0" }),
    ];
    expect(lerInmet(feed(...itens), AGORA).linhas).toHaveLength(0);
  });

  it("aviso que começa em até 3 h entra, com o início de agora", () => {
    const { linhas } = lerInmet(feed(aviso({ inicio: "2026-11-28 14:00:00.0" })), AGORA);
    expect(linhas.length).toBeGreaterThan(0);
    expect(linhas[0].inicio).toBe(AGORA.toISOString());
  });

  it("dois avisos para o mesmo município: fica o mais grave", () => {
    const itens = [aviso({ id: 1, severidade: "Perigo Potencial" }), aviso({ id: 2, evento: "Tempestade", severidade: "Perigo" })];
    const vr = lerInmet(feed(...itens), AGORA).linhas.filter((l) => l.municipio === "Volta Redonda");
    expect(vr).toHaveLength(1);
    expect(vr[0]).toMatchObject({ severidade: 2, titulo: "Aviso do INMET: Tempestade (Perigo)" });
  });

  it("feed vazio ou sem itens válidos não quebra", () => {
    expect(lerInmet("<rss><channel></channel></rss>", AGORA).linhas).toEqual([]);
    expect(lerInmet("não é xml", AGORA).linhas).toEqual([]);
  });
});

describe("Notícias do estado: município citado", () => {
  const jornal: FonteNoticia = { nome: "O São Gonçalo", url: "https://exemplo.test/feed", regiao: "Leste", agregador: false };
  const agregador: FonteNoticia = { nome: "Google Notícias", url: "https://exemplo.test/google", regiao: "Leste", agregador: true };
  const citado = (titulo: string, fonte: FonteNoticia) => {
    const r = municipioCitado(normalizar(titulo), fonte);
    return r ? [r.municipio.nome, r.bairro] : null;
  };

  it("acha o município e usa o nome dele como bairro", () => {
    expect(citado("Tiroteio deixa feridos em São Gonçalo", jornal)).toEqual(["São Gonçalo", "São Gonçalo"]);
    expect(citado("Acidente na Ponte Rio-Niterói deixa feridos em Niterói", jornal)).toEqual(["Niterói", "Niterói"]);
  });

  it("o nome mais longo ganha: Rio das Ostras nunca vira a capital", () => {
    expect(citado("Alagamento em Rio das Ostras", jornal)).toEqual(["Rio das Ostras", "Rio das Ostras"]);
    expect(citado("Alagamento em Rio Bonito deixa ruas fechadas", jornal)).toEqual(["Rio Bonito", "Rio Bonito"]);
  });

  it("nome de rio não é a cidade: 'Rio Paraíba do Sul transborda em Aperibé' é Aperibé", () => {
    expect(citado("Rio Paraíba do Sul transborda em bairro de Aperibé", jornal)).toEqual(["Aperibé", "Aperibé"]);
    expect(citado("Cheia do rio Macaé deixa moradores ilhados", jornal)).toBeNull();
    // "Rio das Ostras" e "Rio Bonito" são cidades, não rios.
    expect(citado("Alagamento em Rio das Ostras", jornal)).toEqual(["Rio das Ostras", "Rio das Ostras"]);
  });

  it("'Rio de Janeiro' sozinho é o estado e não localiza nada", () => {
    expect(citado("Chuva causa alagamentos no estado do Rio de Janeiro", jornal)) .toBeNull();
    expect(citado("Chuva causa alagamentos no estado do Rio de Janeiro", FONTE_CAPITAL)).toBeNull();
  });

  it("vale o primeiro município citado no título", () => {
    expect(citado("Acidente em Duque de Caxias bloqueia a pista para Nova Iguaçu", jornal)?.[0]).toBe("Duque de Caxias");
  });

  it("capital: bairro da lista só com a busca da capital ou com sinal carioca no texto", () => {
    expect(citado("Acidente na Tijuca deixa trânsito lento", FONTE_CAPITAL)).toEqual(["Rio de Janeiro", "Tijuca"]);
    expect(citado("Acidente na Tijuca deixa trânsito lento", jornal)).toBeNull();
    expect(citado("Acidente na Tijuca, zona norte, deixa trânsito lento", agregador)).toEqual(["Rio de Janeiro", "Tijuca"]);
  });

  it("Campo Grande: só é o bairro da capital com sinal carioca", () => {
    expect(citado("Acidente em Campo Grande deixa feridos", agregador)).toBeNull();
    expect(citado("Acidente em Campo Grande MS deixa feridos", agregador)).toBeNull();
    expect(citado("Acidente em Campo Grande, na Zona Oeste, deixa feridos", agregador)).toEqual(["Rio de Janeiro", "Campo Grande"]);
  });

  it("nomes ambíguos: fracos aceitam jornal regional, fortes só com sinal do RJ no texto", () => {
    expect(citado("Interdição em Bom Jardim", jornal)).toEqual(["Bom Jardim", "Bom Jardim"]);
    expect(citado("Interdição em Bom Jardim", agregador)).toBeNull();
    expect(citado("Interdição em Bom Jardim (RJ)", agregador)).toEqual(["Bom Jardim", "Bom Jardim"]);
    expect(citado("Acidente com ônibus em Mendes", jornal)).toBeNull();
    expect(citado("Acidente com ônibus em Mendes, no RJ", jornal)).toEqual(["Mendes", "Mendes"]);
  });

  it("outros estados são descartados", () => {
    expect(citado("Alagamento em Niterói e em São Paulo", jornal)).toBeNull();
    expect(citado("Enchente em Resende, Minas Gerais", agregador)).toBeNull();
  });

  const item = (titulo: string, quando: string, guid: string, fonte?: string) => `<item><title>${titulo}</title>
    <link>https://exemplo.test/${guid}</link><guid isPermaLink="false">${guid}</guid>
    <pubDate>${quando}</pubDate>${fonte ? `<source url="https://x.test">${fonte}</source>` : ""}</item>`;
  const feed = (...itens: string[]) => `<rss><channel>${itens.join("")}</channel></rss>`;

  it("jornal sem <source>: o veículo é o nome da fonte; município e bairro vão na linha", () => {
    const xml = feed(item("Tiroteio deixa feridos em São Gonçalo", "Sat, 28 Nov 2026 14:00:00 GMT", "sg1"));
    const { linhas } = lerNoticias(xml, AGORA, jornal);
    expect(linhas).toHaveLength(1);
    expect(linhas[0]).toMatchObject({
      tipo: "tiroteio", fonte: "O São Gonçalo", municipio: "São Gonçalo", municipio_ibge: 3304904, bairro: "São Gonçalo",
      descricao: "Localização aproximada (centro da cidade citada na notícia).",
    });
  });

  it("deslizamento vira ocorrência de severidade 2", () => {
    const xml = feed(item("Deslizamento de terra atinge casas em Petrópolis", "Sat, 28 Nov 2026 14:00:00 GMT", "p1"));
    expect(lerNoticias(xml, AGORA, jornal).linhas[0]).toMatchObject({ tipo: "outro", severidade: 2, municipio: "Petrópolis" });
  });

  it("notícia de mais de 24 h fica de fora (o filtro de data é nosso, o Google ignora o dele)", () => {
    const xml = feed(item("Tiroteio deixa feridos em São Gonçalo", "Thu, 26 Nov 2026 14:00:00 GMT", "velha"));
    expect(lerNoticias(xml, AGORA, jornal).linhas).toHaveLength(0);
  });

  it("a mesma notícia em duas fontes vira uma ocorrência só", async () => {
    const xml = feed(item("Tiroteio deixa feridos em São Gonçalo", "Sat, 28 Nov 2026 14:00:00 GMT", "g1", "G1"));
    const outro = feed(item("Tiroteio deixa feridos em São Gonçalo, diz polícia", "Sat, 28 Nov 2026 14:30:00 GMT", "g2"));
    const fontes: FonteNoticia[] = [
      { ...jornal, url: "https://exemplo.test/a" },
      { ...agregador, url: "https://exemplo.test/b" },
    ];
    const baixar = async (url: string) => (url.endsWith("/a") ? outro : xml);
    const { linhas } = await coletarNoticias(AGORA, fontes, baixar);
    expect(linhas).toHaveLength(1);
    expect(linhas[0].fonte).toBe("O São Gonçalo"); // a primeira da lista (jornal local) ganha
  });

  it("fonte fora do ar não derruba as outras: a boa grava e o aviso lista a ruim", async () => {
    const xml = feed(item("Alagamento em Rio das Ostras", "Sat, 28 Nov 2026 14:00:00 GMT", "ro1"));
    const fontes: FonteNoticia[] = [
      { ...jornal, nome: "Quebrado", url: "https://exemplo.test/quebrado" },
      { ...jornal, nome: "Bom", url: "https://exemplo.test/bom" },
    ];
    const baixar = async (url: string) => {
      if (url.includes("quebrado")) throw new Error("HTTP 404");
      return xml;
    };
    const coleta = await coletarNoticias(AGORA, fontes, baixar);
    expect(coleta.linhas).toHaveLength(1);
    expect(coleta.avisos).toEqual([expect.stringContaining("Quebrado")]);
  });

  it("todas as fontes fora do ar é erro (a rota de coleta mostra que a fonte inteira falhou)", async () => {
    const baixar = async () => {
      throw new Error("sem rede");
    };
    await expect(coletarNoticias(AGORA, [jornal, agregador], baixar)).rejects.toThrow(/todas as fontes/i);
  });

  it("a lista de fontes tem buscas da capital, jornais e buscas por região, com URLs https únicas", () => {
    expect(FONTES_NOTICIAS.filter((f) => f.capital).length).toBeGreaterThanOrEqual(1);
    expect(FONTES_NOTICIAS.filter((f) => !f.agregador).length).toBeGreaterThanOrEqual(8);
    expect(FONTES_NOTICIAS.filter((f) => f.agregador).length).toBeGreaterThanOrEqual(8);
    expect(FONTES_NOTICIAS.every((f) => f.url.startsWith("https://"))).toBe(true);
    expect(new Set(FONTES_NOTICIAS.map((f) => f.url)).size).toBe(FONTES_NOTICIAS.length);
  });
});

