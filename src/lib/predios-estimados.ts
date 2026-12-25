/**
 * Altura estimada para prédio sem dado, feita no próprio tile de vetor antes de o mapa desenhar.
 *
 * O problema: quando o OpenStreetMap não tem altura nem andares, o OpenMapTiles grava `render_height = 5` e funde todos os
 * prédios de mesma altura numa única feature (3.820 prédios numa só no centro de Petrópolis). Nenhuma expressão de estilo
 * consegue separá-los, e bairros inteiros viram uma chapa de 5 m. Aqui a feature fundida volta a ser vários grupos.
 *
 * O critério (sempre o mesmo resultado para o mesmo prédio, sem sorteio a cada carregamento):
 *  1. a área da base define a faixa: anexo pequeno, casa, prédio baixo ou galpão;
 *  2. dentro da faixa, os andares saem de um número calculado da posição do prédio no mundo.
 * O teto é de 4 andares: o mapa pode sugerir um casario, mas nunca inventar uma torre que não existe. Prédio com altura
 * real no OpenStreetMap passa intacto.
 *
 * Limite conhecido: um prédio com 5 m de verdade é indistinguível do valor padrão e também entra na estimativa.
 */

/** Valor que o OpenMapTiles grava quando não há altura nem número de andares. */
export const ALTURA_PADRAO = 5;
const CAMADA = "building";
const METROS_DA_TERRA = 40_075_016.686;
const METROS_POR_ANDAR = 3;
/** Laje, caixa-d'água ou telhado acima do último andar. */
const COBERTURA_M = 1;

export interface TileXYZ {
  z: number;
  x: number;
  y: number;
}

/** Número de 0 a 1 que depende só da posição (mistura de bits; nada de Math.random). */
export function numeroDaPosicao(x: number, y: number): number {
  let h = Math.imul(x | 0, 0x9e3779b1) ^ Math.imul(y | 0, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 0x1_0000_0000;
}

/** Altura em metros para uma base de `areaM2`; `n` (0 a 1) escolhe os andares dentro da faixa. */
export function alturaEstimada(areaM2: number, n: number): number {
  let andares: number;
  if (areaM2 < 40) andares = 1; // garagem, guarita, anexo
  else if (areaM2 < 200) andares = n < 0.4 ? 1 : n < 0.82 ? 2 : 3; // casa e sobrado
  else if (areaM2 < 900) andares = n < 0.35 ? 2 : n < 0.75 ? 3 : 4; // prédio baixo
  else andares = n < 0.6 ? 2 : 3; // galpão, escola, mercado: base grande e pouca altura
  return andares * METROS_POR_ANDAR + COBERTURA_M;
}

/* ---------- Leitura e escrita do formato (protobuf do Mapbox Vector Tile 2) ---------- */

class Leitor {
  pos = 0;
  constructor(readonly b: Uint8Array) {}
  get fim(): boolean {
    return this.pos >= this.b.length;
  }
  /** Inteiro de tamanho variável. Multiplica em vez de deslocar bits: ids passam de 32 bits. */
  varint(): number {
    let valor = 0;
    let peso = 1;
    for (let i = 0; i < 10; i++) {
      if (this.pos >= this.b.length) throw new RangeError("tile cortado");
      const byte = this.b[this.pos++];
      valor += (byte & 0x7f) * peso;
      if (byte < 0x80) return valor;
      peso *= 128;
    }
    throw new RangeError("varint inválido");
  }
  bytes(n: number): Uint8Array {
    if (this.pos + n > this.b.length) throw new RangeError("tile cortado");
    const r = this.b.subarray(this.pos, this.pos + n);
    this.pos += n;
    return r;
  }
  /** Conteúdo do campo cuja etiqueta acabou de ser lida. */
  conteudo(tipo: number): Uint8Array {
    if (tipo === 2) return this.bytes(this.varint());
    if (tipo === 1) return this.bytes(8);
    if (tipo === 5) return this.bytes(4);
    if (tipo !== 0) throw new RangeError("tipo de campo desconhecido");
    const inicio = this.pos;
    this.varint();
    return this.b.subarray(inicio, this.pos);
  }
}

class Escritor {
  private b = new Uint8Array(1024);
  private n = 0;
  private garantir(extra: number): void {
    if (this.n + extra <= this.b.length) return;
    const maior = new Uint8Array(Math.max(this.b.length * 2, this.n + extra));
    maior.set(this.b.subarray(0, this.n));
    this.b = maior;
  }
  varint(v: number): void {
    this.garantir(10);
    while (v >= 0x80) {
      this.b[this.n++] = (v % 128) | 0x80;
      v = Math.floor(v / 128);
    }
    this.b[this.n++] = v;
  }
  bytes(d: Uint8Array): void {
    this.garantir(d.length);
    this.b.set(d, this.n);
    this.n += d.length;
  }
  campo(numero: number, d: Uint8Array): void {
    this.varint(numero * 8 + 2);
    this.varint(d.length);
    this.bytes(d);
  }
  pronto(): Uint8Array {
    return this.b.slice(0, this.n);
  }
}

function lista(b: Uint8Array): number[] {
  const l = new Leitor(b);
  const r: number[] = [];
  while (!l.fim) r.push(l.varint());
  return r;
}

function empacotar(ns: readonly number[]): Uint8Array {
  const e = new Escritor();
  for (const n of ns) e.varint(n);
  return e.pronto();
}

function valorNumerico(b: Uint8Array): number | null {
  const l = new Leitor(b);
  if (l.fim) return null;
  const etiqueta = l.varint();
  const campo = etiqueta >> 3;
  if (campo === 4 || campo === 5) return l.varint();
  if (campo === 6) {
    const v = l.varint();
    return v % 2 ? -(v + 1) / 2 : v / 2;
  }
  const d = l.conteudo(etiqueta & 7);
  const vista = new DataView(d.buffer, d.byteOffset, d.byteLength);
  if (campo === 2) return vista.getFloat32(0, true);
  if (campo === 3) return vista.getFloat64(0, true);
  return null;
}

/* ---------- Geometria ---------- */

/** Anel como [x0, y0, x1, y1, ...], sem repetir o primeiro ponto. */
type Anel = number[];

const desfazerZigue = (v: number) => (v % 2 ? -(v + 1) / 2 : v / 2);
const zigue = (v: number) => (v < 0 ? -v * 2 - 1 : v * 2);

function lerAneis(comandos: readonly number[]): Anel[] {
  const aneis: Anel[] = [];
  let anel: Anel = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < comandos.length; ) {
    const c = comandos[i++];
    const acao = c & 7;
    if (acao === 7) continue; // fecha o anel; o próximo "mover" abre outro
    const vezes = c >> 3;
    if (i + vezes * 2 > comandos.length) throw new RangeError("geometria cortada");
    for (let k = 0; k < vezes; k++) {
      x += desfazerZigue(comandos[i++]);
      y += desfazerZigue(comandos[i++]);
      if (acao === 1) aneis.push((anel = []));
      anel.push(x, y);
    }
  }
  return aneis;
}

function escreverAneis(aneis: readonly Anel[]): number[] {
  const r: number[] = [];
  let x = 0;
  let y = 0;
  for (const a of aneis) {
    for (let i = 0; i < a.length; i += 2) {
      if (i === 0) r.push(9); // mover, 1 vez
      if (i === 2) r.push((a.length / 2 - 1) * 8 + 2); // linha até cada ponto que falta
      r.push(zigue(a[i] - x), zigue(a[i + 1] - y));
      x = a[i];
      y = a[i + 1];
    }
    r.push(15); // fechar
  }
  return r;
}

/** Área com sinal, em unidades do tile: positiva no contorno de um prédio, negativa num vão interno (pátio). */
function areaDoAnel(a: Anel): number {
  let s = 0;
  for (let i = 0, j = a.length - 2; i < a.length; j = i, i += 2) s += a[j] * a[i + 1] - a[i] * a[j + 1];
  return s / 2;
}

function alturaDoPredio(contorno: Anel, area: number, t: TileXYZ, extensao: number, metros: number): number {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < contorno.length; i += 2) {
    minX = Math.min(minX, contorno[i]);
    maxX = Math.max(maxX, contorno[i]);
    minY = Math.min(minY, contorno[i + 1]);
    maxY = Math.max(maxY, contorno[i + 1]);
  }
  // Prédio na emenda chega cortado, com área diferente em cada tile: fica no padrão para não nascer um degrau no meio dele.
  if (minX <= 0 || minY <= 0 || maxX >= extensao || maxY >= extensao) return ALTURA_PADRAO;
  const cx = t.x * extensao + ((minX + maxX) >> 1);
  const cy = t.y * extensao + ((minY + maxY) >> 1);
  return alturaEstimada(area * metros * metros, numeroDaPosicao(cx, cy));
}

/* ---------- Tile ---------- */

function camadaComEstimativa(camada: Uint8Array, t: TileXYZ): Uint8Array {
  const chaves: string[] = [];
  const valores: Uint8Array[] = [];
  const predios: Uint8Array[] = [];
  const resto = new Escritor();
  let extensao = 4096;
  const texto = new TextDecoder();
  const l = new Leitor(camada);
  while (!l.fim) {
    const etiqueta = l.varint();
    const d = l.conteudo(etiqueta & 7);
    const campo = etiqueta >> 3;
    if (campo === 2) {
      predios.push(d);
      continue;
    }
    if (campo === 3) chaves.push(texto.decode(d));
    else if (campo === 4) valores.push(d);
    else if (campo === 5) extensao = new Leitor(d).varint();
    resto.varint(etiqueta);
    if ((etiqueta & 7) === 2) resto.varint(d.length);
    resto.bytes(d);
  }

  const kAltura = chaves.indexOf("render_height");
  const padroes = new Set(valores.flatMap((v, i) => (valorNumerico(v) === ALTURA_PADRAO ? [i] : [])));
  const lat = Math.atan(Math.sinh(Math.PI * (1 - (2 * (t.y + 0.5)) / 2 ** t.z)));
  const metros = (METROS_DA_TERRA * Math.cos(lat)) / 2 ** t.z / extensao;
  const indiceDoValor = new Map<number, number>();

  for (const predio of predios) {
    let etiquetas: number[] = [];
    let comandos: Uint8Array | null = null;
    let poligono = false;
    const f = new Leitor(predio);
    while (!f.fim) {
      const e = f.varint();
      const d = f.conteudo(e & 7);
      if (e >> 3 === 2) etiquetas = lista(d);
      else if (e >> 3 === 3) poligono = d[0] === 3;
      else if (e >> 3 === 4) comandos = d;
    }
    const semDado = etiquetas.findIndex((k, i) => i % 2 === 0 && k === kAltura && padroes.has(etiquetas[i + 1]));
    if (semDado < 0 || !poligono || !comandos) {
      resto.campo(2, predio);
      continue;
    }

    const porAltura = new Map<number, Anel[]>();
    let grupo: Anel[] | null = null;
    for (const anel of lerAneis(lista(comandos))) {
      const area = areaDoAnel(anel);
      if (area > 0 || !grupo) {
        const altura = alturaDoPredio(anel, Math.abs(area), t, extensao, metros);
        grupo = porAltura.get(altura) ?? [];
        porAltura.set(altura, grupo);
      }
      grupo.push(anel); // pátio interno segue o prédio que o contém
    }
    for (const [altura, aneis] of porAltura) {
      let indice = indiceDoValor.get(altura);
      if (indice === undefined) {
        indice = valores.length + indiceDoValor.size;
        indiceDoValor.set(altura, indice);
      }
      const novas = [...etiquetas];
      novas[semDado + 1] = indice;
      const e = new Escritor();
      e.campo(2, empacotar(novas));
      e.varint(3 * 8);
      e.varint(3); // polígono
      e.campo(4, empacotar(escreverAneis(aneis)));
      resto.campo(2, e.pronto());
    }
  }
  // Valores novos no fim da lista, na ordem dos índices usados acima (campo 5 = inteiro sem sinal).
  for (const altura of indiceDoValor.keys()) resto.campo(4, new Uint8Array([5 * 8, altura]));
  return resto.pronto();
}

/**
 * Devolve um tile só com a camada de prédios, com as alturas estimadas no lugar do valor padrão.
 * `estimar = false` apenas separa a camada (zoom 13, onde os prédios já vêm generalizados em blocos).
 */
export function tileDePredios(tile: Uint8Array, t: TileXYZ, estimar = true): Uint8Array {
  const saida = new Escritor();
  const l = new Leitor(tile);
  while (!l.fim) {
    const etiqueta = l.varint();
    const d = l.conteudo(etiqueta & 7);
    if (etiqueta >> 3 !== 3 || nomeDaCamada(d) !== CAMADA) continue;
    saida.campo(3, estimar ? camadaComEstimativa(d, t) : d);
  }
  return saida.pronto();
}

function nomeDaCamada(camada: Uint8Array): string {
  const l = new Leitor(camada);
  while (!l.fim) {
    const etiqueta = l.varint();
    const d = l.conteudo(etiqueta & 7);
    if (etiqueta >> 3 === 1) return new TextDecoder().decode(d);
  }
  return "";
}
