import { NextResponse } from "next/server";
import { dentroDoLimite, ipDe } from "@/lib/servidor/limite-taxa";
import { enderecoDoPonto } from "@/lib/servidor/nominatim";
import { esquemaReporte, processarReporte, repositorioSupabase, type EnderecoConfiavel } from "@/lib/servidor/reportes";
import { clienteServico } from "@/lib/servidor/supabase";

/** POST /api/reportes — recebe um reporte, aplica as regras e publica (docs/PLANO-APP.md, seções 7.1 e 9). */
const TEMPO_RUA_MS = 2500;

/** A rua do título vem do servidor (OpenStreetMap), nunca do que o aparelho mandou. Sem resposta a tempo, o título fica só com o tipo. */
async function ruaDoPonto(lat: number, lng: number): Promise<EnderecoConfiavel | null> {
  try {
    return await Promise.race([enderecoDoPonto(lat, lng), new Promise<null>((r) => setTimeout(() => r(null), TEMPO_RUA_MS))]);
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const ip = ipDe(request);
  // Freio de rajada por IP (o limite de 5 em 10 min fica no banco, em processarReporte).
  if (!dentroDoLimite(`reportes:${ip}`, 20, 60_000)) {
    return NextResponse.json({ erro: "Muitas tentativas seguidas. Tente de novo em instantes." }, { status: 429 });
  }

  let corpo: unknown;
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ erro: "Corpo inválido: envie um JSON." }, { status: 400 });
  }
  const entrada = esquemaReporte.safeParse(corpo);
  if (!entrada.success) {
    return NextResponse.json({ erro: "Reporte inválido: confira o texto (5 a 280 caracteres), o tipo e o ponto no mapa." }, { status: 400 });
  }

  try {
    const endereco = await ruaDoPonto(entrada.data.lat, entrada.data.lng);
    const r = await processarReporte(repositorioSupabase(clienteServico()), entrada.data, { ip, endereco });
    return NextResponse.json(r.corpo, { status: r.status, headers: { "Cache-Control": "no-store" } });
  } catch (erro) {
    console.error("[api/reportes]", erro);
    return NextResponse.json({ erro: "Não foi possível registrar o reporte agora." }, { status: 502 });
  }
}
