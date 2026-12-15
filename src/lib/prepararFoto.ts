import { blocoDoPixelado, dimensoesReduzidas, expandirCaixa, type Caixa } from "./caixas";

/**
 * Prepara a foto do reporte NO APARELHO, antes de qualquer envio:
 *  1. decodifica respeitando a orientação do EXIF e reduz (lado maior 1280 px);
 *  2. acha os rostos (FaceDetector do navegador; senão MediaPipe, que roda local) e pixeliza cada um;
 *  3. regrava como JPEG novo: o canvas não carrega EXIF nem GPS do original.
 * Só o resultado sai do aparelho. Se não der para achar rostos com segurança, lança ErroFoto: sem detector, sem foto.
 */
export const LADO_MAXIMO_PX = 1280;
const QUALIDADE_JPEG = 0.8;
const MARGEM_ROSTO = 0.35;
const LIMITE_ARQUIVO_BYTES = 20_000_000;

export class ErroFoto extends Error {
  constructor(
    message: string,
    readonly motivo: "arquivo" | "decodificar" | "sem-detector" | "detector",
  ) {
    super(message);
    this.name = "ErroFoto";
  }
}

export interface FotoPronta {
  blob: Blob;
  /** Quantos rostos foram pixelados. */
  rostos: number;
  largura: number;
  altura: number;
}

interface DetectorNativo {
  detect(imagem: ImageBitmap): Promise<Array<{ boundingBox: DOMRectReadOnly }>>;
}
declare global {
  interface Window {
    FaceDetector?: new (opcoes?: { fastMode?: boolean; maxDetectedFaces?: number }) => DetectorNativo;
  }
}

const WASM_MEDIAPIPE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm";
const MODELO_ROSTO = "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";

/** Acha rostos (caixas em pixels do canvas). Lança ErroFoto("sem-detector") quando nenhum dos dois métodos funciona. */
async function acharRostos(canvas: HTMLCanvasElement): Promise<Caixa[]> {
  if (typeof window.FaceDetector === "function") {
    try {
      const bmp = await createImageBitmap(canvas);
      const achados = await new window.FaceDetector({ fastMode: false, maxDetectedFaces: 20 }).detect(bmp);
      bmp.close();
      return achados.map((f) => ({ x: f.boundingBox.x, y: f.boundingBox.y, largura: f.boundingBox.width, altura: f.boundingBox.height }));
    } catch {
      // cai para o MediaPipe
    }
  }
  try {
    const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
    const arquivos = await FilesetResolver.forVisionTasks(WASM_MEDIAPIPE);
    const detector = await FaceDetector.createFromOptions(arquivos, {
      baseOptions: { modelAssetPath: MODELO_ROSTO },
      runningMode: "IMAGE",
      minDetectionConfidence: 0.3, // sensível de propósito: desfocar a mais é melhor que deixar um rosto
    });
    const r = detector.detect(canvas);
    detector.close();
    return r.detections.flatMap((d) => (d.boundingBox ? [{ x: d.boundingBox.originX, y: d.boundingBox.originY, largura: d.boundingBox.width, altura: d.boundingBox.height }] : []));
  } catch {
    throw new ErroFoto("Este aparelho não conseguiu procurar rostos na foto, então ela não pode ser enviada.", "sem-detector");
  }
}

/** Pixeliza a região: reduz a um mosaico de blocos grandes e amplia sem suavizar. */
export function pixelizar(ctx: CanvasRenderingContext2D, c: Caixa): void {
  const bloco = blocoDoPixelado(c);
  const pequena = document.createElement("canvas");
  pequena.width = Math.max(1, Math.round(c.largura / bloco));
  pequena.height = Math.max(1, Math.round(c.altura / bloco));
  const p = pequena.getContext("2d");
  if (!p) throw new ErroFoto("O navegador não conseguiu editar a foto.", "decodificar");
  p.drawImage(ctx.canvas, c.x, c.y, c.largura, c.altura, 0, 0, pequena.width, pequena.height);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(pequena, 0, 0, pequena.width, pequena.height, c.x, c.y, c.largura, c.altura);
  ctx.restore();
}

export async function prepararFoto(arquivo: File): Promise<FotoPronta> {
  if (!arquivo.type.startsWith("image/")) throw new ErroFoto("Escolha uma imagem.", "arquivo");
  if (arquivo.size === 0 || arquivo.size > LIMITE_ARQUIVO_BYTES) throw new ErroFoto("A foto é grande demais (máximo 20 MB).", "arquivo");

  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
  } catch {
    throw new ErroFoto("Não deu para abrir essa foto. Tente outra (JPEG ou PNG).", "decodificar");
  }
  const { largura, altura } = dimensoesReduzidas(bmp.width, bmp.height, LADO_MAXIMO_PX);
  const canvas = document.createElement("canvas");
  canvas.width = largura;
  canvas.height = altura;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ErroFoto("O navegador não conseguiu editar a foto.", "decodificar");
  ctx.drawImage(bmp, 0, 0, largura, altura);
  bmp.close();

  const rostos = (await acharRostos(canvas)).flatMap((r) => {
    const caixa = expandirCaixa(r, MARGEM_ROSTO, largura, altura);
    return caixa ? [caixa] : [];
  });
  for (const r of rostos) pixelizar(ctx, r);

  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", QUALIDADE_JPEG));
  if (!blob) throw new ErroFoto("O navegador não conseguiu preparar a foto.", "decodificar");
  return { blob, rostos: rostos.length, largura, altura };
}
