import { NextResponse } from "next/server";
import { dentroDoLimite, ipDe } from "@/lib/servidor/limite-taxa";
import { clienteServico } from "@/lib/servidor/supabase";

/**
 * DELETE /api/conta (Authorization: Bearer <token da sessão>) — apaga a conta de quem pediu.
 * O servidor confere o token no Supabase Auth e só então remove o usuário. Perfil, rotas, inscrições de push
 * e recomendações somem junto (chaves estrangeiras com on delete cascade).
 */
export async function DELETE(request: Request) {
  if (!dentroDoLimite(`conta:${ipDe(request)}`, 5, 60_000)) {
    return NextResponse.json({ erro: "Muitas tentativas. Tente de novo em instantes." }, { status: 429 });
  }
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!token || token.length > 4000) return NextResponse.json({ erro: "Entre na conta para apagá-la." }, { status: 401 });

  try {
    const admin = clienteServico();
    const { data, error } = await admin.auth.getUser(token);
    if (error || !data.user) return NextResponse.json({ erro: "Sessão inválida. Entre de novo." }, { status: 401 });
    const apagar = await admin.auth.admin.deleteUser(data.user.id);
    if (apagar.error) throw new Error(apagar.error.message);
    return new NextResponse(null, { status: 204 });
  } catch (erro) {
    console.error("[api/conta]", erro);
    return NextResponse.json({ erro: "Não foi possível apagar a conta agora." }, { status: 502 });
  }
}
