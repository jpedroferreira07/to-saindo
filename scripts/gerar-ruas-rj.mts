// Gera src/data/ruas-rj.json: o plano B da busca de ruas (usado quando o Photon não acha nada ou está fora do ar).
// Entrada: JSON de vias do OpenStreetMap no formato do Overpass ("out tags center"), por exemplo as vias com
//   highway = motorway | trunk | primary | secondary | tertiary e name, dentro do retângulo do estado do RJ.
// Uso (à mão, não roda no build): npx tsx scripts/gerar-ruas-rj.mts caminho/vias.json
// Cada via vira { nome, municipio, lat, lng }, sem repetir nome dentro do mesmo município. O município vem do desenho do
// estado (o mesmo que o app usa), então vias de Minas, do Espírito Santo e do mar ficam de fora.
import { readFileSync, writeFileSync } from "node:fs";
import { normalizar } from "../src/lib/bairros.ts";
import { municipioDoPonto } from "../src/lib/municipio-do-ponto.ts";

const entrada = process.argv[2];
if (!entrada) {
  console.error("Uso: npx tsx scripts/gerar-ruas-rj.mts caminho/vias.json");
  process.exit(1);
}

interface Via {
  tags?: { name?: string };
  center?: { lat: number; lon: number };
}
const bruto = JSON.parse(readFileSync(entrada, "utf-8")) as Via[] | { elements: Via[] };
const vias = Array.isArray(bruto) ? bruto : bruto.elements;

const vistas = new Map<string, { nome: string; municipio: string; lat: number; lng: number }>();
for (const v of vias) {
  const nome = v.tags?.name?.trim();
  if (!nome || nome.length < 3 || !v.center) continue;
  const municipio = municipioDoPonto(v.center.lat, v.center.lon);
  if (!municipio) continue;
  const chave = `${municipio.ibge}|${normalizar(nome)}`;
  if (!vistas.has(chave)) {
    vistas.set(chave, { nome, municipio: municipio.nome, lat: Number(v.center.lat.toFixed(5)), lng: Number(v.center.lon.toFixed(5)) });
  }
}

const lista = [...vistas.values()].sort((a, b) => a.municipio.localeCompare(b.municipio, "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR"));
writeFileSync(new URL("../src/data/ruas-rj.json", import.meta.url), JSON.stringify(lista));
console.log(`${lista.length} ruas em ${new Set(lista.map((r) => r.municipio)).size} municípios`);
