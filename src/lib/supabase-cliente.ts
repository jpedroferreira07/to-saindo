import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Cliente único do Supabase no navegador (login, perfil, rotas e tempo real).
 * Só usa a chave pública (publishable/anon): o que cada pessoa pode ler ou gravar é decidido pelo RLS no banco.
 * Um cliente só evita o aviso de "várias instâncias de auth" e compartilha a sessão entre os recursos.
 */
let cliente: SupabaseClient | null = null;

export function clienteNavegador(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const chave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !chave) return null;
  cliente ??= createClient(url, chave, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
  return cliente;
}
