"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { responder, SUGESTOES, type Resposta } from "@/lib/assistente";
import type { Evento } from "@/lib/eventos";
import { Icone } from "../icones";
import { IconeDoTipo } from "./Cartao";

interface Mensagem extends Resposta {
  id: number;
  autor: "pessoa" | "assistente";
  /** Veio da resposta local (o PiAgent não respondeu a tempo). */
  local?: boolean;
  /** A resposta saiu sem conexão com o servidor. */
  aviso?: string | null;
}

const ESPERA_MAX_MS = 30_000;
const INTERVALO_MS = 1500;

/** Manda a pergunta para o PiAgent (fila no Supabase, respondida pelo worker) e espera a resposta. null = não respondeu. */
async function perguntarAoAgente(pergunta: string): Promise<string | null> {
  try {
    const r = await fetch("/api/assistente", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pergunta }),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return null;
    const { id } = (await r.json()) as { id?: unknown };
    if (typeof id !== "string") return null;
    const fim = Date.now() + ESPERA_MAX_MS;
    while (Date.now() < fim) {
      await new Promise((ok) => setTimeout(ok, INTERVALO_MS));
      const g = await fetch(`/api/assistente?id=${encodeURIComponent(id)}`, { cache: "no-store", signal: AbortSignal.timeout(8000) }).catch(() => null);
      if (!g?.ok) continue;
      const d = (await g.json()) as { status?: unknown; resposta?: unknown };
      if (d.status === "respondida" && typeof d.resposta === "string" && d.resposta.trim()) return d.resposta.trim().slice(0, 1200);
      if (d.status === "erro") return null;
    }
    return null;
  } catch {
    return null;
  }
}

interface Props {
  eventos: readonly Evento[];
  agora: Date | null;
  onAbrir: (e: Evento) => void;
  /** Sem servidor: de quando é a lista usada nas respostas. Sem isto, "nenhuma ocorrência" pareceria informação de agora. */
  avisoSemServidor: string | null;
}

const BOAS_VINDAS: Mensagem = {
  id: 0,
  autor: "assistente",
  texto: "Oi! Sou o assistente do Tô saindo. Pergunte sobre o que está acontecendo num bairro, sobre um tipo de ocorrência ou sobre como usar o app.",
};

/** Aba Assistente: conversa que responde sobre o app e sobre as ocorrências do feed (tudo no aparelho). */
export function Assistente({ eventos, agora, onAbrir, avisoSemServidor }: Props) {
  const [mensagens, setMensagens] = useState<Mensagem[]>([BOAS_VINDAS]);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const lista = useRef<HTMLDivElement>(null);
  const seq = useRef(1);
  const idCampo = useId();

  useEffect(() => {
    lista.current?.scrollTo({ top: lista.current.scrollHeight, behavior: "smooth" });
  }, [mensagens, pensando]);

  function perguntar(pergunta: string) {
    const p = pergunta.trim().slice(0, 300);
    if (!p || pensando) return;
    setMensagens((m) => [...m, { id: seq.current++, autor: "pessoa", texto: p }]);
    setTexto("");
    setPensando(true);
    void (async () => {
      const local = responder(p, eventos, agora ?? new Date());
      const doAgente = await perguntarAoAgente(p);
      const msg: Mensagem = doAgente
        ? // Resposta do PiAgent; os atalhos para as ocorrências citadas vêm da busca local no feed.
          { id: seq.current++, autor: "assistente", texto: doAgente, eventos: local.eventos }
        : { id: seq.current++, autor: "assistente", ...local, local: true, aviso: avisoSemServidor };
      setMensagens((m) => [...m, msg]);
      setPensando(false);
    })();
  }

  function enviar(e: FormEvent) {
    e.preventDefault();
    perguntar(texto);
  }

  const ultima = mensagens[mensagens.length - 1];
  const mostrarSugestoes = !pensando && (mensagens.length <= 1 || ultima.sugerir === true);

  return (
    <div className="cel-assistente">
      <header className="cel-assistente__topo">
        <span className="cel-assistente__avatar" aria-hidden="true">
          <Icone id="chat" />
        </span>
        <div>
          <h2 className="cel-subtitulo">Assistente</h2>
          <p className="cel-apoio">PiAgent · responde sobre o app e o feed de agora</p>
        </div>
      </header>

      <div className="cel-assistente__conversa" ref={lista} role="log" aria-live="polite" aria-label="Conversa com o assistente">
        {mensagens.map((m) => (
          <div key={m.id} className={`cel-msg cel-msg--${m.autor}`}>
            <p className="cel-msg__texto">{m.texto}</p>
            {m.aviso && <p className="cel-msg__nota">{m.aviso}</p>}
            {m.local && <p className="cel-msg__nota">Resposta automática: o assistente com IA não respondeu a tempo.</p>}
            {m.eventos && m.eventos.length > 0 && (
              <ul className="cel-msg__eventos">
                {m.eventos.map((e) => (
                  <li key={e.id}>
                    <button type="button" className="cel-msg__evento" onClick={() => onAbrir(e)}>
                      <IconeDoTipo tipo={e.tipo} tamanho="pequeno" />
                      <span>{e.titulo}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
        {pensando && (
          <div className="cel-msg cel-msg--assistente cel-msg--pensando" role="status" aria-label="Escrevendo resposta">
            <span />
            <span />
            <span />
          </div>
        )}
        {mostrarSugestoes && (
          <div className="cel-sugestoes" aria-label="Sugestões de pergunta">
            {SUGESTOES.map((s) => (
              <button key={s} type="button" className="cel-chip" onClick={() => perguntar(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
      </div>

      <form className="cel-assistente__campo" onSubmit={enviar}>
        <label htmlFor={idCampo} className="so-leitor">
          Sua pergunta
        </label>
        <input
          id={idCampo}
          type="text"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Pergunte sobre um bairro ou o app"
          maxLength={300}
          autoComplete="off"
          enterKeyHint="send"
        />
        <button type="submit" className="cel-assistente__enviar" disabled={!texto.trim() || pensando} aria-label="Enviar">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      </form>
    </div>
  );
}
