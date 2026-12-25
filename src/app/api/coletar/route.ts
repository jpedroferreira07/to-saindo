import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { coletarAlertaRio } from "@/lib/coletores/alertario";
import { coletarCemaden } from "@/lib/coletores/cemaden";
import { coletarCemadenRj } from "@/lib/coletores/cemaden-rj";
import type { Coleta } from "@/lib/coletores/comum";
import { coletarInterdicoes } from "@/lib/coletores/cor";
import { coletarFogoCruzado } from "@/lib/coletores/fogocruzado";
import { coletarInmet } from "@/lib/coletores/inmet";
import { coletarNoticias } from "@/lib/coletores/noticias";
import { clienteServico } from "@/lib/servidor/supabase";

/**
 * POST /api/coletar (cabeçalho `x-segredo`) ou GET com `Authorization: Bearer <segredo>` (formato do Vercel Cron).
 * Busca as fontes e grava em `events` sem duplicar (`fonte` + `id_externo`). Uma fonte fora do ar não derruba as outras.
 */
export const maxDuration = 60;

function autorizado(request: Request): boolean {
  const segredo = process.env.COLETAR_SEGREDO;
  if (!segredo || segredo.length < 24) return false;
  const bearer = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const enviado = request.headers.get("x-segredo") ?? bearer ?? "";
  const a = Buffer.from(enviado);
  const b = Buffer.from(segredo);
  return a.length === b.length && timingSafeEqual(a, b);
}

interface ResultadoFonte {
  fonte: string;
  inseridos: number;
  ignorados: number;
  erro?: string;
  /** Falhas parciais: o que foi coletado foi gravado, mas alguma fonte interna não respondeu. */
  avisos?: string[];
}

/** Tira do mapa o que a fonte diz que acabou. Falha aqui não perde a coleta: a linha vence sozinha pela validade. */
async function encerrar({ fonte, encerrados }: Coleta): Promise<string[]> {
  if (!encerrados?.length) return [];
  const agora = new Date().toISOString();
  const { error } = await clienteServico().from("events").update({ expira_em: agora }).eq("fonte", fonte).in("id_externo", encerrados).gt("expira_em", agora);
  if (!error) return [];
  console.error(`[api/coletar] ${fonte}: encerrar:`, error.message);
  return [`${fonte}: não foi possível encerrar avisos antigos (${error.message})`];
}

async function gravar(lida: Coleta): Promise<ResultadoFonte> {
  const falhas = await encerrar(lida);
  const coleta: Coleta = falhas.length ? { ...lida, avisos: [...(lida.avisos ?? []), ...falhas] } : lida;
  if (coleta.linhas.length === 0) return { fonte: coleta.fonte, inseridos: 0, ignorados: coleta.descartadas, avisos: coleta.avisos };
  const { error, count } = await clienteServico()
    .from("events")
    .upsert(coleta.linhas, { onConflict: "fonte,id_externo", count: "exact" });
  if (error) throw new Error(`${coleta.fonte}: ${error.message}`);
  return { fonte: coleta.fonte, inseridos: count ?? coleta.linhas.length, ignorados: coleta.descartadas, avisos: coleta.avisos };
}

async function coletar(request: Request) {
  if (!autorizado(request)) return NextResponse.json({ erro: "Não autorizado." }, { status: 401 });

  const agora = new Date();
  const email = process.env.FOGO_CRUZADO_EMAIL;
  const senha = process.env.FOGO_CRUZADO_PASSWORD;
  const tarefas: { fonte: string; rodar: () => Promise<Coleta> }[] = [
    { fonte: "Alerta Rio", rodar: () => coletarAlertaRio(agora) },
    { fonte: "Fogo Cruzado", rodar: () => coletarFogoCruzado(agora, email && senha ? { email, senha } : null) },
    { fonte: "Cemaden", rodar: () => coletarCemaden(agora) },
    { fonte: "INMET", rodar: () => coletarInmet(agora) },
    { fonte: "Cemaden-RJ", rodar: () => coletarCemadenRj(agora) },
    { fonte: "COR Rio", rodar: () => coletarInterdicoes(agora) },
    { fonte: "Notícias", rodar: () => coletarNoticias(agora) },
  ];

  const resultados = await Promise.all(
    tarefas.map(async ({ fonte, rodar }): Promise<ResultadoFonte> => {
      try {
        return await gravar(await rodar());
      } catch (erro) {
        const mensagem = erro instanceof Error ? erro.message : String(erro);
        console.error(`[api/coletar] ${fonte}:`, mensagem);
        return { fonte, inseridos: 0, ignorados: 0, erro: mensagem };
      }
    }),
  );

  const total = resultados.reduce((s, r) => s + r.inseridos, 0);
  const falhas = resultados.filter((r) => r.erro).length;
  return NextResponse.json(
    { inseridos: total, ignorados: resultados.reduce((s, r) => s + r.ignorados, 0), erros: falhas, fontes: resultados },
    { status: falhas === tarefas.length ? 502 : 200, headers: { "Cache-Control": "no-store" } },
  );
}

export const GET = coletar;
export const POST = coletar;
