import { CAPITAL } from "../municipios";
import { z } from "zod";
import { resolverBairro } from "../bairros";
import { expiraEm, filtrarValidas, nomeProprio, type Coleta } from "./comum";

/** API v2 do Instituto Fogo Cruzado (docs/FOGOCRUZADO.md). Login devolve um token que vale 1 h. */
const BASE = "https://api-service.fogocruzado.org.br/api/v2";
const FONTE = "Fogo Cruzado";
const TEMPO_MS = 15_000;
/** Quantos dias para trás buscar. A API não filtra por hora, só por data. */
const JANELA_DIAS = 2;
const MAX_PAGINAS = 5;

/** Só os campos usados. Dados das vítimas (idade, raça, gênero) não são lidos nem guardados. */
const esquemaOcorrencia = z.object({
  id: z.string(),
  date: z.string(),
  latitude: z.union([z.string(), z.number()]),
  longitude: z.union([z.string(), z.number()]),
  neighborhood: z.object({ name: z.string() }).nullable().optional(),
  city: z.object({ name: z.string() }).nullable().optional(),
  contextInfo: z
    .object({
      mainReason: z.object({ name: z.string() }).nullable().optional(),
      clippings: z.array(z.object({ name: z.string() })).optional(),
      massacre: z.boolean().optional(),
    })
    .nullable()
    .optional(),
  policeAction: z.boolean().nullable().optional(),
  victims: z.array(z.object({ situation: z.string().nullable().optional() })).optional(),
});
type Ocorrencia = z.infer<typeof esquemaOcorrencia>;

const esquemaPagina = z.object({
  data: z.array(z.unknown()),
  pageMeta: z.object({ hasNextPage: z.boolean() }).optional(),
});

/**
 * O campo `date` vem com "Z", mas é horário de Brasília (docs/FOGOCRUZADO.md; pendência ainda não
 * confirmada com um caso real). Trocamos o "Z" por -03:00.
 */
export function dataDoFogoCruzado(bruto: string): string | null {
  const semFuso = bruto.replace(/(\.\d+)?Z$/, "");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(semFuso)) return null;
  const t = Date.parse(`${semFuso}-03:00`);
  return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/** 3: chacina, mortos ou tiroteio contínuo; 2: feridos ou ação policial; 1: demais (docs/FOGOCRUZADO.md). */
export function severidadeDe(o: Ocorrencia): 1 | 2 | 3 {
  const situacoes = (o.victims ?? []).map((v) => v.situation ?? "");
  const recortes = (o.contextInfo?.clippings ?? []).map((c) => c.name.toLowerCase());
  if (o.contextInfo?.massacre || situacoes.includes("Dead") || recortes.some((r) => r.includes("contínuo"))) return 3;
  if (situacoes.includes("Wounded") || o.policeAction) return 2;
  return 1;
}

/** Converte a lista da API em linhas de `events`. Só a cidade do Rio; o resto da região metropolitana fica de fora. */
export function lerOcorrencias(brutas: readonly unknown[], agora: Date): Coleta {
  const candidatas: unknown[] = [];
  for (const b of brutas) {
    const r = esquemaOcorrencia.safeParse(b);
    if (!r.success) continue;
    const o = r.data;
    if (o.city?.name !== "Rio de Janeiro") continue;
    const inicio = dataDoFogoCruzado(o.date);
    // A API às vezes manda coordenadas com tabulação em volta.
    const lat = Number(String(o.latitude).trim());
    const lng = Number(String(o.longitude).trim());
    if (!inicio) continue;
    const nomeBruto = o.neighborhood?.name?.trim() || "Rio de Janeiro";
    const bairro = resolverBairro(nomeBruto)?.nome ?? nomeProprio(nomeBruto);
    const motivo = o.contextInfo?.mainReason?.name?.trim();
    candidatas.push({
      tipo: "tiroteio",
      titulo: `Disparos registrados em ${bairro}`.slice(0, 140),
      descricao: motivo && motivo !== "Não identificado" ? `Contexto informado pela fonte: ${motivo}.` : null,
      lat,
      lng,
      bairro,
      municipio: CAPITAL.nome,
      municipio_ibge: CAPITAL.ibge,
      inicio,
      expira_em: expiraEm("tiroteio", inicio),
      fonte: FONTE,
      url: "https://fogocruzado.org.br/",
      origem: "noticia",
      // Dado curado pelo Instituto, não por órgão oficial (docs/FOGOCRUZADO.md).
      confianca: "confirmado",
      severidade: severidadeDe(o),
      id_externo: o.id,
    });
  }
  return filtrarValidas(FONTE, candidatas, agora);
}

interface Credenciais {
  email: string;
  senha: string;
}

async function pedirJson(url: string, init: RequestInit): Promise<unknown> {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(TEMPO_MS), cache: "no-store" });
  if (!r.ok) throw new Error(`Fogo Cruzado respondeu HTTP ${r.status} em ${new URL(url).pathname}`);
  return r.json();
}

async function entrar({ email, senha }: Credenciais): Promise<string> {
  const corpo = await pedirJson(`${BASE}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: senha }),
  });
  const token = z.object({ data: z.object({ accessToken: z.string().min(10) }) }).parse(corpo).data.accessToken;
  return token;
}

/** Ids de estado e cidade são resolvidos pela API a cada coleta, nunca fixados no código (docs/FOGOCRUZADO.md). */
async function idsDoRio(cabecalhos: HeadersInit): Promise<{ estado: string; cidade: string }> {
  const lista = z.object({ data: z.array(z.object({ id: z.string(), name: z.string() })) });
  const estados = lista.parse(await pedirJson(`${BASE}/states`, { headers: cabecalhos })).data;
  const estado = estados.find((e) => e.name.toLowerCase() === "rio de janeiro");
  if (!estado) throw new Error("Fogo Cruzado: estado do Rio de Janeiro não encontrado");
  const cidades = lista.parse(await pedirJson(`${BASE}/cities?stateId=${estado.id}`, { headers: cabecalhos })).data;
  const cidade = cidades.find((c) => c.name === "Rio de Janeiro");
  if (!cidade) throw new Error("Fogo Cruzado: cidade do Rio de Janeiro não encontrada");
  return { estado: estado.id, cidade: cidade.id };
}

export async function coletarFogoCruzado(agora: Date, credenciais: Credenciais | null): Promise<Coleta> {
  if (!credenciais) throw new Error("Fogo Cruzado: FOGO_CRUZADO_EMAIL e FOGO_CRUZADO_PASSWORD não configurados");
  const token = await entrar(credenciais);
  const cabecalhos = { Authorization: `Bearer ${token}`, Accept: "application/json" };
  const { estado, cidade } = await idsDoRio(cabecalhos);

  const dia = (d: Date) => d.toISOString().slice(0, 10);
  const inicio = dia(new Date(agora.getTime() - JANELA_DIAS * 86_400_000));
  // "Amanhã" em UTC cobre o dia de hoje inteiro no horário do Rio.
  const fim = dia(new Date(agora.getTime() + 86_400_000));

  const brutas: unknown[] = [];
  for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
    const params = new URLSearchParams({
      order: "DESC",
      page: String(pagina),
      take: "50",
      idState: estado,
      idCities: cidade,
      initialdate: inicio,
      finaldate: fim,
    });
    const corpo = esquemaPagina.parse(await pedirJson(`${BASE}/occurrences?${params}`, { headers: cabecalhos }));
    brutas.push(...corpo.data);
    if (!corpo.pageMeta?.hasNextPage) break;
  }
  return lerOcorrencias(brutas, agora);
}
