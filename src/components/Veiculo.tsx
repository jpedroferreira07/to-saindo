import type { ReactNode } from "react";
import type { ModoId } from "@/lib/modos";

const LED = "#ff5cb8";
const FUNDO = "#0e1116";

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

function Janelas({ xs, y, w, h, cor = FUNDO }: { xs: number[]; y: number; w: number; h: number; cor?: string }) {
  return (
    <>
      {xs.map((x) => (
        <rect key={x} x={x} y={y} width={w} height={h} rx="2" fill={cor} opacity="0.92" />
      ))}
    </>
  );
}

interface Desenho {
  caixa: [number, number];
  /** Largura na tela, em px: os meios compridos (metrô, trem) precisam de mais espaço. */
  largura: number;
  corpo: ReactNode;
}

/** Os 8 meios de lado, virados para a direita. Para a esquerda o contêiner espelha com CSS. */
const DESENHOS: Record<ModoId, Desenho> = {
  carro: {
    caixa: [74, 42],
    largura: 130,
    corpo: (
      <>
        <rect x="2" y="16" width="68" height="18" rx="6" fill={LED} />
        <path d="M16 16 24 5H46L56 16Z" fill={LED} />
        <path d="M22 16 27 8H35V16ZM38 16V8H45L52 16Z" fill={FUNDO} />
        <rect x="66" y="22" width="5" height="4" fill="#fff" />
        <Roda cx={17} cy={35} r={7} />
        <Roda cx={55} cy={35} r={7} />
      </>
    ),
  },
  moto: {
    caixa: [62, 42],
    largura: 104,
    corpo: (
      <>
        <path d="M10 31 22 17H38L50 31M38 17 44 10" stroke={LED} strokeWidth="3.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="29" cy="5" r="5" fill={LED} />
        <path d="M23 17 29 9 35 16" stroke={LED} strokeWidth="3.2" fill="none" strokeLinecap="round" />
        <rect x="52" y="24" width="4" height="4" fill="#fff" />
        <Roda cx={10} cy={31} r={9} />
        <Roda cx={50} cy={31} r={9} />
      </>
    ),
  },
  bike: {
    caixa: [62, 44],
    largura: 104,
    corpo: (
      <>
        <path d="M10 32 24 17H38L50 32M24 17 31 32 38 17" stroke={LED} strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="31" cy="4" r="5" fill={LED} />
        <path d="M30 9 27 17" stroke={LED} strokeWidth="3" strokeLinecap="round" />
        <Roda cx={10} cy={32} r={10} />
        <Roda cx={50} cy={32} r={10} />
      </>
    ),
  },
  onibus: {
    caixa: [74, 40],
    largura: 150,
    corpo: (
      <>
        <rect x="2" y="4" width="68" height="26" rx="7" fill={LED} />
        <Janelas xs={[8, 24, 40]} y={9} w={12} h={10} />
        <rect x="56" y="9" width="10" height="10" rx="2" fill={FUNDO} />
        <rect x="2" y="22" width="68" height="3" fill={FUNDO} opacity="0.25" />
        <rect x="66" y="23" width="5" height="5" rx="1.5" fill="#fff" />
        <Roda cx={18} cy={31} r={6} />
        <Roda cx={54} cy={31} r={6} />
      </>
    ),
  },
  metro: {
    caixa: [200, 40],
    largura: 260,
    corpo: (
      <>
        {[0, 102].map((x) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <path d={x === 102 ? "M0 8Q0 2 8 2H84Q98 2 98 16V32H0Z" : "M0 2H90V32H0Z"} fill="#cfd6e0" />
            <rect y="20" width="98" height="4" fill="#4d9bff" />
            <Janelas xs={[8, 28, 48, 68]} y={7} w={14} h={10} cor="#ffe14d" />
            <rect x="14" y="31" width="14" height="5" fill="#0a0b0d" />
            <rect x="62" y="31" width="14" height="5" fill="#0a0b0d" />
          </g>
        ))}
      </>
    ),
  },
  vlt: {
    caixa: [124, 52],
    largura: 170,
    corpo: (
      <>
        <path d="M62 14 54-2 72-14" stroke="#cfd6e0" strokeWidth="2" fill="none" strokeLinejoin="round" transform="translate(0 14)" />
        <rect y="14" width="120" height="30" rx="9" fill="#e6e9ee" />
        <rect y="30" width="120" height="5" fill="#3dbe63" />
        <Janelas xs={[8, 30, 52, 74, 96]} y={19} w={16} h={9} cor="#1f2a38" />
        <circle cx="22" cy="46" r="5" fill="#0a0b0d" />
        <circle cx="98" cy="46" r="5" fill="#0a0b0d" />
      </>
    ),
  },
  trem: {
    caixa: [262, 42],
    largura: 300,
    corpo: (
      <>
        <path d="M0 6H72L88 20V34H0Z" fill="#cfd6e0" />
        <rect y="22" width="88" height="4" fill="#ff8a3d" />
        <path d="M62 8H76L82 18H62Z" fill={FUNDO} />
        <Janelas xs={[10, 28, 44]} y={10} w={12} h={8} cor="#ffe14d" />
        {[94, 178].map((x) => (
          <g key={x} transform={`translate(${x} 0)`}>
            <rect y="6" width="80" height="28" rx="5" fill="#cfd6e0" />
            <rect y="22" width="80" height="4" fill="#ff8a3d" />
            <Janelas xs={[8, 26, 44, 62]} y={10} w={12} h={8} cor="#ffe14d" />
          </g>
        ))}
        <circle cx="16" cy="36" r="4" fill="#0a0b0d" />
        <circle cx="72" cy="36" r="4" fill="#0a0b0d" />
      </>
    ),
  },
  barca: {
    caixa: [116, 52],
    largura: 170,
    corpo: (
      <>
        <path d="M0 26H112L98 44H14Z" fill="#e6e9ee" />
        <rect x="6" y="32" width="100" height="4" fill={LED} />
        <rect x="26" y="10" width="58" height="16" rx="3" fill="#e6e9ee" />
        <Janelas xs={[32, 46, 60, 74]} y={14} w={9} h={8} cor="#1f2a38" />
        <rect x="52" y="-2" width="12" height="12" fill={LED} />
        <circle className="fumaca" cx="58" cy="-5" r="4" fill="#aab0ba" />
      </>
    ),
  },
};

export function larguraDoVeiculo(modo: ModoId): number {
  return DESENHOS[modo].largura;
}

/** Veículo de perfil, virado para a direita. */
export function Veiculo({ modo, className }: { modo: ModoId; className?: string }) {
  const d = DESENHOS[modo];
  const [w, h] = d.caixa;
  return (
    <svg className={className} viewBox={`0 -16 ${w} ${h + 16}`} style={{ width: d.largura }} focusable="false" aria-hidden="true">
      {d.corpo}
    </svg>
  );
}

/** O mesmo veículo, para desenhar dentro de outro SVG (centrado na origem), na escala pedida. */
export function VeiculoNoSvg({ modo, escala = 1 }: { modo: ModoId; escala?: number }) {
  const d = DESENHOS[modo];
  const [w, h] = d.caixa;
  return (
    <g transform={`scale(${escala}) translate(${-w / 2} ${-(h - 16) / 2})`} aria-hidden="true">
      {d.corpo}
    </g>
  );
}
