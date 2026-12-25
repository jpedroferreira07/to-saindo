import { NextResponse } from "next/server";
import { lerCalor, lerEstagio, type SituacaoDaCidade } from "@/lib/cidade";
import { baixarTexto } from "@/lib/coletores/comum";

/**
 * GET /api/cidade — estágio operacional e nível de calor da capital, do Centro de Operações Rio (COR).
 * São os endereços que a própria página do COR usa, sem documentação: podem mudar sem aviso, e aí o campo volta `null`.
 * A resposta fica na borda por 2 min, então o COR recebe poucos pedidos por mais gente que abra o app.
 */
const URL_ESTAGIO = "https://appcor.cor-rio.work/estagio_cidade";
const URL_CALOR = "https://appcor.cor-rio.work/calor_api?formato=texto";
const TEMPO_MS = 8_000;

async function ler<T>(rotulo: string, url: string, converter: (json: unknown) => T | null): Promise<T | null> {
  try {
    const valor = converter(JSON.parse(await baixarTexto(url, { headers: { "User-Agent": "to-saindo/0.1 (situacao da cidade)" } }, TEMPO_MS)));
    if (valor === null) console.error(`[api/cidade] ${rotulo}: resposta fora do formato esperado`);
    return valor;
  } catch (erro) {
    console.error(`[api/cidade] ${rotulo}:`, erro instanceof Error ? erro.message : erro);
    return null;
  }
}

export async function GET() {
  const [estagio, calor] = await Promise.all([ler("estágio", URL_ESTAGIO, lerEstagio), ler("calor", URL_CALOR, lerCalor)]);
  const situacao: SituacaoDaCidade = { estagio, calor };
  // As duas fora do ar também respondem 200 e ficam em cache: sem isso, cada visita tentaria de novo e esperaria o tempo-limite.
  return NextResponse.json(situacao, { headers: { "Cache-Control": "public, max-age=0, s-maxage=120, stale-while-revalidate=300" } });
}
