import { normalizar } from "../bairros";
import { municipioPorNome } from "../municipios";
import { baixarTexto, filtrarValidas, textoDoXml, type Coleta } from "./comum";

/**
 * Risco de deslizamento e risco hidrológico dos 92 municípios, do painel público do Cemaden-RJ (Defesa Civil do estado).
 * Não há API: a página traz uma tabela HTML com o nível de cada cidade. É risco avaliado, não ocorrência, e o título diz isso.
 */
const PAINEL = "https://painelcemadenrj.defesacivil.rj.gov.br/monitoramento/v2/municipio/";
const FONTE = "Cemaden-RJ (Defesa Civil)";
/**
 * O nível vale até mudar, e a linha é renovada a cada coleta (5 min). A validade só conta se o painel sair do ar: segura o aviso por
 * um tempo curto, sem deixar risco velho no mapa. Quando o risco baixa, a linha sai na hora por `encerrados`.
 */
const VALIDADE_H = 3;

export type TipoDeRisco = "deslizamento" | "hidrologico";

const RISCOS: Record<TipoDeRisco, { url: string; de: string }> = {
  deslizamento: { url: `${PAINEL}?action=geo`, de: "deslizamento" },
  hidrologico: { url: `${PAINEL}?action=hidro`, de: "cheia e alagamento" },
};

/** Severidade por nível; `null` = normal, não vai para o mapa (num dia seco seriam 184 avisos sem nada a dizer). */
const NIVEIS: Record<string, { rotulo: string; severidade: 1 | 2 | 3 } | null> = {
  "muito baixo": null,
  baixo: null,
  moderado: { rotulo: "moderado", severidade: 1 },
  alto: { rotulo: "alto", severidade: 2 },
  "muito alto": { rotulo: "muito alto", severidade: 3 },
};

/** "25/12/2026 06:57:13" (horário do Rio). Sem hora válida, ou no futuro, vale a hora da leitura. */
function atualizadoEm(bruto: string, agora: Date): Date {
  const m = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}:\d{2}:\d{2})$/.exec(bruto);
  const d = m ? new Date(`${m[3]}-${m[2]}-${m[1]}T${m[4]}-03:00`) : agora;
  return Number.isNaN(d.getTime()) || d > agora ? agora : d;
}

/** Uma linha por município com risco de moderado para cima, no centro da cidade. `id_externo` é fixo por cidade e tipo de risco. */
export function lerRiscos(html: string, tipo: TipoDeRisco, agora: Date): Coleta {
  const { url, de } = RISCOS[tipo];
  const candidatas: unknown[] = [];
  const avisos: string[] = [];
  const encerrados: string[] = [];
  let lidas = 0;
  for (const [, tr] of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const [cidade, , risco, quando] = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => textoDoXml(m[1]));
    if (!cidade || !risco) continue;
    lidas++;
    const nivel = NIVEIS[normalizar(risco)];
    const municipio = municipioPorNome(cidade);
    if (nivel === null) {
      if (municipio) encerrados.push(`${tipo}-${municipio.ibge}`);
      continue;
    }
    if (nivel === undefined || !municipio) {
      avisos.push(`Cemaden-RJ: não reconhecido, "${cidade}: ${risco}"`.slice(0, 200));
      continue;
    }
    candidatas.push({
      tipo: "chuva",
      titulo: `Risco ${nivel.rotulo} de ${de} em ${municipio.nome}`,
      descricao: "Nível de risco avaliado pelo Cemaden-RJ para o município inteiro. A posição no mapa é o centro da cidade. Em emergência, ligue 199 (Defesa Civil).",
      lat: municipio.lat,
      lng: municipio.lng,
      bairro: municipio.nome,
      municipio: municipio.nome,
      municipio_ibge: municipio.ibge,
      inicio: atualizadoEm(quando ?? "", agora).toISOString(),
      expira_em: new Date(agora.getTime() + VALIDADE_H * 3_600_000).toISOString(),
      fonte: FONTE,
      url,
      origem: "oficial",
      confianca: "oficial",
      severidade: nivel.severidade,
      id_externo: `${tipo}-${municipio.ibge}`,
    });
  }
  // Sem nenhuma linha a página mudou (ou caiu): isso não pode passar por "nenhuma cidade em risco".
  if (lidas === 0) throw new Error(`Cemaden-RJ: página de ${de} fora do formato esperado (tabela não encontrada)`);
  return { ...filtrarValidas(FONTE, candidatas, agora), avisos, encerrados };
}

export async function coletarCemadenRj(agora: Date): Promise<Coleta> {
  const tipos = Object.keys(RISCOS) as TipoDeRisco[];
  const partes = await Promise.allSettled(
    tipos.map(async (t) => lerRiscos(await baixarTexto(RISCOS[t].url, { headers: { "User-Agent": "to-saindo/0.1 (coletor de risco)" } }), t, agora)),
  );
  const falhas = partes.flatMap((p) => (p.status === "rejected" ? [p.reason instanceof Error ? p.reason.message : String(p.reason)] : []));
  if (falhas.length === tipos.length) throw new Error(falhas.join("; "));
  const boas = partes.flatMap((p) => (p.status === "fulfilled" ? [p.value] : []));
  return {
    fonte: FONTE,
    linhas: boas.flatMap((c) => c.linhas),
    descartadas: boas.reduce((s, c) => s + c.descartadas, 0),
    encerrados: boas.flatMap((c) => c.encerrados ?? []),
    avisos: [...falhas, ...boas.flatMap((c) => c.avisos ?? [])],
  };
}
