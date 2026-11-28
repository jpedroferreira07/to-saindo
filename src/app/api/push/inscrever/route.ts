import { NextResponse } from "next/server";
import { CorpoRemocaoSchema, InscricaoSchema } from "@/lib/push";
import { dentroDoLimite, ipDe } from "@/lib/servidor/limite-taxa";
import { clienteServico } from "@/lib/servidor/supabase";

/** Aparelhos por conta (celular, notebook...). Mais que isso é abuso. */
const MAX_APARELHOS = 5;

/** Confere o token da sessão no Supabase Auth (como em /api/conta). Devolve o id da pessoa ou uma resposta de erro. */
async function pessoaLogada(request: Request): Promise<{ id: string } | NextResponse> {
  if (!dentroDoLimite(`push:${ipDe(request)}`, 30, 60_000)) {
    return NextResponse.json({ erro: "Muitas tentativas. Tente de novo em instantes." }, { status: 429 });
  }
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!token || token.length > 4000) return NextResponse.json({ erro: "Entre na conta para ativar os avisos." }, { status: 401 });
  const { data, error } = await clienteServico().auth.getUser(token);
  if (error || !data.user) return NextResponse.json({ erro: "Sessão inválida. Entre de novo." }, { status: 401 });
  return { id: data.user.id };
}

async function lerJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

/** POST /api/push/inscrever: salva a inscrição de push deste aparelho para a pessoa logada. */
export async function POST(request: Request) {
  try {
    const pessoa = await pessoaLogada(request);
    if (pessoa instanceof NextResponse) return pessoa;
    const corpo = InscricaoSchema.safeParse(await lerJson(request));
    if (!corpo.success) return NextResponse.json({ erro: "Inscrição de push inválida." }, { status: 400 });

    const db = clienteServico();
    const { count, error: erroContagem } = await db
      .from("push_subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("user_id", pessoa.id)
      .neq("endpoint", corpo.data.endpoint);
    if (erroContagem) throw new Error(erroContagem.message);
    if ((count ?? 0) >= MAX_APARELHOS) return NextResponse.json({ erro: `Limite de ${MAX_APARELHOS} aparelhos por conta.` }, { status: 409 });

    // Se o aparelho já estava com outra conta (aparelho compartilhado), passa a ser desta.
    const { error } = await db
      .from("push_subscriptions")
      .upsert({ user_id: pessoa.id, endpoint: corpo.data.endpoint, p256dh: corpo.data.keys.p256dh, auth: corpo.data.keys.auth }, { onConflict: "endpoint" });
    if (error) throw new Error(error.message);
    return new NextResponse(null, { status: 204 });
  } catch (erro) {
    console.error("[api/push/inscrever POST]", erro);
    return NextResponse.json({ erro: "Não foi possível ativar os avisos agora." }, { status: 502 });
  }
}

/** DELETE /api/push/inscrever: remove a inscrição deste aparelho (só a da própria pessoa). */
export async function DELETE(request: Request) {
  try {
    const pessoa = await pessoaLogada(request);
    if (pessoa instanceof NextResponse) return pessoa;
    const corpo = CorpoRemocaoSchema.safeParse(await lerJson(request));
    if (!corpo.success) return NextResponse.json({ erro: "Informe o endpoint da inscrição." }, { status: 400 });
    const { error } = await clienteServico().from("push_subscriptions").delete().eq("user_id", pessoa.id).eq("endpoint", corpo.data.endpoint);
    if (error) throw new Error(error.message);
    return new NextResponse(null, { status: 204 });
  } catch (erro) {
    console.error("[api/push/inscrever DELETE]", erro);
    return NextResponse.json({ erro: "Não foi possível desligar os avisos agora." }, { status: 502 });
  }
}
