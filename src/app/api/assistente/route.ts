import { NextResponse } from "next/server";
import { z } from "zod";
import { dentroDoLimite, ipDe } from "@/lib/servidor/limite-taxa";
import { clienteServico } from "@/lib/servidor/supabase";

/**
 * Aba Assistente ligada ao PiAgent (que roda no worker, fora da Vercel).
 * POST { pergunta } → grava na fila e devolve { id }.
 * GET ?id= → { status: "pendente" | "respondida" | "erro", resposta }.
 */
const esquemaPergunta = z.object({ pergunta: z.string().trim().min(2).max(300) });
const esquemaId = z.object({ id: z.string().uuid() });

export async function POST(request: Request) {
  if (!dentroDoLimite(`assistente:${ipDe(request)}`, 12, 60_000)) {
    return NextResponse.json({ erro: "Muitas perguntas seguidas. Espere um pouco." }, { status: 429 });
  }
  let corpo: unknown;
  try {
    corpo = await request.json();
  } catch {
    return NextResponse.json({ erro: "Corpo inválido." }, { status: 400 });
  }
  const entrada = esquemaPergunta.safeParse(corpo);
  if (!entrada.success) return NextResponse.json({ erro: "Escreva uma pergunta de 2 a 300 caracteres." }, { status: 400 });
  try {
    const { data, error } = await clienteServico()
      .from("assistant_questions")
      .insert({ pergunta: entrada.data.pergunta })
      .select("id")
      .single();
    if (error || !data) throw new Error(error?.message ?? "sem id");
    return NextResponse.json({ id: data.id }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (erro) {
    console.error("[api/assistente POST]", erro);
    return NextResponse.json({ erro: "O assistente está fora do ar agora." }, { status: 502 });
  }
}

export async function GET(request: Request) {
  if (!dentroDoLimite(`assistente-ler:${ipDe(request)}`, 120, 60_000)) {
    return NextResponse.json({ erro: "Muitas consultas seguidas." }, { status: 429 });
  }
  const entrada = esquemaId.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!entrada.success) return NextResponse.json({ erro: "id inválido." }, { status: 400 });
  try {
    const { data, error } = await clienteServico()
      .from("assistant_questions")
      .select("status,resposta")
      .eq("id", entrada.data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return NextResponse.json({ erro: "Pergunta não encontrada." }, { status: 404 });
    return NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
  } catch (erro) {
    console.error("[api/assistente GET]", erro);
    return NextResponse.json({ erro: "O assistente está fora do ar agora." }, { status: 502 });
  }
}
