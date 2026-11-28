/**
 * Worker do agente de rotas (docs/PLANO-APP.md, seção 14). Roda FORA da Vercel, numa máquina do time:
 *   npm run worker            -> a cada 5 minutos, até Ctrl+C
 *   npm run worker:uma-vez    -> uma rodada forçada (demo): ignora dia e janela de 60 min
 * Usa a chave secreta do Supabase (.env.local). O login do PiAgent fica em ~/.pi/agent/auth.json (nunca no Git).
 */
import { clienteServico } from "../src/lib/servidor/supabase";
import { executarRodada, repositorioSupabase } from "./rodada";

const INTERVALO_MS = 5 * 60_000;
const log = (m: string) => console.log(`[worker ${new Date().toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" })}] ${m}`);

async function rodar(forcar: boolean): Promise<void> {
  const repo = repositorioSupabase(clienteServico());
  const r = await executarRodada({ repo, forcar, log });
  log(`fim: ${r.geradas.length} gerada(s), ${r.ignoradas} ignorada(s), ${r.erros} erro(s)`);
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
  process.on("SIGINT", () => {
    clearInterval(timer);
    log("encerrado");
    process.exit(0);
  });
}
