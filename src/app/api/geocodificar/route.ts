import { NextResponse } from "next/server";
import { z } from "zod";
import { dentroDoLimite, ipDe } from "@/lib/servidor/limite-taxa";
import { buscarComFallback } from "@/lib/servidor/busca-lugares";
import { enderecoDoPonto } from "@/lib/servidor/nominatim";

/**
 * GET /api/geocodificar — endereços e lugares dentro do estado do Rio (docs/PLANO-APP.md, seção 9).
 *  ?q=texto        busca por texto, enquanto a pessoa digita: Photon primeiro, lista de ruas do estado como plano B
 *                  (o Nominatim público proíbe autocomplete e fica só na busca reversa)
 *  ?lat=&lng=      busca reversa: rua e bairro do ponto (objeto, ou null fora do estado)
 */
const esquemaTexto = z.object({ q: z.string().trim().min(2).max(120) });
const esquemaPonto = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) });

export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const reverso = "lat" in params || "lng" in params;

  if (!dentroDoLimite(`geo:${ipDe(request)}`, 90, 60_000)) {
    return NextResponse.json({ erro: "Muitas buscas seguidas. Tente de novo em instantes." }, { status: 429 });
  }

  if (reverso) {
    const ponto = esquemaPonto.safeParse(params);
    if (!ponto.success) return NextResponse.json({ erro: "Informe lat e lng válidos." }, { status: 400 });
    try {
      const endereco = await enderecoDoPonto(ponto.data.lat, ponto.data.lng);
      return NextResponse.json(endereco, { headers: { "Cache-Control": "private, max-age=300" } });
    } catch (erro) {
      console.error("[api/geocodificar:reverso]", erro);
      return NextResponse.json({ erro: "A busca de endereços está fora do ar agora." }, { status: 502 });
    }
  }

  const entrada = esquemaTexto.safeParse(params);
  if (!entrada.success) return NextResponse.json({ erro: "Informe de 2 a 120 caracteres em q." }, { status: 400 });
  try {
    const lugares = await buscarComFallback(entrada.data.q);
    return NextResponse.json(lugares, { headers: { "Cache-Control": "private, max-age=300" } });
  } catch (erro) {
    console.error("[api/geocodificar]", erro);
    return NextResponse.json({ erro: "A busca de endereços está fora do ar agora." }, { status: 502 });
  }
}
