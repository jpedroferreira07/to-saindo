import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { decidirFoto, pixelizarPlacas, SaidaFoto, triarFotos, type FotoPendente, type RepositorioFotos } from "./fotos";

const boa = { relevante: true, rosto_visivel: false, conteudo_improprio: false, duvida: false, placas: [] as Array<{ x: number; y: number; largura: number; altura: number }> };

describe("decisão sobre a foto", () => {
  it("aprova só quando é relevante, sem rosto visível, sem conteúdo impróprio e sem dúvida", () => {
    expect(decidirFoto(boa)).toEqual({ aprovar: true });
  });

  it.each([
    ["rosto visível que o aparelho deixou passar", { ...boa, rosto_visivel: true }, /rosto/i],
    ["conteúdo impróprio", { ...boa, conteudo_improprio: true }, /impr/i],
    ["foto sem relação com a ocorrência", { ...boa, relevante: false }, /rela/i],
    ["dúvida do agente", { ...boa, duvida: true }, /dúvida/i],
  ])("recusa: %s", (_nome, saida, motivo) => {
    const d = decidirFoto(saida);
    expect(d.aprovar).toBe(false);
    expect(d.motivo).toMatch(motivo);
  });

  it("aceita no máximo 10 placas marcadas; mais que isso é suspeito e recusa", () => {
    const placa = { x: 0.1, y: 0.1, largura: 0.1, altura: 0.05 };
    expect(decidirFoto({ ...boa, placas: Array(10).fill(placa) }).aprovar).toBe(true);
    expect(decidirFoto({ ...boa, placas: Array(11).fill(placa) }).aprovar).toBe(false);
  });

  it("valida o formato que o agente devolve", () => {
    expect(SaidaFoto.safeParse(boa).success).toBe(true);
    expect(SaidaFoto.safeParse({ ...boa, placas: [{ x: 2, y: 0, largura: 0.1, altura: 0.1 }] }).success).toBe(false);
    expect(SaidaFoto.safeParse({ relevante: true }).success).toBe(false);
  });
});

describe("pixelizar placas", () => {
  async function imagem() {
    // 400x300: metade esquerda branca, metade direita preta, com uma "placa" listrada no meio.
    const listras = await sharp({ create: { width: 100, height: 40, channels: 3, background: "#ffffff" } })
      .composite(Array.from({ length: 10 }, (_, i) => ({ input: { create: { width: 5, height: 40, channels: 3 as const, background: "#000000" } }, left: i * 10, top: 0 })))
      .png()
      .toBuffer();
    return sharp({ create: { width: 400, height: 300, channels: 3, background: "#cccccc" } })
      .composite([{ input: listras, left: 150, top: 130 }])
      .jpeg({ quality: 95 })
      .toBuffer();
  }

  it("a região da placa deixa de ter as listras (alto contraste vira mosaico) e o resto da imagem não muda", async () => {
    const original = await imagem();
    const placa = { x: 150 / 400, y: 130 / 300, largura: 100 / 400, altura: 40 / 300 };
    const saida = await pixelizarPlacas(original, [placa]);

    // Mede o contraste médio entre pixels vizinhos numa região em tons de cinza.
    const variacao = async (buf: Buffer, left: number, top: number, w: number, h: number) => {
      const data = await sharp(buf).extract({ left, top, width: w, height: h }).greyscale().raw().toBuffer();
      let soma = 0;
      for (let i = 1; i < data.length; i++) soma += Math.abs(data[i] - data[i - 1]);
      return soma / data.length;
    };
    expect(await variacao(original, 150, 130, 100, 40)).toBeGreaterThan(40); // listras: muito contraste
    expect(await variacao(saida, 150, 130, 100, 40)).toBeLessThan(20); // mosaico: quase liso
    // Canto longe da placa: igual (dentro do erro do JPEG).
    const a = await sharp(original).extract({ left: 0, top: 0, width: 60, height: 60 }).raw().toBuffer();
    const b = await sharp(saida).extract({ left: 0, top: 0, width: 60, height: 60 }).raw().toBuffer();
    let dif = 0;
    for (let i = 0; i < a.length; i++) dif += Math.abs(a[i] - b[i]);
    expect(dif / a.length).toBeLessThan(3);
  });

  it("sem placas devolve uma imagem do mesmo tamanho, sem EXIF", async () => {
    const original = await sharp({ create: { width: 64, height: 48, channels: 3, background: "#123456" } }).jpeg().withMetadata({ exif: { IFD0: { Copyright: "x" } } }).toBuffer();
    const saida = await pixelizarPlacas(original, []);
    const meta = await sharp(saida).metadata();
    expect([meta.width, meta.height]).toEqual([64, 48]);
    expect(meta.exif).toBeUndefined();
  });
});

describe("fila de fotos", () => {
  const foto = (id: string): FotoPendente => ({ id, eventoId: `ev-${id}`, tipo: "buraco", titulo: "Buraco na Rua Teste" });

  function repoFalso(lista: FotoPendente[]) {
    const aprovadas: Array<{ id: string; bytes: number }> = [];
    const recusadas: Array<{ id: string; motivo: string }> = [];
    const repo: RepositorioFotos = {
      async pendentes(limite) {
        return lista.slice(0, limite);
      },
      async baixar() {
        return sharp({ create: { width: 40, height: 30, channels: 3, background: "#888" } }).jpeg().toBuffer();
      },
      async aprovar(f, bytes) {
        aprovadas.push({ id: f.id, bytes: bytes.length });
      },
      async recusar(f, motivo) {
        recusadas.push({ id: f.id, motivo });
      },
    };
    return { repo, aprovadas, recusadas };
  }

  it("aprovada: pixeliza e publica; recusada: apaga com motivo", async () => {
    const { repo, aprovadas, recusadas } = repoFalso([foto("a"), foto("b")]);
    const r = await triarFotos({ repo, agente: async (f) => (f.id === "a" ? boa : { ...boa, rosto_visivel: true }) });
    expect(r).toEqual({ aprovadas: 1, recusadas: 1, erros: 0 });
    expect(aprovadas.map((x) => x.id)).toEqual(["a"]);
    expect(recusadas[0].id).toBe("b");
    expect(recusadas[0].motivo).toMatch(/rosto/i);
  });

  it("agente falhando deixa a foto pendente (não aprova, não recusa) e segue para a próxima", async () => {
    const { repo, aprovadas, recusadas } = repoFalso([foto("a"), foto("b")]);
    const r = await triarFotos({
      repo,
      agente: async (f) => {
        if (f.id === "a") throw new Error("PiAgent passou de 20000 ms");
        return boa;
      },
    });
    expect(r).toEqual({ aprovadas: 1, recusadas: 0, erros: 1 });
    expect(aprovadas.map((x) => x.id)).toEqual(["b"]);
    expect(recusadas).toEqual([]);
  });
});
