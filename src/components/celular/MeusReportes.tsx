"use client";

import { useEffect, useState } from "react";
import { consultarReporte, type StatusDoReporte } from "@/lib/api";
import { meusReportes, protocoloCurto, type MeuReporte } from "@/lib/meus-reportes";
import { TIPOS } from "@/lib/tipos";
import { Icone } from "../icones";
import { IconeDoTipo } from "./Cartao";

const ROTULO_STATUS: Record<StatusDoReporte["status"], string> = {
  pendente: "Em análise pelo agente",
  publicado: "Publicado no mapa",
  juntado: "Somado a um reporte parecido",
  recusado: "Não publicado",
};

type Estado = { carregando: true } | { carregando: false; status: StatusDoReporte | null; erro: boolean };

interface Props {
  onVoltar: () => void;
  onVerNoMapa: (e: NonNullable<StatusDoReporte["evento"]>) => void;
}

/** "Meus reportes": os reportes enviados deste aparelho, com protocolo e o status de cada um, consultado na hora. */
export function MeusReportes({ onVoltar, onVerNoMapa }: Props) {
  const [lista] = useState<MeuReporte[]>(() => meusReportes());
  const [estados, setEstados] = useState<Record<string, Estado>>(() => Object.fromEntries(lista.map((r) => [r.id, { carregando: true }])));

  useEffect(() => {
    let vivo = true;
    for (const r of lista) {
      consultarReporte(r.id)
        .then((status) => vivo && setEstados((e) => ({ ...e, [r.id]: { carregando: false, status, erro: false } })))
        .catch(() => vivo && setEstados((e) => ({ ...e, [r.id]: { carregando: false, status: null, erro: true } })));
    }
    return () => {
      vivo = false;
    };
  }, [lista]);

  return (
    <div className="cel-folha" role="dialog" aria-modal="true" aria-labelledby="meus-reportes-titulo">
      <div className="cel-folha__alca" aria-hidden="true" />
      <div className="cel-folha__cabecalho">
        <h2 id="meus-reportes-titulo" className="cel-titulo">
          Meus reportes
        </h2>
        <button type="button" className="cel-botao-icone" onClick={onVoltar} aria-label="Fechar Meus reportes e voltar ao reporte">
          <Icone id="fechar" />
        </button>
      </div>
      {lista.length === 0 ? (
        <p className="cel-apoio">Os reportes que você enviar deste aparelho aparecem aqui, com o protocolo e o andamento.</p>
      ) : (
        <ul className="cel-meus-reportes">
          {lista.map((r) => {
            const e = estados[r.id];
            const status = e && !e.carregando ? e.status : null;
            return (
              <li key={r.id} className="cel-meu-reporte">
                <IconeDoTipo tipo={r.tipo} tamanho="pequeno" />
                <div>
                  <p className="cel-meu-reporte__titulo">{r.titulo || TIPOS[r.tipo].rotulo}</p>
                  <p className="cel-apoio">
                    Protocolo {protocoloCurto(r.id)} ·{" "}
                    {new Date(r.criadoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}
                  </p>
                  <p className="cel-meu-reporte__status" aria-live="polite">
                    {!e || e.carregando
                      ? "Consultando…"
                      : e.erro
                        ? "Não deu para consultar agora."
                        : !status
                          ? "Protocolo não encontrado."
                          : `${ROTULO_STATUS[status.status]}${status.motivo ? `: ${status.motivo}` : ""}`}
                  </p>
                  {status?.evento && (
                    <button type="button" className="cel-link" onClick={() => onVerNoMapa(status.evento!)}>
                      Ver no mapa
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
