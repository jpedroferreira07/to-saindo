import { afterEach, describe, expect, it, vi } from "vitest";
import { coletarCemadenRj, lerRiscos } from "./cemaden-rj";

const AGORA = new Date("2026-12-25T15:00:00Z"); // 12h no Rio

const linha = (municipio: string, risco: string, quando = "25/12/2026 06:57:13") =>
  `<tr><td scope='row'style='justify-content: center;'>${municipio}</td><td scope='row'>SUL I</td><td scope='row'>${risco}</td><td scope='row'>${quando}</td><td scope='row'><a href='./historico.php?municipio=79&action=1'><button title='Histórico'></button></a></td><td scope='row' hidden>1</td></tr>`;
const pagina = (...linhas: string[]) =>
  `<table id="dataTable"><thead><tr><th>Município</th><th>Redec</th><th>Risco Atual</th></tr></thead><tbody>${linhas.join("")}</tbody></table>`;

describe("Risco por município (Cemaden-RJ)", () => {
  it("mostra só de moderado para cima, com a hora da última atualização", () => {
    const html = pagina(linha("TRÊS RIOS", "MUITO BAIXO"), linha("NITERÓI", "BAIXO"), linha("PETRÓPOLIS", "ALTO"), linha("ANGRA DOS REIS", "MUITO ALTO"), linha("MAGÉ", "MODERADO"));
    const { linhas, avisos, encerrados } = lerRiscos(html, "deslizamento", AGORA);
    expect(avisos).toEqual([]);
    // O que está baixo encerra o aviso que por acaso ainda esteja no mapa.
    expect(encerrados).toEqual(["deslizamento-3306008", "deslizamento-3303302"]);
    expect(linhas.map((l) => [l.municipio, l.severidade])).toEqual([["Petrópolis", 2], ["Angra dos Reis", 3], ["Magé", 1]]);
    expect(linhas[0]).toMatchObject({
      tipo: "chuva",
      titulo: "Risco alto de deslizamento em Petrópolis",
      bairro: "Petrópolis",
      inicio: "2026-12-25T09:57:13.000Z",
      expira_em: "2026-12-26T00:00:00.000Z",
      confianca: "oficial",
      id_externo: "deslizamento-3303906",
    });
  });

  it("separa o risco hidrológico do de deslizamento na mesma cidade", () => {
    const { linhas } = lerRiscos(pagina(linha("PETRÓPOLIS", "MODERADO")), "hidrologico", AGORA);
    expect(linhas[0]).toMatchObject({ titulo: "Risco moderado de cheia e alagamento em Petrópolis", id_externo: "hidrologico-3303906" });
  });

  it("sem hora válida, ou com hora no futuro, vale a hora da leitura", () => {
    const { linhas } = lerRiscos(pagina(linha("MAGÉ", "ALTO", ""), linha("NITERÓI", "ALTO", "26/12/2026 06:00:00")), "deslizamento", AGORA);
    expect(linhas.map((l) => l.inicio)).toEqual([AGORA.toISOString(), AGORA.toISOString()]);
  });

  it("avisa de município ou nível desconhecido", () => {
    const { linhas, avisos } = lerRiscos(pagina(linha("ATLÂNTIDA", "ALTO"), linha("MAGÉ", "ROXO")), "deslizamento", AGORA);
    expect(linhas).toHaveLength(0);
    expect(avisos).toHaveLength(2);
  });

  it("página sem a tabela é erro, não 'sem risco'", () => {
    expect(() => lerRiscos("<html>manutenção</html>", "deslizamento", AGORA)).toThrow(/formato/);
  });
});

describe("Coleta do Cemaden-RJ", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uma página fora do ar vira aviso; as duas fora do ar, erro", async () => {
    vi.stubGlobal("fetch", async (url: string) =>
      url.includes("hidro") ? new Response("", { status: 500 }) : new Response(pagina(linha("MAGÉ", "ALTO"))),
    );
    const parcial = await coletarCemadenRj(AGORA);
    expect(parcial.linhas).toHaveLength(1);
    expect(parcial.avisos?.[0]).toContain("500");

    vi.stubGlobal("fetch", async () => new Response("", { status: 500 }));
    await expect(coletarCemadenRj(AGORA)).rejects.toThrow(/500/);
  });
});
