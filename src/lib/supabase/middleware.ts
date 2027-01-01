import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { cookieSessao } from "./cookie-sessao";

const ROTAS_PUBLICAS = ["/", "/login", "/auth"];
/** Chamadas por outro servidor, sem sessão. Só o caminho exato: cada rota confere quem chamou. */
const ROTAS_DE_SERVIDOR = ["/api/sincronizacao/processar", "/api/integracoes/mercadolivre/notificacoes"];

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: cookieSessao,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const path = request.nextUrl.pathname;
  const publica =
    ROTAS_DE_SERVIDOR.includes(path) ||
    ROTAS_PUBLICAS.some((r) => path === r || path.startsWith(`${r}/`));

  if (!user && !publica) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  return response;
}
