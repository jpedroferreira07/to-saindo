"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { estaAtivo, type Evento } from "./eventos";
import { distanciaKm, type LatLng } from "./geo";
import { TIPOS } from "./tipos";

/** Distância máxima entre a pessoa e a ocorrência para avisar. */
export const RAIO_AVISO_KM = 1;
const CHAVE = "tosaindo:avisos-perto";
const MAX_POR_VEZ = 3;

export interface AvisoNaTela {
  titulo: string;
  texto: string;
  evento?: Evento;
}

function salvar(ligado: boolean) {
  try {
    localStorage.setItem(CHAVE, ligado ? "1" : "0");
  } catch {
    // sem armazenamento: vale só nesta visita
  }
}

/** Notificação do sistema (pelo service worker, que funciona com o app em segundo plano) quando a pessoa deixou. */
async function notificar(titulo: string, corpo: string, tag: string) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  try {
    const registro = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
    const opcoes: NotificationOptions = { body: corpo, tag, icon: "/icon-192.png", badge: "/icone.svg", data: { url: "/celular" } };
    if (registro) await registro.showNotification(titulo, opcoes);
    else new Notification(titulo, opcoes);
  } catch {
    // o aviso dentro do app continua aparecendo
  }
}

/**
 * Avisos de ocorrências perto de onde a pessoa está (até 1 km), com o app aberto ou em segundo plano.
 * Acompanha a localização só enquanto ligado. Na primeira leitura manda um resumo; depois, uma notificação por ocorrência nova.
 * Ocorrências de exemplo (fictícias) nunca geram aviso.
 */
export function useAvisosPerto(eventos: readonly Evento[], aoAvisar: (a: AvisoNaTela) => void) {
  const [ligado, setLigado] = useState(false);
  const [local, setLocal] = useState<LatLng | null>(null);
  const vigia = useRef<number | null>(null);
  const avisados = useRef<Set<string> | null>(null);
  const avisar = useRef(aoAvisar);
  useEffect(() => {
    avisar.current = aoAvisar;
  });

  const pararDeVigiar = useCallback(() => {
    if (vigia.current !== null) navigator.geolocation.clearWatch(vigia.current);
    vigia.current = null;
  }, []);

  const vigiar = useCallback(() => {
    if (!("geolocation" in navigator) || vigia.current !== null) return;
    vigia.current = navigator.geolocation.watchPosition(
      (p) => setLocal([p.coords.latitude, p.coords.longitude]),
      () => {
        pararDeVigiar();
        setLigado(false);
        salvar(false);
        avisar.current({ titulo: "Sem acesso à sua localização", texto: "Os avisos de perto de você precisam da localização. Libere nas configurações do navegador." });
      },
      { enableHighAccuracy: false, maximumAge: 60_000, timeout: 20_000 },
    );
  }, [pararDeVigiar]);

  // Volta ligado se a pessoa já tinha ligado antes (a permissão de localização já foi dada).
  useEffect(() => {
    const quadro = requestAnimationFrame(() => {
      let salvo = false;
      try {
        salvo = localStorage.getItem(CHAVE) === "1";
      } catch {
        salvo = false;
      }
      if (salvo) {
        setLigado(true);
        vigiar();
      }
    });
    return () => {
      cancelAnimationFrame(quadro);
      pararDeVigiar();
    };
  }, [vigiar, pararDeVigiar]);

  const ligar = useCallback(async () => {
    if ("Notification" in window && Notification.permission === "default") {
      try {
        await Notification.requestPermission();
      } catch {
        // navegador antigo: segue só com o aviso dentro do app
      }
    }
    avisados.current = null;
    setLigado(true);
    salvar(true);
    vigiar();
    const semNotificacao = !("Notification" in window) || Notification.permission !== "granted";
    avisar.current({
      titulo: "Avisos ligados",
      texto: semNotificacao
        ? `Você vai ver aqui no app quando algo acontecer a até ${RAIO_AVISO_KM} km de você. As notificações do celular estão bloqueadas neste navegador.`
        : `Você recebe uma notificação quando algo acontecer a até ${RAIO_AVISO_KM} km de você.`,
    });
  }, [vigiar]);

  const desligar = useCallback(() => {
    pararDeVigiar();
    setLigado(false);
    salvar(false);
    avisados.current = null;
  }, [pararDeVigiar]);

  useEffect(() => {
    if (!ligado || !local) return;
    const agora = new Date();
    const perto = eventos.filter((e) => !e.exemplo && estaAtivo(e, agora) && distanciaKm(local, [e.lat, e.lng]) <= RAIO_AVISO_KM);
    if (avisados.current === null) {
      // Primeira leitura: um resumo só, sem uma notificação para cada ocorrência que já existia.
      avisados.current = new Set(perto.map((e) => e.id));
      if (perto.length > 0) {
        const titulo = `${perto.length} ${perto.length === 1 ? "ocorrência" : "ocorrências"} perto de você`;
        const texto = perto
          .slice(0, 3)
          .map((e) => `${TIPOS[e.tipo].rotulo} (${e.bairro})`)
          .join(" · ");
        avisar.current({ titulo, texto, evento: perto[0] });
        void notificar(titulo, texto, "perto-resumo");
      }
      return;
    }
    const novas = perto.filter((e) => !avisados.current?.has(e.id)).slice(0, MAX_POR_VEZ);
    for (const e of novas) {
      avisados.current.add(e.id);
      const km = distanciaKm(local, [e.lat, e.lng]);
      const titulo = `Perto de você: ${TIPOS[e.tipo].rotulo}`;
      const texto = `${e.titulo} — ${km < 0.1 ? "aqui perto" : `a ${Math.round(km * 1000)} m`}, ${e.bairro}. Fonte: ${e.fonte}.`;
      avisar.current({ titulo, texto, evento: e });
      void notificar(titulo, texto, `perto-${e.id}`);
    }
  }, [eventos, local, ligado]);

  return { ligado, local, ligar, desligar };
}
