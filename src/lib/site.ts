/** Origem de um endereço (aceita "meusite.com" sem protocolo); null se não for um endereço válido. */
function origem(valor: string | undefined): string | null {
  if (!valor) return null;
  for (const candidato of [valor, `https://${valor}`]) {
    try {
      return new URL(candidato).origin;
    } catch {
      // tenta a próxima forma
    }
  }
  return null;
}

/** Endereço público do site (links de compartilhamento, robots e sitemap). Defina NEXT_PUBLIC_SITE_URL no deploy. */
export const SITE = origem(process.env.NEXT_PUBLIC_SITE_URL) ?? origem(process.env.VERCEL_PROJECT_PRODUCTION_URL) ?? "http://localhost:3000";
