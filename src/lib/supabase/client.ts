import { createBrowserClient } from "@supabase/ssr";

/**
 * Não enxerga a sessão, que fica num cookie HttpOnly. Aqui o vendedor é só um visitante.
 * Para ler ou mudar dados dele, use o cliente de `./server` numa página ou Server Action.
 */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  );
}
