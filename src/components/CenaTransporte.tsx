import type { ReactNode } from "react";
import type { ModoId } from "@/lib/modos";

/**
 * Cena animada do meio de transporte escolhido (metrô por baixo da terra, barca na baía, trem nos trilhos...).
 * É ambiente: não mostra horário nem trajeto real. Quem pede "reduzir movimento" vê a cena parada (ver globals.css).
 */

const LED = "#ff5cb8";
const FUNDO = "#0e1116";

/** Repete o desenho a cada `periodo` e desliza um período inteiro por volta: dá o efeito de cenário passando. */
function Rola({ periodo, duracao, y = 0, children }: { periodo: number; duracao: number; y?: number; children: ReactNode }) {
  const n = Math.ceil(400 / periodo) + 1;
  return (
    <g className="rola" style={{ ["--p" as string]: `${periodo}px`, ["--d" as string]: `${duracao}s` }}>
      {Array.from({ length: n }, (_, i) => (
        <g key={i} transform={`translate(${i * periodo} ${y})`}>
          {children}
        </g>
      ))}
    </g>
  );
}

/** Ônibus de perfil usado na cena de ônibus e BRT. */
function CorpoOnibus() {
  return (
    <>
      <rect x="2" y="4" width="68" height="26" rx="7" fill={LED} />
      <rect x="8" y="9" width="12" height="10" rx="2" fill={FUNDO} />
      <rect x="24" y="9" width="12" height="10" rx="2" fill={FUNDO} />
      <rect x="40" y="9" width="12" height="10" rx="2" fill={FUNDO} />
      <rect x="56" y="9" width="10" height="10" rx="2" fill={FUNDO} />
      <rect x="2" y="22" width="68" height="3" fill={FUNDO} opacity="0.25" />
      <rect x="66" y="23" width="5" height="5" rx="1.5" fill="#fff" />
      <circle cx="18" cy="31" r="6" fill="#0a0b0d" stroke={LED} strokeWidth="2" />
      <circle cx="54" cy="31" r="6" fill="#0a0b0d" stroke={LED} strokeWidth="2" />
    </>
  );
}

function Roda({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="#0a0b0d" stroke={LED} strokeWidth="2" />
      <g className="gira">
        <path d={`M${cx - r + 2} ${cy}H${cx + r - 2}M${cx} ${cy - r + 2}V${cy + r - 2}`} stroke={LED} strokeWidth="1.5" />
      </g>
    </g>
  );
}

function Predios({ cor = "#1b2027" }: { cor?: string }) {
  return (
    <>
      <rect x="0" y="52" width="28" height="40" fill={cor} />
      <rect x="32" y="34" width="26" height="58" fill={cor} />
      <rect x="62" y="58" width="34" height="34" fill={cor} />
      <rect x="100" y="42" width="24" height="50" fill={cor} />
      <rect x="38" y="42" width="4" height="4" fill={LED} opacity="0.7" />
      <rect x="48" y="52" width="4" height="4" fill={LED} opacity="0.5" />
      <rect x="106" y="52" width="4" height="4" fill={LED} opacity="0.7" />
    </>
  );
}

function Estrada() {
  return (
    <>
      <rect x="0" y="88" width="400" height="32" fill="#20242b" />
      <rect x="0" y="88" width="400" height="2" fill="#3a3f48" />
      <Rola periodo={44} duracao={0.6}>
        <rect x="0" y="104" width="22" height="3" fill={LED} />
      </Rola>
    </>
  );
}

function Carro() {
  return (
    <>
      <Rola periodo={130} duracao={16}>
        <Predios />
      </Rola>
      <Estrada />
      <g transform="translate(150 60)"><g className="quica">
        <rect x="0" y="12" width="70" height="18" rx="6" fill={LED} />
        <path d="M14 12 22 2H46L56 12Z" fill={LED} />
        <path d="M20 12 25 5H34V12ZM37 12V5H45L52 12Z" fill={FUNDO} />
        <rect x="66" y="18" width="4" height="4" fill="#fff" />
        <Roda cx={16} cy={31} r={7} />
        <Roda cx={54} cy={31} r={7} />
      </g></g>
    </>
  );
}

function Moto() {
  return (
    <>
      <Rola periodo={130} duracao={9}>
        <Predios />
      </Rola>
      <Estrada />
      <g transform="translate(160 56)"><g className="quica quica--rapido">
        <path d="M10 28 22 14H36L46 28M36 14 42 8" stroke={LED} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="28" cy="3" r="5" fill={LED} />
        <path d="M22 14 28 7 34 13" stroke={LED} strokeWidth="3" fill="none" strokeLinecap="round" />
        <rect x="46" y="22" width="4" height="4" fill="#fff" />
        <Roda cx={10} cy={28} r={9} />
        <Roda cx={46} cy={28} r={9} />
      </g></g>
    </>
  );
}

function Bike() {
  return (
    <>
      <rect x="0" y="62" width="400" height="26" fill="#0f2a40" />
      <Rola periodo={50} duracao={2.2} y={68}>
        <path d="M0 6Q12 0 25 6T50 6" stroke="#38bdf8" strokeWidth="1.5" fill="none" opacity="0.6" />
      </Rola>
      <Rola periodo={120} duracao={7}>
        <path d="M30 88V54M30 54 14 46M30 54 46 46M30 62 18 58M30 62 44 58" stroke="#2a4a2a" strokeWidth="3" fill="none" strokeLinecap="round" />
      </Rola>
      <rect x="0" y="88" width="400" height="32" fill="#2a2f36" />
      <rect x="0" y="88" width="400" height="3" fill="#3dbe63" />
      <Rola periodo={40} duracao={0.9}>
        <rect x="0" y="106" width="20" height="3" fill="#ff2bd6" opacity="0.8" />
      </Rola>
      <g transform="translate(160 62)"><g className="quica">
        <path d="M10 28 24 14H38L48 28M24 14 30 28 38 14" stroke={LED} strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="30" cy="1" r="5" fill={LED} />
        <path d="M29 6 26 14" stroke={LED} strokeWidth="3" strokeLinecap="round" />
        <Roda cx={10} cy={28} r={10} />
        <Roda cx={48} cy={28} r={10} />
      </g></g>
    </>
  );
}

function Onibus() {
  return (
    <>
      <Rola periodo={130} duracao={14}>
        <Predios />
      </Rola>
      <rect x="0" y="88" width="400" height="32" fill="#20242b" />
      <rect x="0" y="88" width="400" height="2" fill="#3a3f48" />
      <Rola periodo={44} duracao={0.7}>
        <rect x="0" y="104" width="22" height="3" fill="#EDEFF2" opacity="0.7" />
      </Rola>
      <Rola periodo={200} duracao={3.2}>
        <rect x="60" y="56" width="3" height="32" fill="#5a606b" />
        <rect x="52" y="50" width="19" height="9" rx="2" fill={LED} />
      </Rola>
      <g transform="translate(150 54) scale(1.15)"><g className="quica">
        <CorpoOnibus />
      </g></g>
    </>
  );
}

/** Metrô: corte da cidade, com a rua em cima e o trem passando pelo túnel, debaixo da terra. */
function Metro() {
  return (
    <>
      <rect width="400" height="120" fill="#0d1015" />
      <Rola periodo={130} duracao={22} y={-6}>
        <Predios cor="#161b22" />
      </Rola>
      <rect x="0" y="30" width="400" height="90" fill="#1b1510" />
      <rect x="0" y="28" width="400" height="3" fill={LED} opacity="0.8" />
      <Rola periodo={70} duracao={12}>
        <ellipse cx="10" cy="40" rx="8" ry="3" fill="#2a2018" />
        <ellipse cx="46" cy="114" rx="10" ry="3" fill="#2a2018" />
        <ellipse cx="30" cy="112" rx="5" ry="2" fill="#241a12" />
      </Rola>
      <rect x="-10" y="50" width="420" height="56" rx="12" fill="#07080a" stroke="#2a2f36" strokeWidth="2" />
      <Rola periodo={28} duracao={0.9}>
        <rect x="0" y="54" width="2" height="44" fill="#14171c" />
      </Rola>
      <Rola periodo={56} duracao={1.1}>
        <rect x="0" y="55" width="18" height="3" rx="1.5" fill="#ffe14d" opacity="0.85" />
      </Rola>
      <rect x="0" y="98" width="400" height="3" fill="#5a606b" />
      <Rola periodo={16} duracao={0.35}>
        <rect x="0" y="101" width="8" height="3" fill="#2a2f36" />
      </Rola>
      <g transform="translate(110 64)"><g className="vibra">
        {[0, 94].map((x) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <rect width="90" height="32" rx="8" fill="#cfd6e0" />
            <rect y="20" width="90" height="4" fill="#4d9bff" />
            {[8, 28, 48, 68].map((w) => (
              <rect key={w} x={w} y="6" width="14" height="10" rx="2" fill="#ffe14d" opacity="0.9" />
            ))}
            <rect x="14" y="31" width="14" height="4" fill="#0a0b0d" />
            <rect x="62" y="31" width="14" height="4" fill="#0a0b0d" />
          </g>
        ))}
      </g></g>
      <text x="392" y="18" textAnchor="end" className="cena__rotulo">
        SUBSOLO
      </text>
    </>
  );
}

function Vlt() {
  return (
    <>
      <Rola periodo={150} duracao={20}>
        <rect x="0" y="36" width="120" height="62" fill="#1b2027" />
        <path d="M14 98V74a10 10 0 0 1 20 0v24M50 98V74a10 10 0 0 1 20 0v24M86 98V74a10 10 0 0 1 20 0v24" fill="#0e1116" />
        <rect x="0" y="36" width="120" height="3" fill="#2a2f36" />
      </Rola>
      <rect x="0" y="21" width="400" height="2" fill="#5a606b" />
      <Rola periodo={160} duracao={3.4}>
        <rect x="70" y="21" width="3" height="78" fill="#3a3f48" />
      </Rola>
      <rect x="0" y="98" width="400" height="22" fill="#20242b" />
      <rect x="0" y="98" width="400" height="3" fill="#5a606b" />
      <Rola periodo={24} duracao={0.8}>
        <rect x="0" y="105" width="10" height="3" fill="#2a2f36" />
      </Rola>
      <g transform="translate(140 58)"><g className="vibra">
        <path d="M60 0 52-18 70-36" stroke="#cfd6e0" strokeWidth="2" fill="none" strokeLinejoin="round" />
        <circle className="faisca" cx="70" cy="-36" r="3" fill="#ffe14d" />
        <rect width="120" height="38" rx="9" fill="#e6e9ee" />
        <rect y="22" width="120" height="5" fill="#3dbe63" />
        {[8, 30, 52, 74, 96].map((x) => (
          <rect key={x} x={x} y="7" width="16" height="11" rx="2" fill="#1f2a38" />
        ))}
        <circle cx="22" cy="40" r="5" fill="#0a0b0d" />
        <circle cx="98" cy="40" r="5" fill="#0a0b0d" />
      </g></g>
    </>
  );
}

function Trem() {
  return (
    <>
      <Rola periodo={260} duracao={32}>
        <path d="M0 100 40 46 70 70 110 28 150 72 190 54 230 90 260 100Z" fill="#151a21" />
      </Rola>
      <rect x="0" y="40" width="400" height="1.5" fill="#3a3f48" />
      <Rola periodo={100} duracao={1.6}>
        <rect x="40" y="38" width="3" height="60" fill="#3a3f48" />
        <rect x="32" y="38" width="19" height="3" fill="#3a3f48" />
      </Rola>
      <rect x="0" y="98" width="400" height="22" fill="#1a1d23" />
      <rect x="0" y="100" width="400" height="3" fill="#5a606b" />
      <Rola periodo={18} duracao={0.4}>
        <rect x="0" y="105" width="10" height="4" fill="#2a2f36" />
      </Rola>
      <g transform="translate(50 64)"><g className="vibra">
        <path d="M0 8H72L88 22V34H0Z" fill="#cfd6e0" />
        <rect y="22" width="88" height="4" fill="#ff8a3d" />
        <path d="M60 10H76L82 20H60Z" fill={FUNDO} />
        {[10, 28, 44].map((x) => (
          <rect key={x} x={x} y="12" width="12" height="8" rx="2" fill="#ffe14d" opacity="0.85" />
        ))}
        {[94, 178].map((x) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <rect y="8" width="80" height="26" rx="5" fill="#cfd6e0" />
            <rect y="22" width="80" height="4" fill="#ff8a3d" />
            {[8, 26, 44, 62].map((w) => (
              <rect key={w} x={w} y="12" width="12" height="8" rx="2" fill="#ffe14d" opacity="0.85" />
            ))}
          </g>
        ))}
        <circle cx="16" cy="36" r="4" fill="#0a0b0d" />
        <circle cx="72" cy="36" r="4" fill="#0a0b0d" />
      </g></g>
    </>
  );
}

function Barca() {
  return (
    <>
      <rect width="400" height="120" fill="#0d1520" />
      <circle cx="338" cy="26" r="10" fill="#ffe14d" opacity="0.9" />
      <Rola periodo={300} duracao={40}>
        <path d="M0 74Q40 18 84 52Q104 40 124 58Q156 30 196 70L300 74Z" fill="#131b25" />
      </Rola>
      <rect x="0" y="70" width="400" height="50" fill="#0f2a40" />
      <Rola periodo={50} duracao={1.8} y={76}>
        <path d="M0 6Q12 0 25 6T50 6" stroke="#38bdf8" strokeWidth="1.5" fill="none" opacity="0.65" />
      </Rola>
      <Rola periodo={50} duracao={2.6} y={96}>
        <path d="M0 6Q12 0 25 6T50 6" stroke="#38bdf8" strokeWidth="1.5" fill="none" opacity="0.4" />
      </Rola>
      <g transform="translate(140 50)"><g className="balanca">
        <path d="M0 22H112L98 40H14Z" fill="#e6e9ee" />
        <rect x="6" y="28" width="100" height="4" fill={LED} />
        <rect x="26" y="6" width="58" height="16" rx="3" fill="#e6e9ee" />
        {[32, 46, 60, 74].map((x) => (
          <rect key={x} x={x} y="10" width="9" height="8" rx="1.5" fill="#1f2a38" />
        ))}
        <rect x="52" y="-6" width="12" height="12" fill={LED} />
        <circle className="fumaca" cx="58" cy="-10" r="4" fill="#aab0ba" />
        <circle className="fumaca fumaca--2" cx="58" cy="-10" r="3" fill="#aab0ba" />
      </g></g>
    </>
  );
}

const CENAS: Record<ModoId, { desenho: () => ReactNode; legenda: string }> = {
  carro: { desenho: Carro, legenda: "Pela pista, no ritmo do trânsito" },
  moto: { desenho: Moto, legenda: "Costurando a pista" },
  bike: { desenho: Bike, legenda: "Pela ciclovia da orla" },
  onibus: { desenho: Onibus, legenda: "Pela faixa do ônibus e do BRT" },
  metro: { desenho: Metro, legenda: "Por baixo da cidade" },
  vlt: { desenho: Vlt, legenda: "Pelos trilhos do Centro" },
  trem: { desenho: Trem, legenda: "Pelos trilhos do subúrbio" },
  barca: { desenho: Barca, legenda: "Cruzando a baía" },
};

/** Cena do meio escolhido. A chave recria a cena ao trocar de meio, e a entrada se repete. */
export function CenaTransporte({ modo }: { modo: ModoId }) {
  const { desenho: Desenho, legenda } = CENAS[modo];
  return (
    <figure key={modo} className={`cena cena--${modo}`}>
      <svg viewBox="0 0 400 120" preserveAspectRatio="xMidYMid slice" role="img" aria-label={`Ilustração animada: ${legenda}`}>
        <rect width="400" height="120" fill="#0d1015" />
        <Desenho />
      </svg>
      <figcaption className="cena__legenda">{legenda}</figcaption>
    </figure>
  );
}
