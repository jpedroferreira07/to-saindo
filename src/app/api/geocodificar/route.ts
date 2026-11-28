import { NextResponse } from "next/server";
import { z } from "zod";
import { dentroDoLimite, ipDe } from "@/lib/servidor/limite-taxa";
import { buscarEndereco } from "@/lib/servidor/nominatim";

/** GET /api/geocodificar?q= — endereços e lugares dentro do Rio (docs/PLANO-APP.md, seção 9). */
const esquema = z.object({ q: z.string().trim().min(2).max(120) });

export async function GET(request: Request) {
  const entrada = esquema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!entrada.success) return NextResponse.json({ erro: "Informe de 2 a 120 caracteres em q." }, { status: 400 });
  if (!dentroDoLimite(`geo:${ipDe(request)}`, 30, 60_000)) {
    return NextResponse.json({ erro: "Muitas buscas seguidas. Tente de novo em instantes." }, { status: 429 });
  }
  try {
    const lugares = await buscarEndereco(entrada.data.q);
    return NextResponse.json(lugares, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (erro) {
    console.error("[api/geocodificar]", erro);
    return NextResponse.json({ erro: "A busca de endereços está fora do ar agora." }, { status: 502 });
  }
}
