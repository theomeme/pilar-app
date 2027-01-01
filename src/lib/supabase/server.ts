import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { ipDoVendedor } from "@/lib/ip-vendedor";
import { cookieSessao } from "./cookie-sessao";

async function opcoesSessao() {
  const cookieStore = await cookies();
  return {
    cookieOptions: cookieSessao,
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options?: object }[]) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options),
          );
        } catch {
          // Chamado de um Server Component: o middleware renova a sessão.
        }
      },
    },
  };
}

export async function createClient() {
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    await opcoesSessao(),
  );
}

function chaveSecretaLogin(): string | null {
  const chave = process.env.SUPABASE_SECRET_KEY?.trim() ?? "";
  // Só a chave secreta nova encaminha IP. A service_role legada nunca entra aqui.
  return chave.startsWith("sb_secret_") ? chave : null;
}

/**
 * Cliente só para as três chamadas de login. Com chave `sb_secret_` e IP válido,
 * encaminha o IP do vendedor para o limite de tentativas do Auth. Sem isso, usa
 * a chave pública, como o restante do app. Não devolve o cliente inteiro: a
 * chave secreta ignora o RLS.
 */
export async function createClienteLogin() {
  const ip = ipDoVendedor(await headers());
  const chaveSecreta = chaveSecretaLogin();
  const encaminharIp = Boolean(chaveSecreta && ip);

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    encaminharIp ? chaveSecreta! : process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      ...(await opcoesSessao()),
      ...(encaminharIp ? { global: { headers: { "sb-forwarded-for": ip! } } } : {}),
    },
  );

  return {
    signInWithOtp: supabase.auth.signInWithOtp.bind(supabase.auth),
    verifyOtp: supabase.auth.verifyOtp.bind(supabase.auth),
    exchangeCodeForSession: supabase.auth.exchangeCodeForSession.bind(supabase.auth),
  };
}
