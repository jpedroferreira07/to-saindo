/** Foto que o aparelho envia depois de desfocar rostos e tirar o EXIF. O servidor confere o arquivo, não confia no cabeçalho. */
export const LIMITE_FOTO_BYTES = 1_500_000;

/** JPEG de verdade: começa com FF D8 FF. Tipo declarado não vale (um SVG ou HTML poderia vir como "image/jpeg"). */
export function ehJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/** Motivo para recusar, escrito para a pessoa, ou null se a foto pode seguir. */
export function validarFotoRecebida(bytes: Uint8Array, tipoDeclarado: string | null): string | null {
  if (bytes.length === 0) return "A foto veio vazia.";
  if (bytes.length > LIMITE_FOTO_BYTES) return "A foto é grande demais. Tire outra ou deixe o app reduzir.";
  if (tipoDeclarado !== "image/jpeg" || !ehJpeg(bytes)) return "Envie a foto em JPEG.";
  return null;
}
