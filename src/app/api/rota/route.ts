import { NextResponse } from "next/server";
import { z } from "zod";
import { dentroDoEstado } from "@/lib/municipio-do-ponto";
import { MODOS_ROTA, rotaPelasRuas } from "@/lib/roteamento";
import { dentroDoLimite, ipDe } from "@/lib/servidor/limite-taxa";

/**
 * POST /api/rota — rota pelas ruas entre dois pontos do estado do Rio (docs/PLANO-APP.md, seção 9).
 * Entrada: { origem: [lng,lat], destino: [lng,lat], modo? }. Saída: { geometria, distancia_m, duracao_s, ocorrencias }.
 * `ocorrencias` vai vazio: o app cruza a rota com a lista que já tem na tela (sempre a mais atual).
 */
const ponto = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const esquema = z.object({ origem: ponto, destino: ponto, modo: z.enum(MODOS_ROTA as unknown as [string, ...string[]]).optional() });

export async function POST(request: Request) {
  if (!dentroDoLimite(`rota:${ipDe(request)}`, 30, 60_000)) {
    return NextResponse.json({ erro: "Muitas rotas seguidas. Tente de novo em instantes." }, { status: 429 });
  }
  let corpo: unknown;
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 });
  }
  const entrada = esquema.safeParse(corpo);
  if (!entrada.success) return NextResponse.json({ erro: "Informe origem e destino como [lng, lat]." }, { status: 400 });
  const { origem, destino } = entrada.data;
  if (!dentroDoEstado(origem[1], origem[0]) || !dentroDoEstado(destino[1], destino[0])) {
    return NextResponse.json({ erro: "Origem e destino precisam estar dentro do estado do Rio de Janeiro." }, { status: 400 });
  }
  const modo = (entrada.data.modo ?? "carro") as (typeof MODOS_ROTA)[number];
  try {
    const r = await rotaPelasRuas([origem[1], origem[0]], [destino[1], destino[0]], modo, { chaveOrs: process.env.ORS_API_KEY });
    return NextResponse.json(
      {
        geometria: { type: "LineString", coordinates: r.caminho.map(([lat, lng]) => [lng, lat]) },
        distancia_m: r.distanciaM,
        duracao_s: r.duracaoS,
        ocorrencias: [],
      },
      { headers: { "Cache-Control": "private, max-age=120" } },
    );
  } catch (erro) {
    console.error("[api/rota]", erro);
    return NextResponse.json({ erro: "O serviço de rotas está fora do ar agora." }, { status: 502 });
  }
}
