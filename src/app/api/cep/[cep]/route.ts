import { NextResponse } from "next/server";
import { z } from "zod";
import { resolverBairro } from "@/lib/bairros";
import { CAPITAL, municipioPorNome } from "@/lib/municipios";
import { dentroDoLimite, ipDe } from "@/lib/servidor/limite-taxa";
import { buscarEndereco } from "@/lib/servidor/nominatim";

/**
 * GET /api/cep/:cep — consulta o ViaCEP e devolve o endereço com coordenada aproximada da rua.
 * O app atende o estado do Rio de Janeiro: CEP de outro estado (ou de cidade que não é do RJ) volta 422 com a explicação.
 */
const esquemaCep = z.string().regex(/^\d{8}$/, "O CEP tem 8 números.");
const esquemaViaCep = z.union([
  z.object({ erro: z.union([z.boolean(), z.string()]) }),
  z.object({
    logradouro: z.string(),
    bairro: z.string(),
    localidade: z.string(),
    uf: z.string(),
  }),
]);

export async function GET(request: Request, contexto: { params: Promise<{ cep: string }> }) {
  const { cep: bruto } = await contexto.params;
  const cep = esquemaCep.safeParse(bruto.replace(/\D/g, ""));
  if (!cep.success) return NextResponse.json({ erro: "O CEP tem 8 números." }, { status: 400 });
  if (!dentroDoLimite(`cep:${ipDe(request)}`, 20, 60_000)) {
    return NextResponse.json({ erro: "Muitas consultas seguidas. Tente de novo em instantes." }, { status: 429 });
  }

  let viacep: z.infer<typeof esquemaViaCep>;
  try {
    const r = await fetch(`https://viacep.com.br/ws/${cep.data}/json/`, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!r.ok) throw new Error(`ViaCEP respondeu HTTP ${r.status}`);
    viacep = esquemaViaCep.parse(await r.json());
  } catch (erro) {
    console.error("[api/cep]", erro);
    return NextResponse.json({ erro: "Não consegui consultar o CEP agora. Tente de novo." }, { status: 502 });
  }
  if ("erro" in viacep) return NextResponse.json({ erro: "CEP não encontrado." }, { status: 404 });
  const municipio = viacep.uf === "RJ" ? municipioPorNome(viacep.localidade) : null;
  if (!municipio) {
    return NextResponse.json({ erro: "O Tô saindo atende só o estado do Rio de Janeiro." }, { status: 422 });
  }

  const logradouro = viacep.logradouro.trim();
  const bairro = viacep.bairro.trim();
  let lat: number | null = null;
  let lng: number | null = null;
  let aproximado = false;
  try {
    const achados = logradouro ? await buscarEndereco(`${logradouro}, ${bairro}, ${municipio.nome}`, 1) : [];
    if (achados[0]) [lat, lng] = [achados[0].lat, achados[0].lng];
  } catch (erro) {
    console.error("[api/cep] geocodificação", erro);
  }
  if (lat === null || lng === null) {
    // CEP genérico da cidade ou rua que o OpenStreetMap não conhece: usa o centro do bairro (na capital) ou da cidade, avisando que é aproximado.
    const centro = municipio.ibge === CAPITAL.ibge ? resolverBairro(bairro) : municipio;
    if (!centro) return NextResponse.json({ erro: "Não consegui localizar esse CEP no mapa." }, { status: 422 });
    [lat, lng, aproximado] = [centro.lat, centro.lng, true];
  }
  return NextResponse.json({
    cep: cep.data,
    logradouro,
    bairro,
    cidade: municipio.nome,
    lat,
    lng,
    aproximado,
  });
}
