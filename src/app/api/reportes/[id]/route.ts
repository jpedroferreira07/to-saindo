import { NextResponse } from "next/server";
import { dentroDoLimite, ipDe } from "@/lib/servidor/limite-taxa";
import { consultarReporte, repositorioSupabase } from "@/lib/servidor/reportes";
import { clienteServico } from "@/lib/servidor/supabase";

/**
 * GET /api/reportes/:id — status de um reporte pelo protocolo (o id do registro, um UUID aleatório que só o aparelho
 * que enviou conhece). Devolve só o status, o motivo da recusa e a ocorrência pública: nunca o texto bruto, o aparelho
 * ou o IP. Só aceita UUID: qualquer outra coisa nem chega ao banco.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return NextResponse.json({ erro: "Protocolo inválido." }, { status: 400 });
  // Freio contra varredura de protocolos (a lista de "Meus reportes" consulta poucos por vez).
  if (!dentroDoLimite(`reportes-status:${ipDe(request)}`, 60, 60_000)) {
    return NextResponse.json({ erro: "Muitas consultas seguidas. Tente de novo em instantes." }, { status: 429 });
  }
  try {
    const r = await consultarReporte(repositorioSupabase(clienteServico()), id);
    if (!r) return NextResponse.json({ erro: "Reporte não encontrado." }, { status: 404 });
    return NextResponse.json(r, { headers: { "Cache-Control": "no-store" } });
  } catch (erro) {
    console.error("[api/reportes/:id]", erro);
    return NextResponse.json({ erro: "Não foi possível consultar agora." }, { status: 502 });
  }
}
