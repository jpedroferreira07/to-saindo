"use client";

import type { MinhaRegiao } from "@/lib/useMinhaRegiao";

/**
 * Faixa "Perto de mim": liga o acompanhamento da localização e filtra o mapa e o feed pela região da pessoa,
 * atualizando sozinha quando ela muda de bairro. Aparece nas duas abas.
 */
export function PertoDeMim({ local, bairroFiltrado }: { local: MinhaRegiao; bairroFiltrado: string | null }) {
  const { estado, regiao } = local;
  const ligado = estado === "ativo" || estado === "procurando";

  let texto: string;
  if (estado === "negado") texto = "Sem permissão de localização. Você ainda pode escolher o bairro na lista.";
  else if (estado === "indisponivel") texto = "Este aparelho não informa a localização. Escolha o bairro na lista.";
  else if (estado === "procurando") texto = "Procurando sua localização…";
  else if (estado === "ativo" && regiao?.situacao === "dentro") texto = `Você está perto de ${regiao.bairro.nome}. O mapa e o feed acompanham onde você está.`;
  else if (estado === "ativo" && regiao?.situacao === "fora-do-estado") texto = "Você parece estar fora do estado do Rio de Janeiro. O app cobre só o estado.";
  else if (estado === "ativo" && regiao?.situacao === "sem-bairro") texto = "Não achei um bairro da lista perto de você. Mostrando a cidade toda.";
  else if (estado === "ativo") texto = "Localização ligada.";
  else texto = "Veja só o que está acontecendo na sua região. Sua localização fica neste aparelho e não é enviada a ninguém.";

  return (
    <div className="perto" role="region" aria-label="Filtrar pela minha região">
      <p className="perto__texto" role="status">
        {texto}
        {ligado && bairroFiltrado === null && regiao?.situacao === "dentro" ? " Mostrando a cidade toda." : ""}
      </p>
      <button
        type="button"
        className={ligado ? "botao botao--contorno botao--pequeno" : "botao botao--led botao--pequeno"}
        aria-pressed={ligado}
        onClick={ligado ? local.desligar : local.ligar}
      >
        {ligado ? "Parar de usar minha localização" : "Perto de mim"}
      </button>
    </div>
  );
}
