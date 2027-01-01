import { createClient } from "@supabase/supabase-js";

/**
 * Cliente da rotina que roda sem vendedor logado. A chave ignora a RLS, então toda consulta aos
 * dados de uma conta filtra por `user_id`. Só `src/lib/sincronizacao/` e as rotas chamadas por
 * outro servidor importam este arquivo.
 */
export function createClienteSincronizacao() {
  const chave = process.env.SUPABASE_SYNC_KEY?.trim() ?? "";
  // Só a chave secreta nova, que pode ser revogada sozinha. A service_role legada nunca entra aqui.
  if (!chave.startsWith("sb_secret_")) throw new Error("SUPABASE_SYNC_KEY não é uma chave secreta");

  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, chave, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

export type ClienteSincronizacao = ReturnType<typeof createClienteSincronizacao>;
