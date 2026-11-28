"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

/** Evento que o Chrome do Android dispara quando o app pode ser instalado (não está nos tipos do TypeScript). */
interface PedidoDeInstalacao extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const CHAVE_DISPENSADO = "tosaindo:instalar-dispensado";

function jaInstalado(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function ehIphone(): boolean {
  const ua = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
}

/**
 * Convite para instalar o PWA na tela de início.
 * Android/Chrome: botão que abre o pedido do próprio navegador. iPhone/Safari: o passo a passo (o Safari não tem pedido automático).
 * Some quando o app já está instalado ou quando a pessoa dispensa.
 */
export function Instalar() {
  const [pedido, setPedido] = useState<PedidoDeInstalacao | null>(null);
  const [iphone, setIphone] = useState(false);
  const [visivel, setVisivel] = useState(false);

  useEffect(() => {
    // O service worker é o que deixa o Chrome oferecer a instalação.
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => {});
    let dispensado = false;
    try {
      dispensado = localStorage.getItem(CHAVE_DISPENSADO) === "1";
    } catch {
      // navegador sem armazenamento: segue mostrando
    }
    if (jaInstalado() || dispensado) return;
    const aoPoder = (e: Event) => {
      e.preventDefault();
      setPedido(e as PedidoDeInstalacao);
      setVisivel(true);
    };
    const aoInstalar = () => setVisivel(false);
    window.addEventListener("beforeinstallprompt", aoPoder);
    window.addEventListener("appinstalled", aoInstalar);
    const quadro = requestAnimationFrame(() => {
      if (ehIphone()) {
        setIphone(true);
        setVisivel(true);
      }
    });
    return () => {
      cancelAnimationFrame(quadro);
      window.removeEventListener("beforeinstallprompt", aoPoder);
      window.removeEventListener("appinstalled", aoInstalar);
    };
  }, []);

  if (!visivel) return null;

  function dispensar() {
    setVisivel(false);
    try {
      localStorage.setItem(CHAVE_DISPENSADO, "1");
    } catch {
      // sem armazenamento: só esconde agora
    }
  }

  async function instalar() {
    if (!pedido) return;
    await pedido.prompt();
    const { outcome } = await pedido.userChoice;
    setPedido(null);
    if (outcome === "accepted") setVisivel(false);
  }

  return (
    <div className="cel-instalar" role="region" aria-label="Instalar o app">
      <Image src="/icon-192.png" alt="" width={40} height={40} className="cel-instalar__icone" />
      <div className="cel-instalar__texto">
        <strong>Instale o Tô saindo</strong>
        {iphone ? (
          <p>
            Toque em{" "}
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-label="Compartilhar" role="img">
              <path d="M12 3v12M8 7l4-4 4 4M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7" />
            </svg>{" "}
            e depois em <b>Adicionar à Tela de Início</b>.
          </p>
        ) : (
          <p>Abre direto da tela de início, em tela cheia.</p>
        )}
      </div>
      {!iphone && pedido && (
        <button type="button" className="cel-botao cel-instalar__botao" onClick={() => void instalar()}>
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
