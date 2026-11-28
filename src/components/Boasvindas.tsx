"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { haQuanto, horaDoRio, type Evento } from "@/lib/eventos";
import { bairroPorSlug, maisNovosPrimeiro, slugDoBairro, type Aba } from "@/lib/filtros";
import { distanciaKm } from "@/lib/geo";
import { MODOS, type ModoId } from "@/lib/modos";
import { quandoOcioso } from "@/lib/ocioso";
import { useTema } from "@/lib/tema";
import type { MinhaRegiao } from "@/lib/useMinhaRegiao";
import type { IconeId } from "@/lib/icones-dados";
import { categoriaDo, COR_CATEGORIA, ROTULO_CATEGORIA, TIPOS, type Categoria, type Confianca, type EventoTipo } from "@/lib/tipos";
import { CartaoOcorrencia } from "./CartaoOcorrencia";
import { VeiculoNoSvg } from "./Veiculo";
import { Logotipo } from "./celular/Logotipo";
import { AparelhoDemo } from "./AparelhoDemo";
import { Icone, IconeConfianca } from "./icones";
import { Veiculo } from "./Veiculo";
import { SeletorBairro } from "./SeletorBairro";

/* ---------- Letreiro de LED (matriz de pontos, como o painel do ônibus) ---------- */

const LED = "#ff5cb8";
const APAGADO = "#2a1224";

const G: Record<string, string[]> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".###.", "#...#", "#....", "#....", "#....", "#...#", ".###."],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: ["###", ".#.", ".#.", ".#.", ".#.", ".#.", "###"],
  J: ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  N: ["#...#", "##..#", "##..#", "#.#.#", "#..##", "#..##", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  ":": [".", "#", ".", ".", ".", "#", "."],
  " ": ["..", "..", "..", "..", "..", "..", ".."],
};
const ACENTOS: Record<string, [string, "c" | "a" | "i"]> = { Ô: ["O", "c"], Ê: ["E", "c"], Á: ["A", "a"], Í: ["I", "i"] };
const MARCAS = { c: ["..#..", ".#.#."], a: ["...#.", "..#.."], i: ["..#", ".#."] };

function glifo(ch: string): string[] {
  const acento = ACENTOS[ch];
  if (acento) return [...MARCAS[acento[1]], ...G[acento[0]]];
  const g = G[ch] ?? G[" "];
  return [".".repeat(g[0].length), ".".repeat(g[0].length), ...g];
}

function linhasDoTexto(texto: string): string[] {
  const linhas: string[] = Array(9).fill("");
  [...texto].forEach((ch, i) => glifo(ch).forEach((r, y) => (linhas[y] += (i ? "." : "") + r)));
  return linhas;
}

const PIN = ["..###..", ".#####.", "#######", "###.###", "###.###", "#######", ".#####.", "..###..", "...#..."];
const MENSAGENS = ["TÔ SAINDO", "VEJA ANTES DE SAIR", "TIJUCA: 2 OCORRÊNCIAS", "CHUVA FORTE: COPACABANA", "ÁRVORE CAÍDA: LAPA"];
const BITMAPS = MENSAGENS.map(linhasDoTexto);
const COLS = 78;
const ROWS = 11;
const TEXTO_X = 14;
const TEXTO_LARGURA = 63;
const PASSO = 6.5;
const LARGURA = 540;
const ALTURA = 100;

function Letreiro({ parado }: { parado: boolean }) {
  const tela = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = tela.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = LARGURA * dpr;
    canvas.height = ALTURA * dpr;
    const gx = (LARGURA - COLS * PASSO) / 2;
    const gy = (ALTURA - ROWS * PASSO) / 2;
    const r = PASSO * 0.37;

    // Camada fixa (moldura e pontos apagados), desenhada uma única vez.
    const fundo = document.createElement("canvas");
    fundo.width = canvas.width;
    fundo.height = canvas.height;
    const fx = fundo.getContext("2d");
    if (!fx) return;
    fx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fx.fillStyle = "#050607";
    fx.beginPath();
    fx.roundRect(1.5, 1.5, LARGURA - 3, ALTURA - 3, 10);
    fx.fill();
    fx.strokeStyle = "#313842";
    fx.lineWidth = 3;
    fx.stroke();
    fx.fillStyle = APAGADO;
    for (let j = 0; j < ROWS; j++) {
      for (let i = 0; i < COLS; i++) {
        fx.beginPath();
        fx.arc(gx + i * PASSO + PASSO / 2, gy + j * PASSO + PASSO / 2, r, 0, 7);
        fx.fill();
      }
    }

    // Brilho de cada ponto aceso: um desenho pronto, copiado em vez de refeito a cada quadro.
    const lado = Math.ceil(r * 4.4 * dpr);
    const brilho = document.createElement("canvas");
    brilho.width = brilho.height = lado;
    const bx = brilho.getContext("2d");
    if (!bx) return;
    const grad = bx.createRadialGradient(lado / 2, lado / 2, 0, lado / 2, lado / 2, lado / 2);
    grad.addColorStop(0, "rgba(255,92,184,.34)");
    grad.addColorStop(1, "rgba(255,92,184,0)");
    bx.fillStyle = grad;
    bx.fillRect(0, 0, lado, lado);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let atual = 0;
    let modo: "entra" | "fica" | "sai" = "entra";
    let t0 = performance.now();
    let ultimo = 0;
    let quadro = 0;
    let naTela = true;

    const avancar = (agora: number) => {
      modo = "sai";
      t0 = agora;
    };

    const desenhar = (agora: number) => {
      quadro = 0;
      // Fora da tela ou com a aba escondida o letreiro não gasta nada.
      if (!naTela || document.hidden) return;
      if (!parado) quadro = requestAnimationFrame(desenhar);
      if (agora - ultimo < 33) return; // 30 quadros por segundo bastam para um letreiro
      ultimo = agora;

      const dt = agora - t0;
      const bitmap = BITMAPS[atual];
      const maxDeslocamento = Math.max(0, bitmap[0].length - TEXTO_LARGURA);
      let frente = TEXTO_LARGURA;
      let deslocamento = 0;
      if (parado) {
        frente = TEXTO_LARGURA;
      } else if (modo === "sai") {
        frente = (dt / 450) * TEXTO_LARGURA;
        if (dt > 450) {
          atual = (atual + 1) % MENSAGENS.length;
          modo = "entra";
          t0 = agora;
        }
      } else if (modo === "entra") {
        frente = (dt / 450) * TEXTO_LARGURA;
        if (dt > 450) {
          modo = "fica";
          t0 = agora;
        }
      } else {
        const espera = maxDeslocamento ? 1500 : 2600;
        deslocamento = maxDeslocamento ? Math.min(maxDeslocamento, Math.max(0, (dt - espera) / 85)) : 0;
        if (dt > espera + (maxDeslocamento ? maxDeslocamento * 85 : 0) + 1100) avancar(agora);
      }

      const acesos: Array<[number, number]> = [];
      PIN.forEach((linha, j) =>
        [...linha].forEach((c, i) => {
          if (c === "#") acesos.push([2 + i, 1 + j]);
        }),
      );
      for (let j = 1; j <= 9; j++) acesos.push([11, j]);
      const o = Math.floor(deslocamento);
      const b = BITMAPS[atual];
      for (let c = 0; c < TEXTO_LARGURA; c++) {
        const visivel = modo === "sai" ? c > frente : modo === "entra" ? c < frente : true;
        if (!visivel) continue;
        for (let j = 0; j < 9; j++) if (b[j][c + o] === "#") acesos.push([TEXTO_X + c, 1 + j]);
      }

      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(fundo, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const meio = lado / dpr / 2;
      for (const [i, j] of acesos) {
        const cx = gx + i * PASSO + PASSO / 2;
        const cy = gy + j * PASSO + PASSO / 2;
        ctx.drawImage(brilho, cx - meio, cy - meio, meio * 2, meio * 2);
      }
      ctx.fillStyle = LED;
      ctx.beginPath();
      for (const [i, j] of acesos) {
        const cx = gx + i * PASSO + PASSO / 2;
        const cy = gy + j * PASSO + PASSO / 2;
        ctx.moveTo(cx + r, cy);
        ctx.arc(cx, cy, r, 0, 7);
      }
      ctx.fill();
    };

    const obs = new IntersectionObserver(([e]) => {
      naTela = e.isIntersecting;
      if (naTela && !quadro && !document.hidden) quadro = requestAnimationFrame(desenhar);
    });
    obs.observe(canvas);
    const aoMudarAba = () => {
      if (!document.hidden && naTela && !quadro) quadro = requestAnimationFrame(desenhar);
    };
    document.addEventListener("visibilitychange", aoMudarAba);

    quadro = requestAnimationFrame(desenhar);
    return () => {
      cancelAnimationFrame(quadro);
      obs.disconnect();
      document.removeEventListener("visibilitychange", aoMudarAba);
    };
  }, [parado]);

  return <canvas ref={tela} className="letreiro-led" aria-hidden="true" />;
}

/* ---------- Tela de boas-vindas (estrutura de site, que vira app no celular) ---------- */

const RESUMO_CATEGORIAS: ReadonlyArray<{ categoria: Categoria; icone: IconeId; frase: string }> = [
  { categoria: "seguranca", icone: "tiroteio", frase: "tiroteios e assaltos" },
  { categoria: "mobilidade", icone: "transito", frase: "trânsito e transporte" },
  { categoria: "clima", icone: "chuva", frase: "chuva e alagamento" },
  { categoria: "zeladoria", icone: "arvore_caida", frase: "árvore, luz e buraco" },
];

const TUDO: ReadonlyArray<{ categoria: Categoria; icone: IconeId; titulo: string; texto: string }> = [
  { categoria: "mobilidade", icone: "transito", titulo: "Mobilidade", texto: "Trânsito, acidentes e transporte público, e o que está no caminho da sua rota." },
  { categoria: "clima", icone: "chuva", titulo: "Chuva", texto: "Chuva e alagamento por bairro, com dados do Alerta Rio." },
  { categoria: "seguranca", icone: "tiroteio", titulo: "Segurança", texto: "Tiroteios registrados e relatos de assalto, sempre com data e hora." },
  { categoria: "geral", icone: "outro", titulo: "Notícias", texto: "Reportes de moradores e notícias com link, conferidos antes de publicar." },
];

const PASSOS: ReadonlyArray<{ icone: IconeId; titulo: string; texto: string }> = [
  { icone: "mapa", titulo: "Veja o bairro", texto: "Balões no mapa mostram o que está acontecendo, com ícone, fonte e horário." },
  { icone: "rota", titulo: "Trace o caminho", texto: "Da origem ao destino, o app lista as ocorrências a até 500 m da rota." },
  { icone: "mais", titulo: "Reporte o que viu", texto: "Um agente de IA confere o reporte, junta duplicados e tira dados pessoais antes de publicar." },
];

const CONFIANCAS: ReadonlyArray<{ id: Confianca; titulo: string; texto: string }> = [
  { id: "oficial", titulo: "Oficial", texto: "Vem de uma fonte oficial, como o Alerta Rio ou as operadoras de transporte." },
  { id: "confirmado", titulo: "Confirmado", texto: "Fonte jornalística, dado do Fogo Cruzado ou dois ou mais reportes independentes." },
  { id: "relato", titulo: "Não confirmado", texto: "Um reporte isolado. Aparece assim mesmo, com o selo, até alguém confirmar." },
];

const FONTES = ["Alerta Rio", "Fogo Cruzado", "G1 Rio", "OpenStreetMap", "Reportes de usuários"];

/** Elementos que entram na tela com animação quando aparecem na rolagem. */
const SELETOR_REVELAR = ".bv-secao__topo, .bv-grade > li:not(.passo), .para-voce, .fontes, .bv-cta__miolo";

/** Palavra por palavra, cada uma sobe com um pequeno atraso (título do topo). */
function Palavras({ texto, de = 0 }: { texto: string; de?: number }) {
  return (
    <>
      {texto.split(" ").map((p, i) => (
        <Fragment key={i}>
          <span className="palavra" style={{ ["--i" as string]: de + i }}>
            {p}
          </span>{" "}
        </Fragment>
      ))}
    </>
  );
}

/** Número que sobe de 0 até o valor quando aparece na tela. */
function Contador({ valor }: { valor: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.textContent = String(valor);
    if (valor === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.textContent = "0";
    let quadro = 0;
    const obs = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        obs.disconnect();
        const t0 = performance.now();
        const passo = (t: number) => {
          const p = Math.min(1, (t - t0) / 900);
          el.textContent = String(Math.round(valor * (1 - Math.pow(1 - p, 3))));
          if (p < 1) quadro = requestAnimationFrame(passo);
        };
        quadro = requestAnimationFrame(passo);
      },
      { threshold: 0.5 },
    );
    obs.observe(el);
    return () => {
      obs.disconnect();
      cancelAnimationFrame(quadro);
      el.textContent = String(valor);
    };
  }, [valor]);
  // A chave recria o elemento quando o valor muda: o React nunca mexe num texto que o efeito alterou.
  return <span key={valor} ref={ref} />;
}

const VOLTA_DA_ROTA_S = 10;

/** Ônibus de perfil, desenhado em traços simples (vira o "personagem" das animações). */
export function CorpoOnibus() {
  return (
    <>
      <rect x="2" y="4" width="68" height="26" rx="7" fill="#ff5cb8" />
      <rect x="8" y="9" width="12" height="10" rx="2" fill="#0e1116" />
      <rect x="24" y="9" width="12" height="10" rx="2" fill="#0e1116" />
      <rect x="40" y="9" width="12" height="10" rx="2" fill="#0e1116" />
      <rect x="56" y="9" width="10" height="10" rx="2" fill="#0e1116" />
      <rect x="2" y="22" width="68" height="3" fill="#0e1116" opacity="0.25" />
      <rect x="66" y="23" width="5" height="5" rx="1.5" fill="#fff" />
      <circle cx="18" cy="31" r="6" fill="#0a0b0d" stroke="#ff5cb8" strokeWidth="2" />
      <circle cx="54" cy="31" r="6" fill="#0a0b0d" stroke="#ff5cb8" strokeWidth="2" />
    </>
  );
}

/** Estrada do final da página: a cada travessia entra outro meio de transporte, sorteado, ora para um lado, ora para o outro. */
function VeiculoDaEstrada() {
  const [atual, setAtual] = useState<{ chave: number; modo: ModoId; direcao: "dir" | "esq" }>({ chave: 0, modo: "onibus", direcao: "dir" });
  return (
    <div
      key={atual.chave}
      className={`bv-cta__passa bv-cta__passa--${atual.direcao}`}
      onAnimationEnd={() =>
        setAtual((a) => ({
          chave: a.chave + 1,
          modo: MODOS[Math.floor(Math.random() * MODOS.length)].id,
          direcao: Math.random() < 0.5 ? "dir" : "esq",
        }))
      }
    >
      <Veiculo modo={atual.modo} className="bv-cta__veiculo" />
    </div>
  );
}

/** Ocorrências mais perto do que isso entram em "Para você". */
const RAIO_PARA_VOCE_KM = 5;

function distanciaEscrita(km: number): string {
  if (km < 1) return `a ${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`;
  return `a ${km.toFixed(1).replace(".", ",")} km`;
}

interface Props {
  bairro: string | null;
  onBairro: (slug: string | null) => void;
  onEntrar: (aba: Aba) => void;
  /** Escolhe o bairro e abre o mapa já com zoom nele. */
  onBairroRapido: (slug: string) => void;
  eventos: readonly Evento[];
  agora: Date | null;
  onVerNoMapa: (evento: Evento) => void;
  /** Meio de transporte escolhido (vale também para o "Como chegar" do mapa). */
  modo: ModoId;
  onModo: (modo: ModoId) => void;
  /** Localização em tempo real (a mesma do "Perto de mim" do app): a permissão só é pedida quando a pessoa clica. */
  localizacao: MinhaRegiao;
  /** Abre a conta (login, perfil e rotas padrão). */
  onAbrirConta: () => void;
  carregando: boolean;
  exemplo: boolean;
}

/** Primeira tela: o mapa só carrega depois que a pessoa escolhe entrar. */
export function Boasvindas({ bairro, onBairro, onEntrar, onBairroRapido, eventos, agora, onVerNoMapa, modo, onModo, localizacao, onAbrirConta, carregando, exemplo }: Props) {
  const [tema, alternarTema] = useTema();
  // O veículo da rota do topo troca a cada volta: carro, moto, bike, ônibus, metrô, VLT, trem e barca, em sequência.
  const [meioDaRota, setMeioDaRota] = useState(0);
  const noSubsolo = modo === "metro";
  // Carregamento preguiçoso: a imagem do subsolo só é baixada quando alguém passa o mouse no metrô, escolhe o metrô ou com o navegador ocioso.
  const [subsoloPronto, setSubsoloPronto] = useState(false);
  useEffect(() => {
    // Com o navegador sossegado (4 s depois da abertura) baixa a imagem sem atrapalhar a primeira tela.
    const id = window.setTimeout(() => setSubsoloPronto(true), 4000);
    return () => window.clearTimeout(id);
  }, []);
  const reduzido = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const { estado: estadoLocal, posicao: usuario, regiao: regiaoLocal } = localizacao;
  const ligada = estadoLocal === "ativo" || estadoLocal === "procurando";

  const porCategoria = useMemo(() => {
    const total: Record<string, number> = {};
    for (const e of eventos) total[e.categoria] = (total[e.categoria] ?? 0) + 1;
    return total;
  }, [eventos]);

  const maisNovos = useMemo(() => maisNovosPrimeiro(eventos), [eventos]);
  const recentes = maisNovos.slice(0, 3);
  const faixa = maisNovos.slice(0, 8);

  const bairrosEmAlta = useMemo(() => {
    const mapa = new Map<string, { nome: string; slug: string; n: number; tipos: EventoTipo[] }>();
    for (const e of eventos) {
      const slug = slugDoBairro(e.bairro);
      if (!bairroPorSlug(slug)) continue;
      const atual = mapa.get(slug) ?? { nome: e.bairro, slug, n: 0, tipos: [] };
      atual.n += 1;
      if (!atual.tipos.includes(e.tipo)) atual.tipos.push(e.tipo);
      mapa.set(slug, atual);
    }
    return [...mapa.values()].sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome, "pt-BR")).slice(0, 8);
  }, [eventos]);

  const pertoDeMim = useMemo(() => {
    if (!usuario) return [];
    return eventos
      .map((e) => ({ e, km: distanciaKm(usuario, [e.lat, e.lng]) }))
      .filter((x) => x.km <= RAIO_PARA_VOCE_KM)
      .sort((a, b) => a.km - b.km)
      .slice(0, 4);
  }, [eventos, usuario]);
  const meuBairro = regiaoLocal?.situacao === "dentro" ? regiaoLocal.bairro.nome : null;

  const raiz = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setInterval(() => setMeioDaRota((i) => (i + 1) % MODOS.length), VOLTA_DA_ROTA_S * 1000);
    return () => window.clearInterval(t);
  }, []);
  // Botão "voltar ao topo": aparece depois de rolar uma tela e meia.
  const [mostrarTopo, setMostrarTopo] = useState(false);
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const ao = () => setMostrarTopo(el.scrollTop > 700);
    el.addEventListener("scroll", ao, { passive: true });
    return () => el.removeEventListener("scroll", ao);
  }, []);
  function voltarAoTopo() {
    const reduz = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    raiz.current?.scrollTo({ top: 0, behavior: reduz ? "auto" : "smooth" });
  }

  // ScrollTrigger (GSAP): tudo aparece de acordo com a rolagem. A biblioteca é carregada depois da primeira tela.
  // Com "reduzir movimento" nada é animado e o conteúdo já aparece inteiro.
  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    let vivo = true;
    let desfazer = () => {};
    // O GSAP só carrega com o navegador sossegado: as animações de rolagem são de baixo da dobra e não podem atrasar a primeira tela.
    const cancelarEspera = quandoOcioso(() => void (async () => {
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
      if (!vivo) return;
      gsap.registerPlugin(ScrollTrigger);
      const scroller = el;
      const mm = gsap.matchMedia();

      mm.add("(prefers-reduced-motion: no-preference)", () => {
        // 1) Cada bloco entra conforme você rola: o progresso da animação acompanha a posição da barra de rolagem.
        gsap.utils.toArray<HTMLElement>(SELETOR_REVELAR, el).forEach((alvo) => {
          gsap.fromTo(
            alvo,
            { autoAlpha: 0, y: 56 },
            { autoAlpha: 1, y: 0, ease: "none", scrollTrigger: { trigger: alvo, scroller, start: "top 95%", end: "top 68%", scrub: 0.5 } },
          );
        });
        // 2) Paralaxe: o fundo desce mais devagar que a página, o painel sobe um pouco.
        gsap.to(".fundo-mover", { yPercent: 6, ease: "none", scrollTrigger: { trigger: ".bv-hero", scroller, start: "top top", end: "bottom top", scrub: true } });
        gsap.to(".bv-painel", { y: -36, ease: "none", scrollTrigger: { trigger: ".bv-hero", scroller, start: "top top", end: "bottom top", scrub: true } });
        // 3) Animações do topo só rodam enquanto aparecem na tela.
        gsap.utils.toArray<HTMLElement>(".bv-hero, .ticker, .radar, .bv-cta", el).forEach((alvo) => {
          ScrollTrigger.create({
            trigger: alvo,
            scroller,
            start: "top bottom",
            end: "bottom top",
            onToggle: (self) => {
              alvo.classList.toggle("parado-fora", !self.isActive);
              alvo.querySelectorAll("svg").forEach((s) => (self.isActive ? s.unpauseAnimations() : s.pauseAnimations()));
            },
          });
        });
      });

      // "Como funciona": os passos entram um depois do outro conforme a rolagem. Sem fixar a seção na tela
      // (fixar dentro de uma área rolável trava a rolagem), só com atrasos diferentes para cada passo.
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.utils.toArray<HTMLElement>("#bv-como .passo", el).forEach((alvo, i) => {
          gsap.fromTo(
            alvo,
            { autoAlpha: 0, y: 60 },
            { autoAlpha: 1, y: 0, ease: "none", scrollTrigger: { trigger: "#bv-como", scroller, start: `top ${92 - i * 9}%`, end: `top ${60 - i * 9}%`, scrub: true } },
          );
        });
      });

      // Menu: o link da seção que está na tela fica marcado (vale também com "reduzir movimento").
      const ligacoes = new Map<string, HTMLAnchorElement>();
      el.querySelectorAll<HTMLAnchorElement>(".bv-nav__links a").forEach((a) => ligacoes.set(a.getAttribute("href")?.slice(1) ?? "", a));
      const criados = [...ligacoes.keys()].flatMap((id) => {
        const secao = el.querySelector<HTMLElement>(`#${id}`);
        if (!secao) return [];
        return [
          ScrollTrigger.create({
            trigger: secao,
            scroller,
            start: "top 55%",
            end: "bottom 55%",
            onToggle: (self) => ligacoes.get(id)?.classList.toggle("ativo", self.isActive),
          }),
        ];
      });

      desfazer = () => {
        criados.forEach((t) => t.kill());
        mm.revert();
      };
    })());
    return () => {
      vivo = false;
      cancelarEspera();
      desfazer();
    };
    // Recria quando as ocorrências chegam: as seções que dependem delas passam a existir.
  }, [carregando]);

  const total = eventos.length;
  const status = carregando ? "Carregando as ocorrências…" : `${total} ${total === 1 ? "ocorrência ativa" : "ocorrências ativas"} no Rio agora${exemplo ? " · avisos de exemplo" : ""}`;

  return (
    <div className="boasvindas" ref={raiz}>
      {/* Fundo: o Rio à noite; ao escolher metrô, a cena troca para o corte do subsolo. */}
      <div className={`boasvindas__fundo${noSubsolo ? " boasvindas__fundo--subsolo" : ""}`} aria-hidden="true">
        <div className="fundo-mover">
          <div className="fundo-img fundo-img--noite" />
          <div className={`fundo-img fundo-img--subsolo${subsoloPronto || noSubsolo ? " fundo-img--pronto" : ""}`} />
        </div>
      </div>

      <header className="bv-nav">
        <div className="bv-nav__miolo">
          <button type="button" className="bv-logo" aria-label="Tô saindo: voltar ao início da página" onClick={voltarAoTopo}>
            <Logotipo className="marca-logo" />
          </button>
          <nav aria-label="Seções da página inicial" className="bv-nav__links">
            <a href="#bv-agora">Agora</a>
            <a href="#bv-para-voce">Para você</a>
            <a href="#bv-bairros">Bairros</a>
            <a href="#bv-como">Como funciona</a>
            <a href="#bv-celular">Teste no celular</a>
          </nav>
          <button type="button" className="botao botao--led botao--pequeno" onClick={() => onEntrar("mapa")}>
            <Icone id="mapa" />
            Abrir o mapa
          </button>
          <button type="button" className="botao-icone" aria-label="Minha conta e rotas" onClick={onAbrirConta}>
            <Icone id="conta" />
          </button>
          <button type="button" className="botao-icone" onClick={alternarTema} aria-label={tema === "claro" ? "Mudar para o tema escuro" : "Mudar para o tema claro"}>
            <Icone id={tema === "claro" ? "lua" : "sol"} />
          </button>
        </div>
      </header>

      <main id="conteudo">
        <section className="bv-hero" aria-labelledby="bv-titulo">
          <svg className="bv-hero__rota" viewBox="0 0 600 420" aria-hidden="true" focusable="false">
            <path className="bv-hero__rota-fundo" d="M30 360 C 150 330, 170 190, 290 210 S 430 330, 520 120" />
            <path id="bv-rota" className="bv-hero__rota-linha" d="M30 360 C 150 330, 170 190, 290 210 S 430 330, 520 120" />
            <circle cx="30" cy="360" r="13" className="bv-hero__ponto" />
            <circle cx="520" cy="120" r="13" className="bv-hero__ponto" />
            {!reduzido && (
              <g key={meioDaRota}>
                <animateMotion dur={`${VOLTA_DA_ROTA_S}s`} repeatCount="indefinite">
                  <mpath href="#bv-rota" />
                </animateMotion>
                <VeiculoNoSvg modo={MODOS[meioDaRota].id} escala={0.75} />
              </g>
            )}
          </svg>
          <div className="bv-container bv-hero__grade">
            <div className="bv-hero__texto">
              <p className="bv-selo">
                <span className="bv-selo__ponto" aria-hidden="true" />
                {status}
              </p>
              <h1 id="bv-titulo" className="bv-hero__titulo">
                <Palavras texto="O que está acontecendo no Rio," />
                <span className="bv-hero__destaque">
                  <Palavras texto="agora." de={6} />
                </span>
              </h1>
              <p className="bv-hero__sub">
                Um mapa colaborativo do que rola na cidade: trânsito, chuva, tiroteio, árvore caída, luz queimada. Cada aviso mostra a
                fonte, o horário e o quanto dá para confiar.
              </p>
              <div className="bv-hero__acoes">
                <div className="bv-hero__bairro">
                  <SeletorBairro valor={bairro} onMudar={onBairro} />
                </div>
                <button type="button" className="botao botao--led" onClick={() => onEntrar("mapa")}>
                  <Icone id="mapa" />
                  Ver o mapa
                </button>
                <button type="button" className="botao botao--escuro" onClick={() => onEntrar("feed")}>
                  <Icone id="feed" />
                  Lista de alertas
                </button>
              </div>

              <div className="modos-hero" role="radiogroup" aria-label="Como você vai">
                <p className="modos-hero__titulo">Como você vai?</p>
                <div className="modos-hero__lista">
                  {MODOS.map((m) => (
                    <button key={m.id} type="button" role="radio" aria-checked={modo === m.id} className="modo-chip" onClick={() => onModo(m.id)} onPointerEnter={m.id === "metro" ? () => setSubsoloPronto(true) : undefined}>
                      <Icone id={m.id} />
                      {m.rotulo}
                    </button>
                  ))}
                </div>
                {noSubsolo && (
                  <p className="modos-hero__nota">
                    Por baixo da cidade.{" "}
                    <button type="button" className="link-botao" onClick={() => onModo("carro")}>
                      Voltar à superfície
                    </button>
                  </p>
                )}
              </div>
            </div>

            <div className="bv-painel" id="bv-agora">
              <Letreiro parado={reduzido} />
              <ul className="numeros">
                {RESUMO_CATEGORIAS.map((c) => (
                  <li key={c.categoria} className="numero" style={{ ["--cor" as string]: COR_CATEGORIA[c.categoria] }}>
                    <span className="numero__caixa">
                      <Icone id={c.icone} />
                    </span>
                    <strong className="numero__valor">
                      <Contador valor={porCategoria[c.categoria] ?? 0} />
                    </strong>
                    <span className="numero__rotulo">{ROTULO_CATEGORIA[c.categoria]}</span>
                    <span className="numero__frase">{c.frase}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {faixa.length > 0 && (
          <div className="ticker" aria-hidden="true">
            <div className="ticker__faixa">
              {[0, 1].map((copia) => (
                <div className="ticker__grupo" key={copia}>
                  {faixa.map((e) => (
                    <span className="ticker__item" key={`${copia}-${e.id}`} style={{ ["--cor" as string]: COR_CATEGORIA[e.categoria] }}>
                      <i className="ticker__ponto" />
                      {TIPOS[e.tipo].rotulo} · {e.bairro} · {agora ? haQuanto(e.inicio, agora) : horaDoRio(e.inicio)}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}

        <section className="bv-secao" id="bv-tudo" aria-labelledby="bv-tudo-t">
          <div className="bv-container">
            <div className="bv-secao__topo bv-secao__topo--centro">
              <div>
                <p className="bv-olho">Tudo em um só lugar</p>
                <h2 id="bv-tudo-t" className="bv-titulo bv-titulo--grande">
                  Mobilidade, chuva, segurança e notícias. <span>Tudo agora, num lugar só.</span>
                </h2>
              </div>
              <p className="bv-secao__apoio">Chega de abrir quatro apps e dois grupos de WhatsApp para saber se dá para sair de casa.</p>
            </div>
            <ul className="bv-grade bv-grade--4">
              {TUDO.map((t) => (
                <li key={t.titulo} className="tudo-card" style={{ ["--cor" as string]: COR_CATEGORIA[t.categoria] }}>
                  <span className="tudo-card__caixa">
                    <Icone id={t.icone} />
                  </span>
                  <h3 className="tudo-card__titulo">{t.titulo}</h3>
                  <p className="tudo-card__texto">{t.texto}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {recentes.length > 0 && (
          <section className="bv-secao" aria-labelledby="bv-recentes">
            <div className="bv-container">
              <div className="bv-secao__topo">
                <div>
                  <p className="bv-olho">Ao vivo</p>
                  <h2 id="bv-recentes" className="bv-titulo">
                    Últimos avisos
                  </h2>
                </div>
                <button type="button" className="botao botao--escuro botao--pequeno" onClick={() => onEntrar("feed")}>
                  Ver todos
                </button>
              </div>
              <ul className="bv-grade bv-grade--3">
                {recentes.map((e) => (
                  <li key={e.id}>
                    <CartaoOcorrencia
                      evento={e}
                      agora={agora}
                      compacto
                      acoes={
                        <button type="button" className="botao botao--contorno botao--pequeno" onClick={() => onVerNoMapa(e)}>
                          Ver no mapa
                        </button>
                      }
                    />
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        <section className="bv-secao" id="bv-para-voce" aria-labelledby="bv-pv-t">
          <div className="bv-container">
            <div className="para-voce">
              <div className="para-voce__texto">
                <p className="bv-olho bv-olho--rota">Perto de você</p>
                <h2 id="bv-pv-t" className="bv-titulo">
                  Para você
                </h2>
                <p className="bv-secao__apoio">
                  {estadoLocal === "negado"
                    ? "Sem permissão de localização. Escolha um bairro no topo: tudo segue funcionando."
                    : estadoLocal === "indisponivel"
                      ? "Este aparelho não informa a localização. Escolha um bairro no topo."
                      : estadoLocal === "procurando"
                        ? "Procurando a sua localização…"
                        : regiaoLocal?.situacao === "fora-do-rio"
                          ? "Você parece estar fora do Rio de Janeiro. O app cobre só a cidade."
                          : meuBairro
                            ? `Você está perto de ${meuBairro}. Mostramos o que está a até ${RAIO_PARA_VOCE_KM} km e o mapa acompanha onde você está.`
                            : "Ative a localização e veja só o que está acontecendo perto de onde você está. Ela fica no seu aparelho e não é enviada a ninguém."}
                </p>
                <button type="button" className={ligada ? "botao botao--escuro" : "botao botao--led"} onClick={ligada ? localizacao.desligar : localizacao.ligar}>
                  <Icone id="local" />
                  {ligada ? "Parar de usar minha localização" : "Usar minha localização"}
                </button>
              </div>

              <div className="para-voce__lista">
                {!usuario ? (
                  <div className="radar" aria-hidden="true">
                    <span className="radar__anel radar__anel--1" />
                    <span className="radar__anel radar__anel--2" />
                    <span className="radar__anel radar__anel--3" />
                    <span className="radar__pin">
                      <Icone id="pin" />
                    </span>
                  </div>
                ) : pertoDeMim.length === 0 ? (
                  <p className="para-voce__vazio">Nenhuma ocorrência ativa a menos de {RAIO_PARA_VOCE_KM} km de você agora. Sem dados, a gente não inventa.</p>
                ) : (
                  <ul className="para-voce__cartoes">
                    {pertoDeMim.map(({ e, km }) => (
                      <li key={e.id}>
                        <CartaoOcorrencia
                          evento={e}
                          agora={agora}
                          compacto
                          acoes={
                            <>
                              <span className="distancia">{distanciaEscrita(km)}</span>
                              <button type="button" className="botao botao--contorno botao--pequeno" onClick={() => onVerNoMapa(e)}>
                                Ver no mapa
                              </button>
                            </>
                          }
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </section>

        {bairrosEmAlta.length > 0 && (
          <section className="bv-secao bv-secao--faixa" id="bv-bairros" aria-labelledby="bv-bairros-t">
            <div className="bv-container">
              <div className="bv-secao__topo">
                <div>
                  <p className="bv-olho">Bairros</p>
                  <h2 id="bv-bairros-t" className="bv-titulo">
                    Explore por bairro
                  </h2>
                </div>
                <p className="bv-secao__apoio">Toque num bairro e o mapa chega perto das ocorrências dele.</p>
              </div>
              <ul className="bv-grade bv-grade--4">
                {bairrosEmAlta.map((b) => (
                  <li key={b.slug}>
                    <button type="button" className="bairro-card" onClick={() => onBairroRapido(b.slug)}>
                      <span className="bairro-card__topo">
                        <span className="bairro-card__n">
                          <Contador valor={b.n} />
                        </span>
                        <span className="bairro-card__seta" aria-hidden="true">
                          →
                        </span>
                      </span>
                      <span className="bairro-card__nome">{b.nome}</span>
                      <span className="bairro-card__rotulo">{b.n === 1 ? "ocorrência ativa" : "ocorrências ativas"}</span>
                      <span className="bairro-card__tipos" aria-hidden="true">
                        {b.tipos.slice(0, 4).map((t) => (
                          <Icone key={t} id={t} style={{ color: COR_CATEGORIA[categoriaDo(t)] }} />
                        ))}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}

        {/* A caixa isola a seção fixa pelo ScrollTrigger: ele a envolve em outro elemento, e o React não pode perder a referência. */}
        <div className="bv-pin-caixa">
        <section className="bv-secao" id="bv-como" aria-labelledby="bv-como-t">
          <div className="bv-container">
            <div className="bv-secao__topo">
              <div>
                <p className="bv-olho">Passo a passo</p>
                <h2 id="bv-como-t" className="bv-titulo">
                  Como funciona
                </h2>
              </div>
            </div>
            <ol className="bv-grade bv-grade--3 passos">
              {PASSOS.map((p, i) => (
                <li key={p.titulo} className="passo">
                  <div className="passo__topo">
                    <span className="passo__caixa">
                      <Icone id={p.icone} />
                    </span>
                    <span className="passo__numero" aria-hidden="true">
                      0{i + 1}
                    </span>
                  </div>
                  <h3 className="passo__titulo">{p.titulo}</h3>
                  <p className="passo__texto">{p.texto}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>
        </div>

        <section className="bv-secao bv-secao--faixa" aria-labelledby="bv-conf-t">
          <div className="bv-container">
            <div className="bv-secao__topo">
              <div>
                <p className="bv-olho">Confiança</p>
                <h2 id="bv-conf-t" className="bv-titulo">
                  Cada aviso diz o quanto dá para confiar
                </h2>
              </div>
            </div>
            <ul className="bv-grade bv-grade--3">
              {CONFIANCAS.map((c) => (
                <li key={c.id} className="confianca-card">
                  <IconeConfianca confianca={c.id} className="confianca-card__icone" />
                  <h3 className="confianca-card__titulo">{c.titulo}</h3>
                  <p className="confianca-card__texto">{c.texto}</p>
                </li>
              ))}
            </ul>
            <ul className="fontes" aria-label="Fontes dos dados">
              {FONTES.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </div>
        </section>

        <section className="bv-secao" id="bv-celular" aria-labelledby="bv-celular-t">
          <div className="bv-container">
            <AparelhoDemo />
          </div>
        </section>

        <section className="bv-cta" aria-labelledby="bv-cta-t">
          <div className="bv-cta__estrada" aria-hidden="true">
            <VeiculoDaEstrada />
          </div>
          <div className="bv-container bv-cta__miolo">
            <div>
              <h2 id="bv-cta-t" className="bv-cta__titulo">
                Tá saindo? Veja antes.
              </h2>
              <p className="bv-cta__sub">Dois toques e você sabe como está o seu bairro e o seu caminho.</p>
            </div>
            <div className="bv-hero__acoes">
              <button type="button" className="botao botao--led" onClick={() => onEntrar("mapa")}>
                <Icone id="mapa" />
                Abrir o mapa
              </button>
              <button type="button" className="botao botao--escuro" onClick={() => onEntrar("feed")}>
                <Icone id="feed" />
                Lista de alertas
              </button>
            </div>
          </div>
        </section>
      </main>

      <footer className="bv-rodape">
        <div className="bv-container bv-rodape__grade">
          <div>
            <Logotipo className="marca-logo" />
            <p>Só a cidade do Rio de Janeiro. Avisos marcados como “exemplo” são fictícios.</p>
          </div>
          <p>
            <strong>Sem rótulo de perigo</strong>
            <br />
            Falamos de eventos datados, que expiram. Nunca marcamos bairro ou comunidade como perigoso.
          </p>
          <p>
            <strong>Em risco real</strong>
            <br />
            Ligue 190 (polícia) ou 193 (bombeiros). Mapa: © colaboradores do OpenStreetMap e OpenFreeMap.
          </p>
        </div>
        <div className="bv-container bv-rodape__fim">
          <span>© {new Date().getFullYear()} Tô Saindo · Rio de Janeiro</span>
          <span>Feito no hackathon, com dados abertos.</span>
        </div>
      </footer>

      {mostrarTopo && (
        <button type="button" className="bv-topo" onClick={voltarAoTopo} aria-label="Voltar ao topo da página">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 19V5M5 12l7-7 7 7" />
          </svg>
        </button>
      )}

      <div className="bv-barra">
        <button type="button" className="botao botao--led" onClick={() => onEntrar("mapa")}>
          <Icone id="mapa" />
          Mapa
        </button>
        <button type="button" className="botao botao--escuro" onClick={() => onEntrar("feed")}>
          <Icone id="feed" />
          Alertas
        </button>
      </div>
    </div>
  );
}
