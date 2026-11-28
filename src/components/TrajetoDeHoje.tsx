"use client";

import { useEffect, useState } from "react";
import { z } from "zod";
import { horaDoRio } from "@/lib/eventos";
import { ativarAviso, desativarAviso, suportaPush } from "@/lib/push";
import { clienteNavegador } from "@/lib/supabase-cliente";

const RecomendacaoDaTela = z.object({
  versao: z.number(),
  sair_as: z.string(),
  caminho: z.string(),
  duracao_min: z.number(),
  folga_min: z.number(),
  resumo: z.string(),
  ocorrencias: z.array(z.string()),
  gerada_por: z.enum(["agente", "regra"]),
});
type Recomendacao = z.infer<typeof RecomendacaoDaTela>;

/** "2026-11-30" no horário do Rio (a coluna `dia` das recomendações). */
function hojeNoRio(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

type Estado = { tipo: "carregando" } | { tipo: "erro" } | { tipo: "vazio" } | { tipo: "pronto"; rec: Recomendacao };

async function lerRecomendacaoDeHoje(): Promise<Estado> {
  const db = clienteNavegador();
  if (!db) return { tipo: "erro" };
  const { data, error } = await db
    .from("recommendations")
    .select("versao, sair_as, caminho, duracao_min, folga_min, resumo, ocorrencias, gerada_por")
    .eq("dia", hojeNoRio())
    .order("versao", { ascending: false })
    .limit(1);
  if (error) return { tipo: "erro" };
  const lida = RecomendacaoDaTela.safeParse(data?.[0]);
  return lida.success ? { tipo: "pronto", rec: lida.data } : { tipo: "vazio" };
}

interface Props {
  /** Token da sessão (para ativar o push) e quantas rotas a pessoa tem. */
  accessToken: string;
  quantidadeDeRotas: number;
}

/**
 * Cartão "Seu trajeto de hoje": mostra a recomendação do agente (a mesma do push) e pede a permissão de
 * aviso SÓ depois da primeira rota, por clique. É a alternativa para quem negou o push e para leitor de tela.
 */
export function TrajetoDeHoje({ accessToken, quantidadeDeRotas }: Props) {
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });
  // Este componente só monta no navegador (a conta carrega com ssr: false), então ler o suporte aqui é seguro.
  const [permissao, setPermissao] = useState<NotificationPermission | "indisponivel">(() => (suportaPush() ? Notification.permission : "indisponivel"));
  const [mensagem, setMensagem] = useState("");
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    let vivo = true;
    void lerRecomendacaoDeHoje().then((e) => {
      if (vivo) setEstado(e);
    });
    return () => {
      vivo = false;
    };
  }, [quantidadeDeRotas]);

  function tentarDeNovo() {
    setEstado({ tipo: "carregando" });
    void lerRecomendacaoDeHoje().then(setEstado);
  }

  async function ativar() {
    setOcupado(true);
    setMensagem("");
    const r = await ativarAviso(accessToken);
    setPermissao(suportaPush() ? Notification.permission : "indisponivel");
    setMensagem(r.ok ? "Avisos ativados neste aparelho." : r.mensagem);
    setOcupado(false);
  }

  async function desativar() {
    setOcupado(true);
    try {
      await desativarAviso(accessToken);
      setMensagem("Avisos desligados neste aparelho.");
    } catch {
      setMensagem("Não consegui desligar agora. Tente de novo.");
    }
    setOcupado(false);
  }

  if (quantidadeDeRotas === 0) return null;

  return (
    <section aria-labelledby="titulo-trajeto-hoje" style={{ margin: "12px 0", padding: "12px 14px", border: "1px solid var(--linha)", borderRadius: "var(--raio)" }}>
      <h3 id="titulo-trajeto-hoje" style={{ margin: 0 }}>
        Seu trajeto de hoje
      </h3>
      <div aria-live="polite">
        {estado.tipo === "carregando" && <p className="nota">Carregando…</p>}
        {estado.tipo === "erro" && (
          <p className="nota">
            Não consegui carregar o aviso agora.{" "}
            <button type="button" className="botao botao--escuro botao--pequeno" onClick={tentarDeNovo}>
              Tentar de novo
            </button>
          </p>
        )}
        {estado.tipo === "vazio" && <p className="nota">Ainda não há aviso para hoje. Ele é preparado cerca de 1 hora antes da hora de sair, nos dias que você marcou.</p>}
        {estado.tipo === "pronto" && (
          <div>
            <p style={{ margin: "8px 0 0", fontSize: "1.1rem" }}>
              <strong>Saia às {horaDoRio(estado.rec.sair_as)}</strong> por {estado.rec.caminho}
              {estado.rec.versao === 2 && " (atualizado)"}
            </p>
            <p style={{ margin: "6px 0 0" }}>{estado.rec.resumo}</p>
            <p className="nota">
              {estado.rec.duracao_min} min sem trânsito em tempo real, mais {estado.rec.folga_min} min de folga. {estado.rec.ocorrencias.length}{" "}
              {estado.rec.ocorrencias.length === 1 ? "ocorrência considerada" : "ocorrências consideradas"}.{" "}
              {estado.rec.gerada_por === "agente" ? "Análise feita pelo agente de IA." : "Aviso por regra fixa (o agente não respondeu a tempo)."}
            </p>
          </div>
        )}
      </div>

      {permissao === "default" && (
        <p style={{ margin: "10px 0 0" }}>
          <button type="button" className="botao botao--led botao--pequeno" onClick={() => void ativar()} disabled={ocupado}>
            Receber o aviso no celular
          </button>
        </p>
      )}
      {permissao === "granted" && (
        <p style={{ margin: "10px 0 0" }}>
          <button type="button" className="botao botao--escuro botao--pequeno" onClick={() => void desativar()} disabled={ocupado}>
            Desligar avisos neste aparelho
          </button>
        </p>
      )}
      {permissao === "denied" && <p className="nota">Os avisos estão bloqueados no navegador. Este cartão mostra o mesmo aviso quando você abre o app.</p>}
      {permissao === "indisponivel" && <p className="nota">Este aparelho não recebe avisos do navegador. No iPhone, adicione o app à tela inicial para ativá-los.</p>}
      <p className="nota" role="status">
        {mensagem}
      </p>
    </section>
  );
}
