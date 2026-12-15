"use client";

import { localDoEvento } from "@/lib/filtros";
import { useEffect, useRef, useState } from "react";
import { deduzirTipo } from "@/lib/classificar";
import { lembrarReporte, meusReportes, protocoloCurto } from "@/lib/meus-reportes";
import { enviarFoto, enviarReporte, LIMITE_TEXTO, validarReporte, type ResultadoReporte } from "@/lib/api";
import { ErroFoto, prepararFoto, type FotoPronta } from "@/lib/prepararFoto";
import { esperaParaReportar, obterDispositivo, registrarEnvio } from "@/lib/dispositivo";
import type { Evento } from "@/lib/eventos";
import { dentroDoRetanguloDoEstado, type LatLng } from "@/lib/geo";
import { LISTA_TIPOS, TIPOS, type EventoTipo } from "@/lib/tipos";
import { descricaoDoLocal, type EstadoEndereco } from "@/lib/useEnderecoDoPonto";
import { Icone } from "../icones";
import { IconeDoTipo, Selo } from "./Cartao";
import { MeusReportes } from "./MeusReportes";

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

/**
 * Reportar: tipo (opcional), local e descrição curta. Antes de enviar, a pessoa confere o que o app entendeu (tipo e local)
 * e corrige se precisar; depois vê a resposta (publicado, juntado ou recusado) com o protocolo para acompanhar.
 */
export function Reportar({ local, endereco, onFechar, onAjustarNoMapa, onUsarLocalizacao, onPublicado, onVerNoMapa }: Props) {
  const [tipo, setTipo] = useState<EventoTipo | null>(null);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [resultado, setResultado] = useState<ResultadoReporte | null>(null);
  /** Etapa de conferência: o tipo que vai ser enviado (escolhido ou deduzido do texto); null = o agente decide. */
  const [conferindo, setConferindo] = useState<{ tipo: EventoTipo | null; deduzido: boolean } | null>(null);
  const [vendoMeus, setVendoMeus] = useState(false);
  /** Foto já desfocada no aparelho (nada saiu dele ainda). */
  const [foto, setFoto] = useState<FotoPronta | null>(null);
  const [fotoUrl, setFotoUrl] = useState<string | null>(null);
  const [preparando, setPreparando] = useState(false);
  const [erroFoto, setErroFoto] = useState("");
  const [fotoEnviada, setFotoEnviada] = useState<boolean | null>(null);
  useEffect(() => {
    if (!foto) return;
    const url = URL.createObjectURL(foto.blob);
    const quadro = requestAnimationFrame(() => setFotoUrl(url));
    return () => {
      cancelAnimationFrame(quadro);
      URL.revokeObjectURL(url);
      setFotoUrl(null);
    };
  }, [foto]);

  async function escolherFoto(arquivo: File | undefined) {
    if (!arquivo) return;
    setErroFoto("");
    setPreparando(true);
    try {
      setFoto(await prepararFoto(arquivo));
    } catch (e) {
      setFoto(null);
      setErroFoto(e instanceof ErroFoto ? e.message : "Não deu para preparar a foto. Tente outra.");
    } finally {
      setPreparando(false);
    }
  }
  const [copiado, setCopiado] = useState(false);
  const grade = useRef<HTMLDivElement>(null);
  const fora = local !== null && !dentroDoRetanguloDoEstado(local[0], local[1]);
  const temMeus = meusReportes().length > 0;

  /** Primeiro clique em "Enviar": valida e mostra o que o app entendeu, para a pessoa conferir. */
  function conferir() {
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
    const deduzido = tipo ? null : deduzirTipo(texto);
    setConferindo({ tipo: tipo ?? deduzido, deduzido: !tipo && deduzido !== null });
  }

  /** "Corrigir": volta ao formulário com o tipo entendido já marcado e o foco na grade de tipos. */
  function corrigir() {
    if (conferindo?.tipo) setTipo(conferindo.tipo);
    setConferindo(null);
    requestAnimationFrame(() => {
      const g = grade.current;
      (g?.querySelector<HTMLButtonElement>('[aria-checked="true"]') ?? g?.querySelector<HTMLButtonElement>("button"))?.focus();
    });
  }

  async function copiar(protocolo: string) {
    try {
      await navigator.clipboard.writeText(protocolo);
      setCopiado(true);
    } catch {
      setCopiado(false); // sem permissão de área de transferência: o protocolo continua visível na tela
    }
  }

  async function enviar() {
    setErro("");
    const tipoEnviado = conferindo?.tipo ?? tipo;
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
        tipo: tipoEnviado ?? undefined,
        lat: local[0],
        lng: local[1],
        dispositivo: obterDispositivo(),
        endereco: endereco.endereco ?? undefined,
      });
      registrarEnvio();
      setConferindo(null);
      setResultado(r.dados);
      if (foto && r.dados.protocolo && r.dados.decisao !== "recusar") {
        void enviarFoto(r.dados.protocolo, foto.blob, obterDispositivo()).then(setFotoEnviada);
      }
      if (r.dados.protocolo) {
        lembrarReporte({
          id: r.dados.protocolo,
          criadoEm: new Date().toISOString(),
          tipo: r.dados.evento?.tipo ?? tipoEnviado ?? "outro",
          titulo: r.dados.evento?.titulo ?? TIPOS[tipoEnviado ?? "outro"].rotulo,
        });
      }
      if (r.dados.evento && r.dados.decisao !== "recusar") onPublicado(r.dados.evento, r.origem);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não deu para enviar agora. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  if (vendoMeus) {
    return (
      <MeusReportes
        onVoltar={() => setVendoMeus(false)}
        onVerNoMapa={(e) => {
          setVendoMeus(false);
          onVerNoMapa(e);
        }}
      />
    );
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
          {foto && resultado.decisao !== "recusar" && fotoEnviada !== null && (
            <p className="cel-apoio" role="status">
              {fotoEnviada ? "A foto foi enviada e só aparece depois de conferida, com rostos e placas desfocados." : "A foto não subiu agora; o reporte foi enviado sem ela."}
            </p>
          )}
          {resultado.protocolo && (
            <div className="cel-protocolo">
              <p className="cel-apoio">Protocolo para acompanhar</p>
              <p className="cel-protocolo__codigo">{protocoloCurto(resultado.protocolo)}</p>
              <button type="button" className="cel-link" onClick={() => copiar(protocoloCurto(resultado.protocolo!))}>
                {copiado ? "Copiado" : "Copiar protocolo"}
              </button>
              <p className="cel-apoio">O andamento fica em “Meus reportes”, neste aparelho.</p>
            </div>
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
          {resultado.protocolo && (
            <button type="button" className="cel-botao cel-botao--secundario" onClick={() => setVendoMeus(true)}>
              Meus reportes
            </button>
          )}
          <button type="button" className="cel-botao cel-botao--secundario" onClick={onFechar}>
            Fechar
          </button>
        </div>
      </div>
    );
  }

  if (conferindo) {
    const rotulo = conferindo.tipo ? TIPOS[conferindo.tipo].rotulo : "Tipo não identificado";
    return (
      <div className="cel-folha" role="dialog" aria-modal="true" aria-labelledby="conferir-titulo">
        <div className="cel-folha__alca" aria-hidden="true" />
        <div className="cel-folha__cabecalho">
          <h2 id="conferir-titulo" className="cel-titulo">
            Confere antes de enviar
          </h2>
          <button type="button" className="cel-botao-icone" onClick={onFechar} aria-label="Fechar">
            <Icone id="fechar" />
          </button>
        </div>
        <div className="cel-conferir">
          <IconeDoTipo tipo={conferindo.tipo ?? "outro"} />
          <div>
            <p className="cel-conferir__tipo">{rotulo}</p>
            <p className="cel-apoio">
              {conferindo.tipo === null
                ? "Não deu para saber pelo texto. Escolha o tipo ou envie assim, que o agente de triagem decide."
                : conferindo.deduzido
                  ? "Entendemos pelo que você escreveu."
                  : "O tipo que você escolheu."}
            </p>
            <p className="cel-apoio">{local ? descricaoDoLocal(endereco, fora) : ""}</p>
          </div>
        </div>
        <p className="cel-rotulo" id="conferir-pergunta">
          A identificação está certa?
        </p>
        {erro && (
          <p className="cel-aviso" role="alert">
            {erro}
          </p>
        )}
        <div className="cel-acoes cel-acoes--folha" role="group" aria-labelledby="conferir-pergunta">
          <button type="button" className="cel-botao" onClick={enviar} disabled={enviando}>
            {enviando ? "Enviando…" : "Está certo, enviar"}
          </button>
          <button type="button" className="cel-botao cel-botao--secundario" onClick={corrigir} disabled={enviando}>
            Corrigir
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
        <div className="cel-grade-tipos" role="radiogroup" ref={grade}>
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
      <div className="cel-grupo">
        <p className="cel-rotulo">
          Foto <span className="cel-apoio">opcional</span>
        </p>
        {foto && fotoUrl ? (
          <div className="cel-foto">
            {/* eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:), não passa pelo otimizador */}
            <img src={fotoUrl} alt="Prévia da foto do reporte, com rostos desfocados" />
            <p className="cel-apoio" role="status">
              {foto.rostos === 0 ? "Nenhum rosto encontrado." : `${foto.rostos} ${foto.rostos === 1 ? "rosto desfocado" : "rostos desfocados"}.`} A foto fica limpa de GPS e as placas
              são desfocadas antes de aparecer.
            </p>
            <button type="button" className="cel-link" onClick={() => setFoto(null)}>
              Remover foto
            </button>
          </div>
        ) : (
          <label className="cel-pilula cel-foto__escolher" aria-disabled={preparando}>
            <Icone id="mais" /> {preparando ? "Preparando a foto…" : "Adicionar foto"}
            <input type="file" accept="image/*" className="so-leitor" disabled={preparando} onChange={(e) => void escolherFoto(e.target.files?.[0])} />
          </label>
        )}
        {erroFoto && (
          <p className="cel-aviso" role="alert">
            {erroFoto}
          </p>
        )}
      </div>
      {erro && (
        <p className="cel-aviso" role="alert">
          {erro}
        </p>
      )}
      <button type="button" className="cel-botao cel-botao--largo" onClick={conferir} disabled={enviando || fora}>
        Continuar
      </button>
      {temMeus && (
        <button type="button" className="cel-link cel-link--direita" onClick={() => setVendoMeus(true)}>
          Meus reportes
        </button>
      )}
    </div>
  );
}
