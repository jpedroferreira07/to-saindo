import { NextResponse } from "next/server";
import { dentroDoLimite, ipDe } from "@/lib/servidor/limite-taxa";
import { LIMITE_FOTO_BYTES, validarFotoRecebida } from "@/lib/servidor/foto";
import { hashear } from "@/lib/servidor/reportes";
import { clienteServico } from "@/lib/servidor/supabase";

/**
 * POST /api/reportes/:id/foto — recebe a foto do reporte (JPEG) que o aparelho já desfocou (rostos) e limpou (EXIF/GPS).
 * Quem manda é quem criou o reporte: o id é um UUID aleatório e o aparelho precisa mandar o mesmo código que criou o reporte
 * (X-Dispositivo, comparado pelo hash). A foto vai para um bucket PRIVADO; só o worker, depois da conferência, publica.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ erro: "Protocolo inválido." }, { status: 400 });
  if (!dentroDoLimite(`foto:${ipDe(request)}`, 10, 60_000)) {
    return NextResponse.json({ erro: "Muitas fotos seguidas. Tente de novo em instantes." }, { status: 429 });
  }
  const dispositivo = request.headers.get("x-dispositivo")?.trim() ?? "";
  if (dispositivo.length < 8 || dispositivo.length > 64) return NextResponse.json({ erro: "Aparelho não identificado." }, { status: 400 });

  // Confere o tamanho antes de ler o corpo inteiro.
  const declarado = Number(request.headers.get("content-length") ?? 0);
  if (declarado > LIMITE_FOTO_BYTES) return NextResponse.json({ erro: "A foto é grande demais." }, { status: 413 });
  const bytes = new Uint8Array(await request.arrayBuffer());
  const problema = validarFotoRecebida(bytes, request.headers.get("content-type")?.split(";")[0].trim() ?? null);
  if (problema) return NextResponse.json({ erro: problema }, { status: 400 });

  try {
    const db = clienteServico();
    const { data: reporte, error } = await db.from("reports").select("id,dispositivo_hash,status,foto_status").eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    // Mesma resposta para "não existe" e "não é seu": não revela quais protocolos existem.
    if (!reporte || reporte.dispositivo_hash !== hashear(dispositivo)) return NextResponse.json({ erro: "Reporte não encontrado." }, { status: 404 });
    if (reporte.status === "recusado") return NextResponse.json({ erro: "Este reporte não foi publicado, então não recebe foto." }, { status: 409 });
    if (reporte.foto_status) return NextResponse.json({ erro: "Este reporte já tem uma foto." }, { status: 409 });

    const subida = await db.storage.from("reportes-fotos-pendentes").upload(`${id}.jpg`, bytes, { contentType: "image/jpeg", upsert: false });
    if (subida.error) throw new Error(subida.error.message);
    const { error: erroStatus } = await db.from("reports").update({ foto_status: "pendente" }).eq("id", id);
    if (erroStatus) throw new Error(erroStatus.message);
    return NextResponse.json({ ok: true }, { status: 202 });
  } catch (erro) {
    console.error("[api/reportes/:id/foto]", erro);
    return NextResponse.json({ erro: "Não foi possível guardar a foto agora." }, { status: 502 });
  }
}
