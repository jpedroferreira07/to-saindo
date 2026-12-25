import { SIGNIFICADO_CALOR, SIGNIFICADO_ESTAGIO, type SituacaoDaCidade } from "@/lib/cidade";
import { horaDoRio } from "@/lib/eventos";
import { Icone } from "./icones";

const DIA_E_MES = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" });

/**
 * Aviso no topo com o estágio operacional e o nível de calor da capital (COR). Uma linha; ao abrir, diz o que cada nível significa.
 * O nível vem sempre por extenso ("Calor 5 de 5"), nunca só pela cor. `<details>` nativo: teclado e leitor de tela já funcionam.
 */
export function AvisoDaCidade({ situacao, variante }: { situacao: SituacaoDaCidade | null; variante: "faixa" | "cartao" }) {
  if (!situacao) return null;
  const { estagio, calor } = situacao;
  return (
    <details className={`cidade-aviso cidade-aviso--${variante}`}>
      <summary>
        <Icone id={calor ? "sol" : "predios"} />
        <span className="cidade-aviso__resumo">
          {/* No celular não cabe em uma linha, e o seletor de cidade já está logo acima. */}
          <span className={variante === "cartao" ? "so-leitor" : undefined}>Cidade do Rio: </span>
          {calor && <strong>Calor {calor.nivel} de 5</strong>}
          {calor && estagio && " · "}
          {estagio && <strong>Estágio {estagio.nivel} de 5</strong>}
        </span>
        <span className="cidade-aviso__abrir" aria-hidden="true" />
      </summary>
      <div className="cidade-aviso__corpo">
        {calor && (
          <p>
            <strong>Calor {calor.nivel}:</strong> {SIGNIFICADO_CALOR[calor.nivel]} Beba água e evite o sol forte.{" "}
            <a href="https://cor.rio/niveis-de-calor/" target="_blank" rel="noopener noreferrer">
              Níveis de calor<span className="so-leitor"> (abre em nova aba)</span>
            </a>
          </p>
        )}
        {estagio && (
          <p>
            <strong>Estágio {estagio.nivel}:</strong> {SIGNIFICADO_ESTAGIO[estagio.nivel]}
            {estagio.desde && ` Desde ${DIA_E_MES.format(new Date(estagio.desde))}, às ${horaDoRio(estagio.desde)}.`}{" "}
            <a href="https://cor.rio/estagios-operacionais-da-cidade/" target="_blank" rel="noopener noreferrer">
              Estágios da cidade<span className="so-leitor"> (abre em nova aba)</span>
            </a>
          </p>
        )}
        <p>Fonte: Centro de Operações Rio (COR).</p>
      </div>
    </details>
  );
}
