"use client";

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { normalizar } from "@/lib/bairros";
import type { Evento } from "@/lib/eventos";
import { bairrosDaCidade, cidadeDoFiltro, slugDoBairro } from "@/lib/filtros";
import { CAPITAL, MUNICIPIOS, type Municipio, type RegiaoRJ } from "@/lib/municipios";

const ORDEM_REGIOES: readonly RegiaoRJ[] = ["Metropolitana", "Baixada", "Leste", "Serrana", "Lagos", "Norte", "Noroeste", "Sul", "Costa Verde", "Centro-Sul"];
const ROTULO_REGIAO: Record<RegiaoRJ, string> = {
  Metropolitana: "Região Metropolitana",
  Baixada: "Baixada Fluminense",
  Leste: "Leste Fluminense",
  Serrana: "Região Serrana",
  Lagos: "Região dos Lagos",
  Norte: "Norte Fluminense",
  Noroeste: "Noroeste Fluminense",
  Sul: "Sul Fluminense",
  "Costa Verde": "Costa Verde",
  "Centro-Sul": "Centro-Sul Fluminense",
};

interface Props {
  /** Slug do município; null é a capital. */
  cidade: string | null;
  /** Slug do bairro; null é a cidade toda. */
  bairro: string | null;
  eventos: readonly Evento[];
  /** Cidade e bairro mudam juntos: trocar de cidade zera o bairro. */
  onMudar: (cidade: string | null, bairro: string | null) => void;
  /** Esconde os rótulos (o campo já tem contexto na tela), mas os leitores de tela continuam ouvindo. */
  oculto?: boolean;
  /** `celular`: dois campos lado a lado no formato de pílula do app de celular. */
  variante?: "celular";
  /** Só o campo de cidade (o bairro some): para barras estreitas, onde a busca já leva a um bairro. */
  somenteCidade?: boolean;
}

type Item = { tipo: "grupo"; regiao: RegiaoRJ } | { tipo: "cidade"; municipio: Municipio };

/** Cidade (92 municípios, com busca por nome) e, logo abaixo, os bairros dela. A mesma peça no site e no celular. */
export function SeletorCidade({ cidade, bairro, eventos, onMudar, oculto = false, variante, somenteCidade = false }: Props) {
  const id = useId();
  const atual = cidadeDoFiltro(cidade);
  const [aberto, setAberto] = useState(false);
  const [consulta, setConsulta] = useState("");
  const [ativo, setAtivo] = useState(0);
  const raiz = useRef<HTMLDivElement>(null);

  const itens = useMemo<Item[]>(() => {
    const q = normalizar(consulta.trim());
    // Casa o começo de qualquer palavra do nome ("mac" acha Macaé e Cachoeiras de Macacu, não Armação dos Búzios).
    const lista = MUNICIPIOS.filter((m) => !q || normalizar(m.nome).split(" ").some((p) => p.startsWith(q)) || normalizar(m.nome).startsWith(q));
    const saida: Item[] = [];
    for (const regiao of ORDEM_REGIOES) {
      const daRegiao = lista.filter((m) => m.regiao === regiao).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      if (daRegiao.length === 0) continue;
      saida.push({ tipo: "grupo", regiao });
      for (const municipio of daRegiao) saida.push({ tipo: "cidade", municipio });
    }
    return saida;
  }, [consulta]);
  const opcoes = useMemo(() => itens.flatMap((i) => (i.tipo === "cidade" ? [i.municipio] : [])), [itens]);

  // A opção ativa acompanha o teclado dentro da lista que rola.
  useEffect(() => {
    if (aberto) document.getElementById(`${id}-op-${ativo}`)?.scrollIntoView({ block: "nearest" });
  }, [aberto, ativo, id]);

  function abrir() {
    if (aberto) return;
    const i = opcoes.findIndex((m) => m.ibge === atual.ibge);
    setAtivo(i >= 0 ? i : 0);
    setAberto(true);
  }

  function fechar() {
    setAberto(false);
    setConsulta("");
  }

  function escolher(m: Municipio) {
    fechar();
    // Escolher a mesma cidade de novo não apaga o bairro.
    if (m.ibge === atual.ibge) return;
    onMudar(m.ibge === CAPITAL.ibge ? null : m.slug, null);
  }

  function teclas(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!aberto) return abrir();
      if (opcoes.length === 0) return;
      setAtivo((a) => (e.key === "ArrowDown" ? (a + 1) % opcoes.length : (a - 1 + opcoes.length) % opcoes.length));
    } else if (e.key === "Home" && aberto) {
      e.preventDefault();
      setAtivo(0);
    } else if (e.key === "End" && aberto) {
      e.preventDefault();
      setAtivo(Math.max(0, opcoes.length - 1));
    } else if (e.key === "Enter" && aberto) {
      e.preventDefault();
      if (opcoes[ativo]) escolher(opcoes[ativo]);
    } else if (e.key === "Escape" && aberto) {
      e.preventDefault();
      e.stopPropagation();
      fechar();
    }
  }

  const bairros = useMemo(() => bairrosDaCidade(eventos, atual), [eventos, atual]);
  let indice = -1;

  return (
    <div
      className={`seletor-cidade${variante ? ` seletor-cidade--${variante}` : ""}${somenteCidade ? " seletor-cidade--so-cidade" : ""}`}
      ref={raiz}
      onBlur={(e) => {
        if (!raiz.current?.contains(e.relatedTarget as Node | null)) fechar();
      }}
    >
      <div className="campo campo--bairro seletor-cidade__cidade">
        <label htmlFor={`${id}-cidade`} className={oculto ? "so-leitor" : undefined}>
          Cidade
        </label>
        <input
          id={`${id}-cidade`}
          type="text"
          role="combobox"
          autoComplete="off"
          spellCheck={false}
          aria-expanded={aberto}
          aria-controls={`${id}-lista`}
          aria-autocomplete="list"
          aria-activedescendant={aberto && opcoes.length > 0 ? `${id}-op-${ativo}` : undefined}
          placeholder="Buscar cidade"
          value={aberto ? consulta : atual.nome}
          onFocus={abrir}
          onClick={abrir}
          onChange={(e) => {
            setConsulta(e.target.value);
            setAtivo(0);
            setAberto(true);
          }}
          onKeyDown={teclas}
        />
        {aberto && (
          <ul id={`${id}-lista`} role="listbox" aria-label="Cidades do estado do Rio de Janeiro" className="seletor-cidade__lista">
            {opcoes.length === 0 && (
              <li role="presentation" className="seletor-cidade__vazio">
                Nenhuma cidade com esse nome.
              </li>
            )}
            {itens.map((item) => {
              if (item.tipo === "grupo") {
                return (
                  <li key={item.regiao} role="presentation" className="seletor-cidade__grupo">
                    {ROTULO_REGIAO[item.regiao]}
                  </li>
                );
              }
              indice += 1;
              const i = indice;
              const m = item.municipio;
              return (
                <li
                  key={m.ibge}
                  id={`${id}-op-${i}`}
                  role="option"
                  aria-selected={m.ibge === atual.ibge}
                  className={`seletor-cidade__opcao${i === ativo ? " seletor-cidade__opcao--ativa" : ""}`}
                  // mouseDown antes do blur do campo: senão a lista fecharia antes do clique valer.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => escolher(m)}
                >
                  {m.nome}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <div className="campo campo--bairro seletor-cidade__bairro" hidden={somenteCidade}>
        <label htmlFor={`${id}-bairro`} className={oculto ? "so-leitor" : undefined}>
          Bairro
        </label>
        <select id={`${id}-bairro`} value={bairro ?? ""} onChange={(e) => onMudar(cidade, e.target.value || null)}>
          <option value="">Cidade toda</option>
          {bairros.map((nome) => (
            <option key={nome} value={slugDoBairro(nome)}>
              {nome}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}
