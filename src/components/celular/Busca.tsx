"use client";

import { useEffect, useId, useRef, useState } from "react";
import { buscarLugares, type Lugar } from "@/lib/api";
import { Icone } from "../icones";

interface Props {
  rotulo: string;
  placeholder: string;
  valorInicial?: string;
  onEscolher: (l: Lugar) => void;
  /** Atalho opcional no topo da lista (ex.: "Minha localização"). */
  atalho?: { rotulo: string; acao: () => void };
}

/** Campo de busca de bairro, endereço ou lugar, sempre dentro do estado do Rio de Janeiro (lista local primeiro, depois o geocodificador). */
export function Busca({ rotulo, placeholder, valorInicial = "", onEscolher, atalho }: Props) {
  const id = useId();
  const [texto, setTexto] = useState(valorInicial);
  const [lista, setLista] = useState<Lugar[]>([]);
  const [aberta, setAberta] = useState(false);
  const [buscando, setBuscando] = useState(false);
  const ultimo = useRef(0);

  useEffect(() => {
    const t = texto.trim();
    if (t.length < 2 || !aberta) return;
    const seq = ++ultimo.current;
    const timer = window.setTimeout(async () => {
      setBuscando(true);
      const achados = await buscarLugares(t).catch(() => []);
      if (seq === ultimo.current) {
        setLista(achados.slice(0, 6));
        setBuscando(false);
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [texto, aberta]);

  function escolher(l: Lugar) {
    setTexto(l.nome);
    setAberta(false);
    onEscolher(l);
  }

  return (
    <div className="cel-busca">
      <label className="so-leitor" htmlFor={id}>
        {rotulo}
      </label>
      <div className="cel-busca__campo">
        <Icone id="busca" />
        <input
          id={id}
          type="search"
          role="combobox"
          aria-autocomplete="list"
          autoComplete="off"
          placeholder={placeholder}
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setAberta(true);
          }}
          onFocus={() => setAberta(true)}
          aria-expanded={aberta}
          aria-controls={`${id}-lista`}
        />
      </div>
      {aberta && (texto.trim().length >= 2 || atalho) && (
        <ul id={`${id}-lista`} className="cel-busca__lista" role="listbox">
          {atalho && (
            <li>
              <button
                type="button"
                className="cel-busca__opcao"
                onClick={() => {
                  setTexto(atalho.rotulo);
                  setAberta(false);
                  atalho.acao();
                }}
              >
                <Icone id="local" />
                {atalho.rotulo}
              </button>
            </li>
          )}
          {buscando && <li className="cel-busca__vazio">Buscando…</li>}
          {!buscando && texto.trim().length >= 2 && lista.length === 0 && <li className="cel-busca__vazio">Nada encontrado no estado do Rio com esse nome.</li>}
          {lista.map((l) => (
            <li key={`${l.nome}-${l.lat}-${l.lng}`}>
              <button type="button" className="cel-busca__opcao" onClick={() => escolher(l)}>
                <Icone id="pin" />
                <span>
                  {l.nome}
                  {l.bairro && l.bairro !== l.nome && <small>{l.bairro}</small>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
