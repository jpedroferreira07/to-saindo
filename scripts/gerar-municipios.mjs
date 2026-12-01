// Gera src/lib/municipios-dados.ts e src/lib/malha-rj.json a partir da API de localidades e de malhas do IBGE.
// Uso (à mão, não roda no build): node scripts/gerar-municipios.mjs
import { writeFileSync } from "node:fs";

const IBGE = "https://servicodados.ibge.gov.br/api";
const CAPITAL_IBGE = 3304557;

/** Região do app para cada município (agrupamento do app, não o oficial do IBGE). Município sem região quebra o script. */
const REGIOES = {
  Metropolitana: ["Rio de Janeiro"],
  Baixada: ["Belford Roxo", "Duque de Caxias", "Guapimirim", "Itaguaí", "Japeri", "Magé", "Mesquita", "Nilópolis", "Nova Iguaçu", "Paracambi", "Queimados", "São João de Meriti", "Seropédica"],
  Leste: ["Cachoeiras de Macacu", "Itaboraí", "Maricá", "Niterói", "Rio Bonito", "São Gonçalo", "Tanguá"],
  Serrana: ["Areal", "Bom Jardim", "Cantagalo", "Carmo", "Cordeiro", "Duas Barras", "Macuco", "Nova Friburgo", "Petrópolis", "Santa Maria Madalena", "São José do Vale do Rio Preto", "São Sebastião do Alto", "Sapucaia", "Sumidouro", "Teresópolis", "Trajano de Moraes", "Comendador Levy Gasparian", "Paraíba do Sul", "Três Rios"],
  Lagos: ["Araruama", "Armação dos Búzios", "Arraial do Cabo", "Cabo Frio", "Casimiro de Abreu", "Iguaba Grande", "Rio das Ostras", "São Pedro da Aldeia", "Saquarema", "Silva Jardim"],
  Norte: ["Campos dos Goytacazes", "Cardoso Moreira", "Carapebus", "Conceição de Macabu", "Macaé", "Quissamã", "São Fidélis", "São Francisco de Itabapoana", "São João da Barra"],
  Noroeste: ["Aperibé", "Bom Jesus do Itabapoana", "Cambuci", "Italva", "Itaocara", "Itaperuna", "Laje do Muriaé", "Miracema", "Natividade", "Porciúncula", "Santo Antônio de Pádua", "São José de Ubá", "Varre-Sai"],
  Sul: ["Barra do Piraí", "Barra Mansa", "Itatiaia", "Pinheiral", "Piraí", "Porto Real", "Quatis", "Resende", "Rio Claro", "Rio das Flores", "Valença", "Volta Redonda"],
  "Costa Verde": ["Angra dos Reis", "Mangaratiba", "Paraty"],
  "Centro-Sul": ["Engenheiro Paulo de Frontin", "Mendes", "Miguel Pereira", "Paty do Alferes", "Vassouras"],
};

async function baixar(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} em ${url}`);
  return r.json();
}

const slug = (nome) =>
  nome.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Centro de massa do maior polígono (área com sinal pelo método do cadarço). */
function centro(geometria) {
  const poligonos = geometria.type === "Polygon" ? [geometria.coordinates] : geometria.coordinates;
  let melhor = null;
  for (const [anel] of poligonos) {
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < anel.length - 1; i++) {
      const [x0, y0] = anel[i], [x1, y1] = anel[i + 1];
      const f = x0 * y1 - x1 * y0;
      a += f; cx += (x0 + x1) * f; cy += (y0 + y1) * f;
    }
    a /= 2;
    if (!melhor || Math.abs(a) > Math.abs(melhor.a)) melhor = { a, anel, lng: cx / (6 * a), lat: cy / (6 * a) };
  }
  // Município de forma irregular (Porciúncula): o centro de massa pode cair fora dele. Aí vale o ponto de uma grade que está
  // dentro do polígono e mais perto do centro de massa, para as ocorrências do município não serem descartadas.
  if (!dentro(melhor.lng, melhor.lat, melhor.anel)) {
    const xs = melhor.anel.map((p) => p[0]), ys = melhor.anel.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    let melhorPonto = null;
    for (let i = 1; i < 60; i++) {
      for (let j = 1; j < 60; j++) {
        const x = x0 + ((x1 - x0) * i) / 60, y = y0 + ((y1 - y0) * j) / 60;
        if (!dentro(x, y, melhor.anel)) continue;
        const d = (x - melhor.lng) ** 2 + (y - melhor.lat) ** 2;
        if (!melhorPonto || d < melhorPonto.d) melhorPonto = { d, x, y };
      }
    }
    if (!melhorPonto) throw new Error("Não achei um ponto dentro do município");
    melhor.lng = melhorPonto.x;
    melhor.lat = melhorPonto.y;
  }
  return { lat: Number(melhor.lat.toFixed(4)), lng: Number(melhor.lng.toFixed(4)) };
}

/** Ponto dentro de um anel (ray casting). */
function dentro(x, y, anel) {
  let d = false;
  for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
    const [xi, yi] = anel[i], [xj, yj] = anel[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) d = !d;
  }
  return d;
}

const lista = await baixar(`${IBGE}/v1/localidades/estados/33/municipios`);
const malha = await baixar(`${IBGE}/v3/malhas/estados/33?formato=application/vnd.geo+json&qualidade=intermediaria&intrarregiao=municipio`);
if (lista.length !== 92) throw new Error(`Esperava 92 municípios, vieram ${lista.length}`);
if (malha.features.length !== 92) throw new Error(`Esperava 92 polígonos, vieram ${malha.features.length}`);

const regiaoDe = new Map(Object.entries(REGIOES).flatMap(([regiao, nomes]) => nomes.map((n) => [n, regiao])));
const semRegiao = lista.filter((m) => !regiaoDe.has(m.nome)).map((m) => m.nome);
if (semRegiao.length) throw new Error(`Municípios sem região no script: ${semRegiao.join(", ")}`);

const centros = new Map(malha.features.map((f) => [Number(f.properties.codarea), centro(f.geometry)]));
const municipios = lista
  .map((m) => {
    const c = centros.get(m.id);
    if (!c) throw new Error(`Sem polígono para ${m.nome} (${m.id})`);
    // A capital é enorme: o centro de massa cai em Campo Grande. Usa o mesmo centro do mapa (RIO_CENTRO).
    const centroFinal = m.id === CAPITAL_IBGE ? { lat: -22.92, lng: -43.2 } : c;
    return { nome: m.nome, ibge: m.id, slug: slug(m.nome), regiao: regiaoDe.get(m.nome), ...centroFinal };
  })
  .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

// Malha enxuta: só o código e a geometria, 4 casas decimais (~10 m). A qualidade "minima" perde a orla (Copacabana e Ipanema ficavam fora do estado).
const arredondar = (v) => (typeof v === "number" ? Number(v.toFixed(4)) : v.map(arredondar));
const saida = {
  type: "FeatureCollection",
  features: malha.features.map((f) => ({
    type: "Feature",
    properties: { codarea: Number(f.properties.codarea) },
    geometry: { type: f.geometry.type, coordinates: arredondar(f.geometry.coordinates) },
  })),
};
writeFileSync(new URL("../src/lib/malha-rj.json", import.meta.url), JSON.stringify(saida));

const corpo = municipios.map((m) => `  ${JSON.stringify(m)},`).join("\n");
writeFileSync(
  new URL("../src/lib/municipios-dados.ts", import.meta.url),
  `// Gerado por scripts/gerar-municipios.mjs a partir do IBGE. Não edite à mão.
export type RegiaoRJ = "Metropolitana" | "Baixada" | "Leste" | "Serrana" | "Lagos" | "Norte" | "Noroeste" | "Sul" | "Costa Verde" | "Centro-Sul";

export interface Municipio {
  nome: string;
  /** Código do IBGE com 7 dígitos. */
  ibge: number;
  slug: string;
  regiao: RegiaoRJ;
  /** Centro aproximado do município. */
  lat: number;
  lng: number;
}

export const MUNICIPIOS: readonly Municipio[] = [
${corpo}
];

export const CAPITAL_IBGE = ${CAPITAL_IBGE};
`,
);
console.log(`ok: ${municipios.length} municípios`);
