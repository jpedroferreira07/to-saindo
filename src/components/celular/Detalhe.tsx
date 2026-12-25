"use client";

import { localDoEvento } from "@/lib/filtros";
import { useState } from "react";
import { enviarReporte } from "@/lib/api";
import { obterDispositivo } from "@/lib/dispositivo";
import type { Evento } from "@/lib/eventos";
import { horaDoRio, quandoFoi } from "@/lib/eventos";
import { ROTULO_CATEGORIA, TIPOS } from "@/lib/tipos";
import { Icone } from "../icones";
import { IconeDoTipo, Selo, SeloExemplo } from "./Cartao";

interface Props {
  evento: Evento;
  agora: Date | null;
  onVoltar: () => void;
  onVerNoMapa: (e: Evento) => void;
  onConfirmado: () => void;
}

const NOTA: Record<Evento["origem"], string> = {
  noticia: "O título é do próprio veículo e o ponto no mapa é aproximado. Confira os detalhes na fonte.",
  usuario: "Texto revisado pela IA antes de publicar: nomes, placas e descrições de pessoas são removidos. Vira confirmado quando outra pessoa reportar a mesma coisa.",
  oficial: "Dado oficial, atualizado pela fonte a cada poucos minutos.",
};
const ROTULO_TEXTO: Record<Evento["origem"], string> = { noticia: "Sobre a notícia", usuario: "O que a pessoa viu", oficial: "O que os dados mostram" };

/** Detalhe da ocorrência: tipo, título, imagem da notícia, horário, local, validade, fonte e descrição. */
export function Detalhe({ evento, agora, onVoltar, onVerNoMapa, onConfirmado }: Props) {
  const [confirmando, setConfirmando] = useState<"nao" | "enviando" | "feito">("nao");
  const [erro, setErro] = useState("");
  const podeConfirmar = evento.origem === "usuario" && evento.confianca === "relato";

  async function euTambemVi() {
    setErro("");
    setConfirmando("enviando");
    try {
      // A triagem junta reportes do mesmo tipo a até ~300 m: um segundo reporte vira confirmação.
      const r = await enviarReporte({ texto: `Eu também vi: ${evento.titulo}`, tipo: evento.tipo, lat: evento.lat, lng: evento.lng, dispositivo: obterDispositivo() });
      if (r.decisao === "recusar") throw new Error(r.motivo ?? "Não deu para contar a sua confirmação.");
      setConfirmando("feito");
      onConfirmado();
    } catch (e) {
      setConfirmando("nao");
      setErro(e instanceof Error ? e.message : "Não deu para confirmar agora. Tente de novo em instantes.");
    }
  }

  return (
    <div className="cel-tela cel-detalhe" role="dialog" aria-modal="true" aria-labelledby="detalhe-titulo">
      <div className="cel-detalhe__topo" data-tipo={evento.tipo}>
        <button type="button" className="cel-botao-icone" onClick={onVoltar} aria-label="Voltar">
          <Icone id="fechar" />
        </button>
        <IconeDoTipo tipo={evento.tipo} tamanho="grande" />
      </div>
      <div className="cel-detalhe__conteudo">
        <p className="cel-detalhe__tipo">
          {ROTULO_CATEGORIA[evento.categoria]} · {TIPOS[evento.tipo].rotulo}
        </p>
        <h1 id="detalhe-titulo" className="cel-titulo">
          {evento.titulo}
        </h1>
        {evento.imagem && (
          <figure className="cel-imagem cel-imagem--grande">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={evento.imagem} alt="" referrerPolicy="no-referrer" />
            <figcaption>{evento.fotoDeReporte ? "Foto de quem reportou, com rostos e placas desfocados" : `Foto: ${evento.fonte}`}</figcaption>
          </figure>
        )}
        <div className="cel-linha-selos">
          <Selo confianca={evento.confianca} />
          {evento.exemplo && <SeloExemplo />}
          {evento.confirmacoes > 1 && <span className="cel-apoio">{evento.confirmacoes} reportes</span>}
        </div>
        <ul className="cel-info">
          <li>
            <Icone id="pin" /> <span className="cel-inicial">{quandoFoi(evento.inicio, agora)}</span>
          </li>
          <li>
            <Icone id="local" /> {localDoEvento(evento)}
          </li>
          <li>
            <Icone id="rota" /> Sai do mapa às {horaDoRio(evento.expira_em)}
          </li>
          <li>
            <Icone id="feed" /> {evento.fonte}
            {evento.url && (
              <a className="cel-link" href={evento.url} target="_blank" rel="noopener noreferrer">
                Abrir<span className="so-leitor"> a fonte (abre em nova aba)</span>
              </a>
            )}
          </li>
        </ul>
        <section className="cel-detalhe__texto">
          <h2 className="cel-subtitulo">{ROTULO_TEXTO[evento.origem]}</h2>
          <p>{evento.descricao || evento.titulo}</p>
          <p className="cel-apoio">{NOTA[evento.origem]}</p>
        </section>
      </div>
      <div className="cel-acoes">
        {podeConfirmar && (
          <button type="button" className="cel-botao cel-botao--secundario" onClick={euTambemVi} disabled={confirmando === "enviando" || confirmando === "feito"}>
            {confirmando === "feito" ? "Obrigado!" : confirmando === "enviando" ? "Enviando…" : "Eu também vi"}
          </button>
        )}
        <button type="button" className="cel-botao" onClick={() => onVerNoMapa(evento)}>
          Ver no mapa
        </button>
      </div>
      {erro && (
        <p className="cel-aviso" role="alert">
          {erro}
        </p>
      )}
    </div>
  );
}
