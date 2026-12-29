import { NextResponse, type NextRequest } from "next/server";
import { limparConfirmacao } from "@/lib/confirmacao-login";
import { classificarErroCallback, temVerificadorPkce } from "@/lib/login";
import { createClienteLogin } from "@/lib/supabase/server";

function voltarAoLogin(origin: string, falha: "navegador" | "link") {
  return NextResponse.redirect(`${origin}/login?erro=${falha}`);
}

// Destino do link de login enviado por e-mail.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const erroCodigo = searchParams.get("error_code") ?? searchParams.get("error");
  const erroDescricao = searchParams.get("error_description");
  const verificador = temVerificadorPkce(request.cookies.getAll());

  if (!code) {
    const falha = classificarErroCallback(
      erroCodigo || erroDescricao
        ? { code: erroCodigo ?? undefined, message: erroDescricao ?? undefined }
        : null,
    );
    return voltarAoLogin(origin, falha);
  }

  if (!verificador) return voltarAoLogin(origin, "navegador");

  const supabase = await createClienteLogin();
  const { error } = await supabase.exchangeCodeForSession(code);
  if (!error) {
    await limparConfirmacao();
    return NextResponse.redirect(`${origin}/acesso-confirmado`);
  }

  return voltarAoLogin(
    origin,
    classificarErroCallback(error, { temCodigo: true, temVerificador: verificador }),
  );
}
