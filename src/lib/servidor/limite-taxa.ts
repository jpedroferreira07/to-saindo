/**
 * Limite simples de requisições por IP, em memória.
 * shortcut: vale por instância do servidor (na Vercel cada instância conta separado); trocar por Upstash Redis se precisar de limite global.
 */
const janelas = new Map<string, { inicio: number; n: number }>();
const MAX_CHAVES = 5000;

export function ipDe(request: Request): string {
  const encaminhado = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (encaminhado || request.headers.get("x-real-ip") || "desconhecido").slice(0, 64);
}

/** true = pode seguir; false = passou do limite nesta janela. */
export function dentroDoLimite(chave: string, max: number, janelaMs: number, agora = Date.now()): boolean {
  const atual = janelas.get(chave);
  if (!atual || agora - atual.inicio >= janelaMs) {
    if (janelas.size >= MAX_CHAVES) janelas.delete(janelas.keys().next().value as string);
    janelas.set(chave, { inicio: agora, n: 1 });
    return true;
  }
  atual.n += 1;
  return atual.n <= max;
}
