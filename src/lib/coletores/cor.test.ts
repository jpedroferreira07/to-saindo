import { describe, expect, it } from "vitest";
import { lerInterdicoes } from "./cor";

/** Post no formato real do site do COR (WordPress), com só os campos que o coletor pede. */
function post(titulo: string, corpo: string, date = "2026-12-22T14:07:33", link = "https://cor.rio/tuneis-22-12/") {
  return { id: 1, date, link, title: { rendered: titulo }, content: { rendered: corpo } };
}

const TITULO = "Túneis e elevado serão interditados para manutenção na noite desta terça-feira (22/12)";
const CORPO = `<p>O <strong>COR-Rio</strong> informa que os túneis serão interditados. Confira os detalhes:</p>
<p><strong>Túnel Rebouças</strong></p>
<p><strong>Interdição: </strong>das 23h30 às 5h de quarta-feira (23/12)<strong><br />
Sentido: </strong>Centro<strong><br />
Observação: </strong>as galerias de sentido oposto funcionarão com uma faixa reversível no sentido Centro.</p>
<p><strong>Túnel Vice-Presidente da República José Alencar (Grota Funda)</strong></p>
<p><strong>Interdição: </strong>das 23h às 4h de quarta-feira (23/12)<strong><br />
Sentido: </strong>Santa Cruz</p>
<p><strong>Elevado Presidente Itamar Franco (das Bandeiras)</strong></p>
<p><strong>Interdição: </strong>das 23h às 4h30 de quarta-feira (23/12)<strong><br />
Observação: </strong>como alternativa, usar o tablado superior.</p>
<h4>Orientação aos condutores</h4>`;

/** 22h de 22/12 no Rio: as interdições da noite estão para começar. */
const NOITE = new Date("2026-12-23T01:00:00Z");

describe("Interdições do COR", () => {
  it("vira uma linha por via, com horário de início e fim atravessando a meia-noite", () => {
    const { linhas, avisos } = lerInterdicoes([post(TITULO, CORPO)], NOITE);
    expect(avisos).toEqual([]);
    expect(linhas).toHaveLength(3);
    expect(linhas[0]).toMatchObject({
      tipo: "transito",
      titulo: "Túnel Rebouças: interdição das 23h30 às 5h, sentido Centro",
      municipio: "Rio de Janeiro",
      inicio: "2026-12-23T02:30:00.000Z",
      expira_em: "2026-12-23T08:00:00.000Z",
      origem: "oficial",
      confianca: "oficial",
      url: "https://cor.rio/tuneis-22-12/",
    });
    expect(linhas[1].bairro).toBe("Recreio");
    // O sentido citado só na observação não é o da interdição: sem o campo "Sentido", o título não inventa um.
    expect(linhas[2].titulo).toBe("Elevado Presidente Itamar Franco (das Bandeiras): interdição das 23h às 4h30");
  });

  it("não republica o texto do COR: a descrição é nossa e aponta para o link", () => {
    const { linhas } = lerInterdicoes([post(TITULO, CORPO)], NOITE);
    expect(linhas[0].descricao).not.toContain("galerias");
    expect(linhas[0].descricao).toContain("23/12");
  });

  it("só aparece perto da hora e some quando termina", () => {
    expect(lerInterdicoes([post(TITULO, CORPO)], new Date("2026-12-22T17:00:00Z")).linhas).toHaveLength(0);
    const madrugada = lerInterdicoes([post(TITULO, CORPO)], new Date("2026-12-23T07:15:00Z")).linhas; // 4h15
    expect(madrugada.map((l) => l.bairro)).toEqual(["Humaitá", "Joá"]);
    expect(lerInterdicoes([post(TITULO, CORPO)], new Date("2026-12-23T09:00:00Z")).linhas).toHaveLength(0);
  });

  it("lê início depois da meia-noite como o dia seguinte", () => {
    const corpo = "<p>Túneis Acústico Rafael Mascarenhas e Zuzu Angel</p><p>Interdição: de 1h (03/12) às 5h (03/12).</p>";
    const p = post("Túneis serão interditados na noite desta quarta (2/12) e madrugada de quinta", corpo, "2026-12-02T14:45:00");
    const { linhas } = lerInterdicoes([p], new Date("2026-12-03T03:00:00Z"));
    expect(linhas[0]).toMatchObject({ bairro: "São Conrado", inicio: "2026-12-03T04:00:00.000Z", expira_em: "2026-12-03T08:00:00.000Z" });
  });

  it("usa a data do post quando o título não traz a noite, e acerta a virada do ano", () => {
    const corpo = "<p>Túnel Santa Bárbara</p><p>Interdição: 23h50 às 4h30</p>";
    const semData = lerInterdicoes([post("Interdição do túnel Santa Bárbara", corpo)], NOITE).linhas;
    expect(semData[0].inicio).toBe("2026-12-23T02:50:00.000Z");
    const virada = post("Túnel será interditado na noite de sexta (1/1)", corpo, "2026-12-31T12:00:00");
    expect(lerInterdicoes([virada], new Date("2027-01-02T01:00:00Z")).linhas[0].inicio).toBe("2027-01-02T02:50:00.000Z");
  });

  it("lê também o formato 'Horário:', com a observação colada no sentido", () => {
    const corpo = "<h3>Túnel Santa Bárbara</h3><p>Horário: 23h30 às 4h30 de quarta-feira (23/12).<br />Sentido: Laranjeiras.Observação: a outra galeria funciona.</p>";
    const { linhas, avisos } = lerInterdicoes([post(TITULO, corpo)], NOITE);
    expect(avisos).toEqual([]);
    expect(linhas[0].titulo).toBe("Túnel Santa Bárbara: interdição das 23h30 às 4h30, sentido Laranjeiras");
  });

  it("aviso sem subtítulo usa a via da abertura, mas só quando ela cita uma única", () => {
    const corpo = (vias: string) =>
      `<p>O Centro de Operações e Resiliência da Prefeitura do Rio informa a interdição d${vias} na noite desta terça-feira.</p><p><strong>Interdição<br /></strong></p><p>Horário: 23h desta terça (22/12) às 4h30 (23/12)<br />Sentido: São Conrado (pista inferior)</p>`;
    const uma = lerInterdicoes([post(TITULO, corpo("o Elevado das Bandeiras"))], NOITE);
    expect(uma.linhas.map((l) => l.titulo)).toEqual(["Elevado das Bandeiras: interdição das 23h às 4h30, sentido São Conrado"]);
    const duas = lerInterdicoes([post(TITULO, corpo("os túneis Rebouças e Santa Bárbara"))], NOITE);
    expect(duas.linhas).toHaveLength(0);
    expect(duas.avisos).toHaveLength(1);
  });

  it("ignora posts de evento e não repete a mesma via na mesma noite", () => {
    const evento = post("Maracanã: esquema de trânsito para o jogo (22/12)", "<p>Rua X</p><p>Interdição: das 20h às 23h</p>");
    const { linhas, avisos } = lerInterdicoes([evento, post(TITULO, CORPO), post(TITULO, CORPO)], NOITE);
    expect(linhas).toHaveLength(3);
    expect(avisos).toEqual([]);
  });

  it("aviso corrigido pelo COR atualiza a mesma linha, e vale o post mais novo", () => {
    const corrigido = post(TITULO, CORPO.replace("das 23h30 às 5h", "das 22h30 às 5h"));
    const [antes] = lerInterdicoes([post(TITULO, CORPO)], NOITE).linhas;
    const { linhas } = lerInterdicoes([corrigido, post(TITULO, CORPO)], NOITE);
    expect(linhas).toHaveLength(3);
    expect(linhas[0].id_externo).toBe(antes.id_externo);
    expect(linhas[0].titulo).toContain("das 22h30 às 5h");
  });

  it("avisa quando a via não está na tabela ou o formato do post recente mudou", () => {
    const nova = post(TITULO, "<p>Túnel Novo da Cidade</p><p>Interdição: das 23h às 4h</p>");
    expect(lerInterdicoes([nova], NOITE).avisos?.[0]).toContain("Túnel Novo da Cidade");
    const mudou = post(TITULO, "<p>Veja a tabela na imagem.</p>");
    expect(lerInterdicoes([mudou], NOITE).avisos?.[0]).toContain("formato");
    // Post antigo com formato diferente não interessa mais.
    expect(lerInterdicoes([mudou], new Date("2026-12-28T12:00:00Z")).avisos).toEqual([]);
  });

  it("descarta itens fora do formato sem derrubar os outros", () => {
    expect(lerInterdicoes([null, { id: 2 }, post(TITULO, CORPO)], NOITE).linhas).toHaveLength(3);
  });
});
