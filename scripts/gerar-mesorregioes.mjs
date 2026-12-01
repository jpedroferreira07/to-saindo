// Gera src/lib/mesorregioes-dados.ts: as 6 mesorregiões do IBGE no RJ e os municípios de cada uma.
// O INMET publica os avisos por mesorregião ("Sul Fluminense", "Baixadas"...), não por município.
// Uso (à mão, não roda no build): node scripts/gerar-mesorregioes.mjs
import { writeFileSync } from "node:fs";

const URL_MUNICIPIOS = "https://servicodados.ibge.gov.br/api/v1/localidades/estados/33/municipios";

const r = await fetch(URL_MUNICIPIOS, { signal: AbortSignal.timeout(60_000) });
if (!r.ok) throw new Error(`HTTP ${r.status} em ${URL_MUNICIPIOS}`);
const municipios = await r.json();
if (!Array.isArray(municipios) || municipios.length !== 92) throw new Error(`Esperava 92 municípios, veio ${municipios.length}`);

const porMeso = new Map();
for (const m of municipios) {
  const nome = m.microrregiao?.mesorregiao?.nome;
  if (!nome) throw new Error(`Município sem mesorregião: ${m.nome}`);
  porMeso.set(nome, [...(porMeso.get(nome) ?? []), m.id].sort((a, b) => a - b));
}

const linhas = [...porMeso].sort(([a], [b]) => a.localeCompare(b, "pt-BR")).map(([nome, ids]) => `  ${JSON.stringify(nome)}: [${ids.join(", ")}],`);
const saida = `// GERADO por scripts/gerar-mesorregioes.mjs (IBGE). Não edite à mão.

/** Código IBGE dos municípios de cada mesorregião do RJ, com o nome que o INMET usa nos avisos. */
export const MESORREGIOES: Readonly<Record<string, readonly number[]>> = {
${linhas.join("\n")}
};
`;
writeFileSync(new URL("../src/lib/mesorregioes-dados.ts", import.meta.url), saida);
console.log(`${porMeso.size} mesorregiões, ${municipios.length} municípios`);
