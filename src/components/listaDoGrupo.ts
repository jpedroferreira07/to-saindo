import * as maplibregl from "maplibre-gl";
import type { Map as MapaGL, Popup } from "maplibre-gl";
import type { Evento } from "@/lib/eventos";
import { TIPOS } from "@/lib/tipos";

/**
 * Lista das ocorrências de um grupo que não se separa com zoom (várias no mesmo ponto, como notícias no centro do bairro).
 * Abre num balão do próprio mapa; cada item é um botão que seleciona a ocorrência. Os títulos vêm de fontes externas:
 * entram só como texto (textContent), nunca como HTML.
 */
export function abrirListaDoGrupo(
  mapa: MapaGL,
  ponto: [number, number],
  eventos: readonly Evento[],
  aoEscolher: (id: string) => void,
): Popup | null {
  if (eventos.length === 0) return null;
  const caixa = document.createElement("div");
  caixa.className = "lista-grupo";

  const titulo = document.createElement("p");
  titulo.className = "lista-grupo__titulo";
  titulo.id = `lista-grupo-${Date.now()}`;
  titulo.textContent = `${eventos.length} ocorrências neste ponto`;
  caixa.append(titulo);

  const lista = document.createElement("ul");
  lista.setAttribute("aria-labelledby", titulo.id);
  let balao: Popup | null = null;
  for (const e of eventos) {
    const item = document.createElement("li");
    const botao = document.createElement("button");
    botao.type = "button";
    botao.className = "lista-grupo__item";
    const tipo = document.createElement("span");
    tipo.className = "lista-grupo__tipo";
    tipo.textContent = TIPOS[e.tipo]?.rotulo ?? "Ocorrência";
    const texto = document.createElement("span");
    texto.textContent = e.titulo;
    botao.append(tipo, texto);
    botao.addEventListener("click", () => {
      balao?.remove();
      aoEscolher(e.id);
    });
    item.append(botao);
    lista.append(item);
  }
  caixa.append(lista);

  // Esc fecha a lista (o teclado não tem como clicar fora do balão).
  caixa.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") balao?.remove();
  });

  // A barra de busca cobre o alto do mapa: o grupo sobe para ~30% da altura e a lista abre para baixo dele, inteira à vista.
  const altura = mapa.getContainer().clientHeight;
  mapa.easeTo({ center: ponto, offset: [0, -altura * 0.2], duration: 300 });
  balao = new maplibregl.Popup({ anchor: "top", closeButton: true, closeOnClick: true, maxWidth: "300px", offset: 18, className: "balao-grupo" })
    .setLngLat(ponto)
    .setDOMContent(caixa)
    .addTo(mapa);
  balao.getElement().querySelector(".maplibregl-popup-close-button")?.setAttribute("aria-label", "Fechar lista");
  // Leva o foco para o primeiro item: quem usa teclado ou leitor de tela já começa dentro da lista.
  caixa.querySelector<HTMLButtonElement>(".lista-grupo__item")?.focus();
  return balao;
}

/** Ids únicos de uma lista de feições do mapa (o mesmo ponto pode vir repetido de tiles vizinhos). */
export function idsUnicos(features: ReadonlyArray<{ properties?: Record<string, unknown> | null }>): string[] {
  const ids = features.map((f) => f.properties?.id).filter((id): id is string => typeof id === "string");
  return [...new Set(ids)];
}
