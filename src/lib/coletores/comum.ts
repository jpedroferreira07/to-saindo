import { z } from "zod";
import { dentroDoEstado } from "../municipio-do-ponto";
import { municipioPorIbge } from "../municipios";
import { TIPOS, type EventoTipo } from "../tipos";

/**
 * Linha pronta para gravar na tabela `events` (supabase/migrations).
 * `categoria`, `id`, `criado_em` e `atualizado_em` são preenchidos pelo banco.
 */
export const esquemaLinha = z.object({
  tipo: z.enum(Object.keys(TIPOS) as [EventoTipo, ...EventoTipo[]]),
  titulo: z.string().trim().min(3).max(140),
  descricao: z.string().max(500).nullable(),
  lat: z.number().finite(),
  lng: z.number().finite(),
  bairro: z.string().trim().min(2).max(80),
  municipio: z.string().trim().min(2).max(60),
  municipio_ibge: z.number().int(),
  inicio: z.string().datetime({ offset: true }),
  expira_em: z.string().datetime({ offset: true }),
  fonte: z.string().trim().min(2).max(60),
  url: z.string().regex(/^https?:\/\//).max(2000).nullable(),
  origem: z.enum(["oficial", "noticia", "usuario"]),
  confianca: z.enum(["oficial", "confirmado", "relato"]),
  severidade: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  id_externo: z.string().min(1).max(200),
});

export type LinhaEvento = z.infer<typeof esquemaLinha>;

/** Resultado de um coletor: linhas válidas e quantas foram descartadas (com o motivo, para o log). */
export interface Coleta {
  fonte: string;
  linhas: LinhaEvento[];
  descartadas: number;
  /** Fontes ou itens que falharam sem derrubar a coleta (ex.: um jornal fora do ar). */
  avisos?: string[];
  /** `id_externo` de avisos que a fonte diz que acabaram antes da validade (ex.: o risco baixou): saem do mapa já nesta coleta. */
  encerrados?: string[];
}

/**
 * Valida as linhas antes de mandar ao banco. Uma linha ruim derrubaria o lote inteiro
 * (o banco tem CHECK em tipo, coordenada e textos), então ela é descartada aqui.
 * Também descarta o que já expirou: não adianta gravar o que não vai aparecer.
 */
export function filtrarValidas(fonte: string, candidatas: readonly unknown[], agora: Date): Coleta {
  const linhas: LinhaEvento[] = [];
  for (const c of candidatas) {
    const r = esquemaLinha.safeParse(c);
    if (!r.success) continue;
    const l = r.data;
    if (!municipioPorIbge(l.municipio_ibge) || !dentroDoEstado(l.lat, l.lng)) continue;
    if (Date.parse(l.expira_em) <= agora.getTime()) continue;
    if (Date.parse(l.expira_em) <= Date.parse(l.inicio)) continue;
    linhas.push(l);
  }
  return { fonte, linhas, descartadas: candidatas.length - linhas.length };
}

/** Hora em que a ocorrência deixa de valer, pela validade do tipo (docs/PLANO-APP.md, seção 6). */
export function expiraEm(tipo: EventoTipo, inicioIso: string): string {
  return new Date(Date.parse(inicioIso) + TIPOS[tipo].validadeH * 3_600_000).toISOString();
}

/** "MARE" → "Mare", "CIDADE DE DEUS" → "Cidade de Deus". */
export function nomeProprio(texto: string): string {
  const minusculas = new Set(["de", "da", "do", "das", "dos", "e"]);
  return texto
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((p, i) => (i > 0 && minusculas.has(p) ? p : p.charAt(0).toUpperCase() + p.slice(1)))
    .join(" ");
}

/** Decodifica as entidades XML mais comuns e remove CDATA e tags HTML de dentro de um texto de RSS. */
export function textoDoXml(bruto: string): string {
  return bruto
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

/** Valor de um atributo numa tag XML simples (`<x nome="valor">`). */
export function atributo(tag: string, nome: string): string | null {
  const m = tag.match(new RegExp(`\\b${nome}="([^"]*)"`));
  return m ? m[1] : null;
}

/** `fetch` com tempo-limite e erro claro quando a fonte responde fora do 2xx. */
export async function baixarTexto(url: string, init?: RequestInit, tempoMs = 15_000): Promise<string> {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(tempoMs), cache: "no-store" });
  if (!r.ok) throw new Error(`${new URL(url).hostname} respondeu HTTP ${r.status}`);
  return r.text();
}
