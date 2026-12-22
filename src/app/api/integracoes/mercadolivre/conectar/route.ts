import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  aleatorioOauth,
  COOKIE_OAUTH_ML,
  modoSimulado,
  opcoesCookieOauth,
  serializarPedidoOauth,
  urlAutorizacao,
} from "@/lib/mercado-livre/oauth";

function destinoPainel(request: NextRequest, codigo: string) {
  return NextResponse.redirect(new URL(`/painel?ml=${codigo}`, request.url));
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.redirect(new URL("/login", request.url));

  const pedido = { state: aleatorioOauth(), code_verifier: aleatorioOauth() };
  const seguro = request.nextUrl.protocol === "https:";

  let destino: URL;
  if (modoSimulado()) {
    destino = new URL("/api/integracoes/mercadolivre/callback", request.nextUrl.origin);
    destino.searchParams.set("code", "codigo-simulado");
    destino.searchParams.set("state", pedido.state);
  } else {
    try {
      destino = new URL(urlAutorizacao(pedido));
    } catch {
      return destinoPainel(request, "config");
    }
  }

  const resposta = NextResponse.redirect(destino);
  resposta.cookies.set(COOKIE_OAUTH_ML, serializarPedidoOauth(pedido), opcoesCookieOauth(seguro));
  return resposta;
}
