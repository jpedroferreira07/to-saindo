import type { ModoId } from "@/lib/modos";
import { Veiculo } from "./Veiculo";

export type Direcao = "dir" | "esq";

/**
 * Transição entre telas e abas: um painel escuro atravessa a tela com um único veículo sorteado, no centro.
 * Para a direita o veículo vai para a direita; para a esquerda ele se vira e vai para a esquerda.
 * A troca acontece no meio da animação, quando o painel cobre tudo (ver `transitar` em App.tsx).
 */
export function Cortina({ direcao, veiculo }: { direcao: Direcao; veiculo: ModoId }) {
  return (
    <div className={`cortina cortina--${direcao}`} aria-hidden="true">
      <Veiculo modo={veiculo} className="cortina__veiculo" />
    </div>
  );
}
