import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Clientes do Supabase para as rotas de API. SÓ IMPORTAR EM CÓDIGO DE SERVIDOR (src/app/api/**):
 * o cliente de serviço usa a chave secreta, que ignora o RLS.
 */
const opcoes = { auth: { persistSession: false, autoRefreshToken: false } } as const;

function exigir(nome: string): string {
  const valor = process.env[nome];
  if (!valor) throw new Error(`Variável de ambiente ${nome} não configurada`);
  return valor;
}

/** Leitura pública: respeita o RLS (só ocorrências ativas). Use para tudo que o navegador também poderia ver. */
export function clienteLeitura(): SupabaseClient {
  return createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("NEXT_PUBLIC_SUPABASE_ANON_KEY"), opcoes);
}

/** Escrita pelo servidor (coletores, reportes). Ignora o RLS: nunca expor o resultado sem filtrar. */
export function clienteServico(): SupabaseClient {
  return createClient(exigir("NEXT_PUBLIC_SUPABASE_URL"), exigir("SUPABASE_SERVICE_ROLE_KEY"), opcoes);
}
