/**
 * Worker do agente de rotas (docs/PLANO-APP.md, seção 14). Roda FORA da Vercel, numa máquina do time:
 *   npm run worker            -> a cada 5 minutos, até Ctrl+C
 *   npm run worker:uma-vez    -> uma rodada forçada (demo): ignora dia e janela de 60 min
 * Usa a chave secreta do Supabase (.env.local). O login do PiAgent fica em ~/.pi/agent/auth.json (nunca no Git).
 */
import type { Recomendacao, Rota } from "./tipos";
import { clienteServico } from "../src/lib/servidor/supabase";
import { iniciarAssistente } from "./assistente";
import { enviarPush, montarAviso } from "./push";
import { executarRodada, repositorioSupabase } from "./rodada";
import { repositorioFotosSupabase, triarFotos } from "./fotos";
import { repositorioTriagemSupabase, triarPendentes } from "./triagem";

const INTERVALO_MS = 5 * 60_000;
const log = (m: string) => console.log(`[worker ${new Date().toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" })}] ${m}`);

async function rodar(forcar: boolean): Promise<void> {
  const db = clienteServico();
  const avisar = async (_id: string, rota: Rota, rec: Recomendacao, versao: 1 | 2) => {
    const p = await enviarPush(db, rota.user_id, montarAviso(rota, rec, versao));
    log(`push: ${p.enviados} enviado(s), ${p.removidos} inscrição(ões) expirada(s) removida(s), ${p.falhas} falha(s)`);
  };
  const r = await executarRodada({ repo: repositorioSupabase(db), forcar, log, avisar });
  log(`fim: ${r.geradas.length} gerada(s), ${r.ignoradas} ignorada(s), ${r.erros} erro(s)`);

  // Triagem dos reportes pendentes pelo PiAgent. Falha aqui não pode derrubar o worker das rotas.
  try {
    const t = await triarPendentes({ repo: repositorioTriagemSupabase(db), log });
    log(`triagem: ${t.publicados} publicado(s), ${t.recusados} recusado(s), ${t.erros} erro(s)`);
  } catch (erro) {
    log(`triagem falhou: ${erro instanceof Error ? erro.message : String(erro)}`);
  }

  // Fotos dos reportes: o agente confere, o worker pixeliza as placas e publica. Falha aqui também não derruba o resto.
  try {
    const f = await triarFotos({ repo: repositorioFotosSupabase(db), log });
    if (f.aprovadas + f.recusadas + f.erros > 0) log(`fotos: ${f.aprovadas} aprovada(s), ${f.recusadas} recusada(s), ${f.erros} erro(s)`);
  } catch (erro) {
    log(`fotos falhou: ${erro instanceof Error ? erro.message : String(erro)}`);
  }
}

const umaVez = process.argv.includes("--uma-vez");
const forcar = process.argv.includes("--forcar") || umaVez;

if (umaVez) {
  rodar(forcar).catch((erro) => {
    console.error("[worker] falhou:", erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  });
} else {
  let ocupado = false;
  const tick = async () => {
    if (ocupado) return log("rodada anterior ainda em andamento, pulando");
    ocupado = true;
    try {
      await rodar(forcar);
    } catch (erro) {
      log(`rodada falhou: ${erro instanceof Error ? erro.message : String(erro)}`);
    } finally {
      ocupado = false;
    }
  };
  log("iniciado; uma rodada a cada 5 minutos");
  void tick();
  const timer = setInterval(() => void tick(), INTERVALO_MS);
  // Aba Assistente do app: responde as perguntas com o PiAgent em poucos segundos.
  const pararAssistente = iniciarAssistente(clienteServico(), log);
  process.on("SIGINT", () => {
    clearInterval(timer);
    pararAssistente();
    log("encerrado");
    process.exit(0);
  });
}
