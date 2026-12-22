import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { gravarContaMercadoLivre } from "@/lib/mercado-livre/conta";
import {
  buscarApelido,
  COOKIE_OAUTH_ML,
  ErroMercadoLivre,
  iguaisEmTempoConstante,
  lerPedidoOauth,
  trocarCodigo,
} from "@/lib/mercado-livre/oauth";

function limparCookie(resposta: NextResponse, seguro: boolean) {
  resposta.cookies.set(COOKIE_OAUTH_ML, "", {
    httpOnly: true,
    secure: seguro,
    sameSite: "lax",
    maxAge: 0,
    path: "/",
  });
  return resposta;
}

function voltarAoPainel(request: NextRequest, codigo?: string) {
  const url = new URL("/painel", request.url);
  if (codigo) url.searchParams.set("ml", codigo);
  return limparCookie(NextResponse.redirect(url), request.nextUrl.protocol === "https:");
}

function codigoDoErro(valor: string | null): string {
  if (valor === "invalid_operator_user_id") return "operador";
  if (valor === "access_denied") return "cancelado";
  return "falha";
}

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // Sem sessão o código não é trocado: o token ficaria sem dono no Pilar.
  if (!user) return NextResponse.redirect(new URL("/login", request.url));

  const params = request.nextUrl.searchParams;
  const erroMl = params.get("error");
  if (erroMl) return voltarAoPainel(request, codigoDoErro(erroMl));

  const pedido = lerPedidoOauth(request.cookies.get(COOKIE_OAUTH_ML)?.value);
  const state = params.get("state") ?? "";
  const code = params.get("code") ?? "";
  if (!pedido || !code || !iguaisEmTempoConstante(pedido.state, state)) {
    return voltarAoPainel(request, "estado");
  }

  try {
    const tokens = await trocarCodigo(code, pedido.code_verifier);
    const apelido = await buscarApelido(tokens.access_token);
    await gravarContaMercadoLivre(supabase, user.id, tokens, apelido);
    return voltarAoPainel(request);
  } catch (erro) {
    if (erro instanceof ErroMercadoLivre && erro.codigo === "invalid_operator_user_id") {
      return voltarAoPainel(request, "operador");
    }
    if (erro instanceof ErroMercadoLivre && erro.codigo === "config") {
      return voltarAoPainel(request, "config");
    }
    return voltarAoPainel(request, "falha");
  }
}
