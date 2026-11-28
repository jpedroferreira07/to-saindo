"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

/** Evento que o Chrome do Android dispara quando o app pode ser instalado (não está nos tipos do TypeScript). */
interface PedidoDeInstalacao extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}
type JanelaComPedido = Window & { __tsPedidoInstalar?: PedidoDeInstalacao | null };

const CHAVE_DISPENSADO = "tosaindo:instalar-dispensado";
const EVENTO = "ts-instalar"; // disparado pelo script do layout (src/lib/instalacao-script.ts) e aqui

function jaInstalado(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function ehIphone(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

function dispensado(): boolean {
  try {
    return localStorage.getItem(CHAVE_DISPENSADO) === "1";
  } catch {
    return false;
  }
}

interface Estado {
  visivel: boolean;
  iphone: boolean;
  pedido: PedidoDeInstalacao | null;
}

/** Estado da instalação, igual em todos os lugares que mostram o convite. */
function useInstalacao(): Estado {
  const [estado, setEstado] = useState<Estado>({ visivel: false, iphone: false, pedido: null });
  useEffect(() => {
    const ler = () => {
      if (jaInstalado() || dispensado()) {
        setEstado({ visivel: false, iphone: false, pedido: null });
        return;
      }
      const pedido = (window as JanelaComPedido).__tsPedidoInstalar ?? null;
      const iphone = ehIphone();
      setEstado({ visivel: iphone || pedido !== null, iphone, pedido });
    };
    const quadro = requestAnimationFrame(ler);
    document.addEventListener(EVENTO, ler);
    return () => {
      cancelAnimationFrame(quadro);
      document.removeEventListener(EVENTO, ler);
    };
  }, []);
  return estado;
}

function dispensar() {
  try {
    localStorage.setItem(CHAVE_DISPENSADO, "1");
  } catch {
    // sem armazenamento: esconde só nesta visita
  }
  (window as JanelaComPedido).__tsPedidoInstalar = null;
  document.dispatchEvent(new Event(EVENTO));
}

async function instalar(pedido: PedidoDeInstalacao) {
  await pedido.prompt();
  await pedido.userChoice;
  // O Chrome só deixa usar o pedido uma vez: aceitando ou não, o botão sai.
  (window as JanelaComPedido).__tsPedidoInstalar = null;
  document.dispatchEvent(new Event(EVENTO));
}

/**
 * Convite para instalar o PWA na tela de início.
 * Android/Chrome: botão que abre o pedido do próprio navegador. iPhone/Safari: o passo a passo (o Safari não tem pedido automático).
 * Some quando o app já está instalado ou quando a pessoa dispensa.
 */
export function Instalar({ compacto = false }: { compacto?: boolean }) {
  const { visivel, iphone, pedido } = useInstalacao();
  if (!visivel) return null;

  return (
    <div className={`cel-instalar${compacto ? " cel-instalar--compacto" : ""}`} role="region" aria-label="Instalar o app">
      <Image src="/icon-192.png" alt="" width={40} height={40} className="cel-instalar__icone" />
      <div className="cel-instalar__texto">
        <strong>Instale o Tô saindo</strong>
        {iphone ? (
          <p>
            Toque em{" "}
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label="Compartilhar" role="img">
              <path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
            </svg>{" "}
            e em <b>Adicionar à Tela de Início</b>.
          </p>
        ) : (
          <p>Abre da tela de início, em tela cheia.</p>
        )}
      </div>
      {!iphone && pedido && (
        <button type="button" className="cel-botao cel-instalar__botao" onClick={() => void instalar(pedido)}>
          Instalar
        </button>
      )}
      <button type="button" className="cel-instalar__fechar" aria-label="Agora não" onClick={dispensar}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );
}
