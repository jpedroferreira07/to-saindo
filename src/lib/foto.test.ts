import { describe, expect, it } from "vitest";
import { blocoDoPixelado, dimensoesReduzidas, expandirCaixa, normalizadaParaPixels } from "./caixas";
import { ehJpeg, LIMITE_FOTO_BYTES, validarFotoRecebida } from "./servidor/foto";

describe("geometria das caixas de desfoque", () => {
  it("expande a caixa com margem e não sai da imagem", () => {
    expect(expandirCaixa({ x: 100, y: 100, largura: 100, altura: 100 }, 0.2, 1000, 1000)).toEqual({ x: 80, y: 80, largura: 140, altura: 140 });
    expect(expandirCaixa({ x: 5, y: 5, largura: 100, altura: 100 }, 0.5, 120, 120)).toEqual({ x: 0, y: 0, largura: 120, altura: 120 });
  });

  it("caixa vazia ou fora da imagem vira null", () => {
    expect(expandirCaixa({ x: 0, y: 0, largura: 0, altura: 10 }, 0.2, 100, 100)).toBeNull();
    expect(expandirCaixa({ x: 500, y: 500, largura: 10, altura: 10 }, 0.2, 100, 100)).toBeNull();
  });

  it("converte caixa normalizada (0 a 1) em pixels, limitando ao que cabe", () => {
    expect(normalizadaParaPixels({ x: 0.5, y: 0.25, largura: 0.25, altura: 0.5 }, 200, 100)).toEqual({ x: 100, y: 25, largura: 50, altura: 50 });
    expect(normalizadaParaPixels({ x: 0.9, y: 0.9, largura: 0.5, altura: 0.5 }, 100, 100)).toEqual({ x: 90, y: 90, largura: 10, altura: 10 });
    expect(normalizadaParaPixels({ x: Number.NaN, y: 0, largura: 0.1, altura: 0.1 }, 100, 100)).toBeNull();
  });

  it("reduz mantendo a proporção e nunca amplia", () => {
    expect(dimensoesReduzidas(4000, 3000, 1280)).toEqual({ largura: 1280, altura: 960 });
    expect(dimensoesReduzidas(3000, 4000, 1280)).toEqual({ largura: 960, altura: 1280 });
    expect(dimensoesReduzidas(800, 600, 1280)).toEqual({ largura: 800, altura: 600 });
  });

  it("o bloco do pixelado é grande o bastante para não dar para ler, e nunca menor que 6 px", () => {
    expect(blocoDoPixelado({ x: 0, y: 0, largura: 160, altura: 160 })).toBe(20);
    expect(blocoDoPixelado({ x: 0, y: 0, largura: 20, altura: 20 })).toBe(6);
  });
});

describe("foto recebida pelo servidor", () => {
  const jpeg = (n = 100) => {
    const b = new Uint8Array(n);
    b.set([0xff, 0xd8, 0xff, 0xe0], 0);
    return b;
  };

  it("só aceita JPEG de verdade (assinatura dos primeiros bytes), não o que diz o cabeçalho", () => {
    expect(ehJpeg(jpeg())).toBe(true);
    expect(ehJpeg(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe(false); // PNG
    expect(ehJpeg(new Uint8Array([0x3c, 0x73, 0x76, 0x67]))).toBe(false); // "<svg"
    expect(ehJpeg(new Uint8Array(2))).toBe(false);
  });

  it("recusa arquivo grande demais, vazio ou que não é JPEG, com motivo legível", () => {
    expect(validarFotoRecebida(jpeg(), "image/jpeg")).toBeNull();
    expect(validarFotoRecebida(new Uint8Array(0), "image/jpeg")).toMatch(/vazi/i);
    expect(validarFotoRecebida(jpeg(LIMITE_FOTO_BYTES + 1), "image/jpeg")).toMatch(/grande/i);
    expect(validarFotoRecebida(jpeg(), "image/png")).toMatch(/JPEG/);
    expect(validarFotoRecebida(new Uint8Array(200), "image/jpeg")).toMatch(/JPEG/);
  });
});
