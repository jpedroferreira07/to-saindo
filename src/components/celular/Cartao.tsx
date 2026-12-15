import type { Evento } from "@/lib/eventos";
import { localDoEvento } from "@/lib/filtros";
import { haQuanto, horaDoRio } from "@/lib/eventos";
import { CONFIANCA_ROTULO, ROTULO_CATEGORIA, TIPOS, type Confianca, type EventoTipo } from "@/lib/tipos";
import { Icone, IconeConfianca } from "../icones";

/** Quadrado com o ícone do tipo na cor da categoria. */
export function IconeDoTipo({ tipo, tamanho = "medio" }: { tipo: EventoTipo; tamanho?: "pequeno" | "medio" | "grande" }) {
  return (
    <span className={`cel-tipo cel-tipo--${tamanho}`} data-tipo={tipo}>
      <Icone id={tipo} />
    </span>
  );
}

/** Selo de confiança: a forma muda (preenchido, contorno, tracejado), não só a cor. */
export function Selo({ confianca }: { confianca: Confianca }) {
  return (
    <span className={`cel-selo cel-selo--${confianca}`}>
      <IconeConfianca confianca={confianca} />
      {CONFIANCA_ROTULO[confianca] === "não confirmado" ? "Não confirmado" : CONFIANCA_ROTULO[confianca] === "oficial" ? "Oficial" : "Confirmado"}
    </span>
  );
}

export function SeloExemplo() {
  return <span className="cel-selo cel-selo--exemplo">Exemplo</span>;
}

interface Props {
  evento: Evento;
  agora: Date | null;
  onAbrir: (e: Evento) => void;
  onVerNoMapa?: (e: Evento) => void;
  compacto?: boolean;
}

/** Cartão de ocorrência: tipo, título, imagem da notícia (se houver), bairro, horário, fonte e confiança. Tocar abre o detalhe. */
export function Cartao({ evento, agora, onAbrir, onVerNoMapa, compacto = false }: Props) {
  return (
    <article className="cel-cartao">
      {evento.exemplo && (
        <span className="cel-cartao__etiqueta">
          <SeloExemplo />
        </span>
      )}
      <IconeDoTipo tipo={evento.tipo} />
      <div className="cel-cartao__corpo">
        <h3 className="cel-cartao__titulo">
          <button type="button" className="cel-cartao__abrir" onClick={() => onAbrir(evento)}>
            {evento.titulo}
          </button>
        </h3>
        {evento.imagem && !compacto && (
          <figure className="cel-imagem">
            {/* Imagem externa da notícia: <img> simples, o domínio muda a cada veículo. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={evento.imagem} alt="" loading="lazy" referrerPolicy="no-referrer" />
            <figcaption>{evento.fotoDeReporte ? "Foto de quem reportou, com rostos e placas desfocados" : `Foto: ${evento.fonte}`}</figcaption>
          </figure>
        )}
        <p className="cel-cartao__meta">
          {localDoEvento(evento)} · {agora ? `${haQuanto(evento.inicio, agora)} · ` : ""}registrado às {horaDoRio(evento.inicio)}
        </p>
        {!compacto && <p className="cel-cartao__meta">Fonte: {evento.fonte}</p>}
        <div className="cel-cartao__rodape">
          <Selo confianca={evento.confianca} />
          <span className="cel-cartao__categoria">{ROTULO_CATEGORIA[evento.categoria]} · {TIPOS[evento.tipo].rotulo}</span>
          {onVerNoMapa && (
            <button type="button" className="cel-link" onClick={() => onVerNoMapa(evento)}>
              Ver no mapa
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
