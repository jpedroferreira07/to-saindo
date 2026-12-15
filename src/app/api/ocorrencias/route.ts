import { NextResponse } from "next/server";
import { z } from "zod";
import { clienteLeitura } from "@/lib/servidor/supabase";
import { LISTA_TIPOS, type EventoTipo } from "@/lib/tipos";

/** GET /api/ocorrencias?bairro=&tipos=a,b — ocorrências ativas, mais novas primeiro (docs/PLANO-APP.md, seção 9). */
const LIMITE = 300;
const COLUNAS =
  "id,tipo,categoria,titulo,descricao,lat,lng,bairro,municipio,inicio,expira_em,fonte,url,origem,confianca,severidade,confirmacoes,exemplo";

/** Foto aprovada do reporte (migração 20261215120000). Se a coluna ainda não existe no banco, a lista segue sem ela. */
const COLUNAS_COM_FOTO = `${COLUNAS},foto_url`;

const esquemaFiltros = z.object({
  bairro: z.string().trim().min(2).max(80).optional(),
  tipos: z
    .string()
    .max(300)
    .transform((s) => s.split(",").map((t) => t.trim()).filter(Boolean))
    .pipe(z.array(z.enum(LISTA_TIPOS as [EventoTipo, ...EventoTipo[]])).max(LISTA_TIPOS.length))
    .optional(),
});

export async function GET(request: Request) {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  const filtros = esquemaFiltros.safeParse(params);
  if (!filtros.success) {
    return NextResponse.json({ erro: "Filtro inválido. Use bairro=<nome> e tipos=<tipo1,tipo2>." }, { status: 400 });
  }

  try {
    // O RLS já devolve só o que não expirou; o filtro abaixo repete a regra para não depender só dele.
    const consultar = (colunas: string) => {
      let consulta = clienteLeitura()
        .from("events")
        .select(colunas)
        .gt("expira_em", new Date().toISOString())
        .order("inicio", { ascending: false })
        .limit(LIMITE);
      if (filtros.data.bairro) consulta = consulta.ilike("bairro", filtros.data.bairro.replace(/[%_]/g, ""));
      if (filtros.data.tipos?.length) consulta = consulta.in("tipo", filtros.data.tipos);
      return consulta;
    };
    let { data, error } = await consultar(COLUNAS_COM_FOTO);
    if (error && /foto_url/.test(error.message)) ({ data, error } = await consultar(COLUNAS));
    if (error) throw new Error(error.message);
    return NextResponse.json(data ?? [], { headers: { "Cache-Control": "no-store" } });
  } catch (erro) {
    console.error("[api/ocorrencias]", erro);
    return NextResponse.json({ erro: "Não foi possível carregar as ocorrências agora." }, { status: 502 });
  }
}
