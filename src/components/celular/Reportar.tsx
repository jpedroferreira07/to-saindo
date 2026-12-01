"use client";

import { localDoEvento } from "@/lib/filtros";
import { useState } from "react";
import { enviarReporte, LIMITE_TEXTO, validarReporte, type ResultadoReporte } from "@/lib/api";
import { esperaParaReportar, obterDispositivo, registrarEnvio } from "@/lib/dispositivo";
import type { Evento } from "@/lib/eventos";
import { dentroDoRetanguloDoEstado, type LatLng } from "@/lib/geo";
import { LISTA_TIPOS, TIPOS, type EventoTipo } from "@/lib/tipos";
import { descricaoDoLocal, type EstadoEndereco } from "@/lib/useEnderecoDoPonto";
import { Icone } from "../icones";
import { IconeDoTipo, Selo } from "./Cartao";

interface Props {
  local: LatLng | null;
  /** Rua e bairro do `local`, já resolvidos pela tela. */
  endereco: EstadoEndereco;
  onFechar: () => void;
  onAjustarNoMapa: () => void;
  onUsarLocalizacao: () => void;
  onPublicado: (e: Evento, origem: "servidor" | "exemplo") => void;
  onVerNoMapa: (e: Evento) => void;
}

/** Reportar: tipo (opcional), local, descrição curta e a resposta da triagem da IA (publicado, juntado ou recusado). */
export function Reportar({ local, endereco, onFechar, onAjustarNoMapa, onUsarLocalizacao, onPublicado, onVerNoMapa }: Props) {
  const [tipo, setTipo] = useState<EventoTipo | null>(null);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState<ResultadoReporte | null>(null);
  const fora = local !== null && !dentroDoRetanguloDoEstado(local[0], local[1]);

  async function enviar() {
    setErro("");
    if (!local) {
      setErro("Escolha o local no mapa ou use a sua localização.");
      return;
    }
    const invalido = validarReporte({ texto, lat: local[0], lng: local[1] });
    if (invalido) {
      setErro(invalido);
      return;
    }
    const espera = esperaParaReportar();
    if (espera > 0) {
      setErro(`Você já enviou vários reportes agora há pouco. Tente de novo em ${Math.ceil(espera / 60_000)} min.`);
      return;
    }
    setEnviando(true);
    try {
      const r = await enviarReporte({
        texto,
        tipo: tipo ?? undefined,
        lat: local[0],
        lng: local[1],
        dispositivo: obterDispositivo(),
        endereco: endereco.endereco ?? undefined,
      });
      registrarEnvio();
      setResultado(r.dados);
      if (r.dados.evento && r.dados.decisao !== "recusar") onPublicado(r.dados.evento, r.origem);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu para enviar agora. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  if (resultado) {
    const evento = resultado.evento;
    const titulo =
      resultado.decisao === "publicar"
        ? "Publicado como não confirmado. Obrigado!"
        : resultado.decisao === "juntar"
          ? "Já tinha um reporte disso aqui perto. Contamos o seu como confirmação."
          : `Não publicamos: ${resultado.motivo ?? "o texto não descreve uma ocorrência na cidade."}`;
    return (
      <div className="cel-folha" role="dialog" aria-modal="true" aria-labelledby="resposta-titulo">
        <div className="cel-resposta">
          <span className={resultado.decisao === "recusar" ? "cel-resposta__icone cel-resposta__icone--neutro" : "cel-resposta__icone"}>
            <Icone id={resultado.decisao === "recusar" ? "outro" : "conf-oficial"} />
          </span>
          <h2 id="resposta-titulo" className="cel-subtitulo" role="status">
            {titulo}
          </h2>
          {evento && resultado.decisao !== "recusar" && (
            <>
              <p className="cel-apoio">
                {evento.titulo} · {localDoEvento(evento)}
                {resultado.decisao === "publicar" ? " · vira confirmado quando outra pessoa reportar a mesma coisa." : ""}
              </p>
              <Selo confianca={evento.confianca} />
            </>
          )}
        </div>
        <div className="cel-acoes cel-acoes--folha">
          {resultado.decisao === "recusar" ? (
            <button type="button" className="cel-botao cel-botao--secundario" onClick={() => setResultado(null)}>
              Editar reporte
            </button>
          ) : (
            evento && (
              <button type="button" className="cel-botao" onClick={() => onVerNoMapa(evento)}>
                Ver no mapa
              </button>
            )
          )}
          <button type="button" className="cel-botao cel-botao--secundario" onClick={onFechar}>
            Fechar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="cel-folha" role="dialog" aria-modal="true" aria-labelledby="reportar-titulo">
      <div className="cel-folha__alca" aria-hidden="true" />
      <div className="cel-folha__cabecalho">
        <h2 id="reportar-titulo" className="cel-titulo">
          Reportar
        </h2>
        <button type="button" className="cel-botao-icone" onClick={onFechar} aria-label="Fechar">
          <Icone id="fechar" />
        </button>
      </div>
      <fieldset className="cel-grupo">
        <legend>
          O que você viu? <span className="cel-apoio">opcional, a gente deduz pelo texto</span>
        </legend>
        <div className="cel-grade-tipos" role="radiogroup">
          {LISTA_TIPOS.map((t) => (
            <button key={t} type="button" role="radio" aria-checked={tipo === t} className="cel-tipo-opcao" onClick={() => setTipo(tipo === t ? null : t)}>
              <IconeDoTipo tipo={t} tamanho="pequeno" />
              <span>{TIPOS[t].rotulo}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <div className="cel-grupo">
        <p className="cel-rotulo">Onde?</p>
        <div className={fora ? "cel-local cel-local--fora" : "cel-local"}>
          <Icone id="pin" />
          <span aria-live="polite">{local ? descricaoDoLocal(endereco, fora) : "Escolha o local"}</span>
        </div>
        <div className="cel-linha-botoes">
          <button type="button" className="cel-pilula" onClick={onAjustarNoMapa}>
            <Icone id="mapa" /> Ajustar no mapa
          </button>
          <button type="button" className="cel-pilula" onClick={onUsarLocalizacao}>
            <Icone id="local" /> Minha localização
          </button>
        </div>
        {fora && (
          <p className="cel-aviso" role="alert">
            Esse ponto está fora do estado do Rio de Janeiro. Ajuste no mapa para dentro do limite para enviar.
          </p>
        )}
      </div>
      <div className="cel-grupo">
        <label className="cel-rotulo" htmlFor="reporte-texto">
          O que aconteceu?
        </label>
        <textarea
          id="reporte-texto"
          className="cel-texto"
          rows={3}
          maxLength={LIMITE_TEXTO}
          placeholder="O que você viu e onde? Não escreva nomes, placas ou descrição de pessoas."
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
        />
        <p className="cel-contador" aria-live="polite">
          {texto.length}/{LIMITE_TEXTO}
        </p>
      </div>
      {erro && (
        <p className="cel-aviso" role="alert">
          {erro}
        </p>
      )}
      <button type="button" className="cel-botao cel-botao--largo" onClick={enviar} disabled={enviando || fora}>
        {enviando ? "Enviando…" : "Enviar reporte"}
      </button>
    </div>
  );
}
