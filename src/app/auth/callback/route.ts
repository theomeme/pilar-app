import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_DESTINO_PAUSA, destinoPausa, urlLoginPausa } from "@/lib/destino-pausa";
import { limparConfirmacao } from "@/lib/confirmacao-login";
import { classificarErroCallback, temVerificadorPkce } from "@/lib/login";
import { createClienteLogin } from "@/lib/supabase/server";

function voltarAoLogin(origin: string, falha: "navegador" | "link", destino?: string) {
  return NextResponse.redirect(`${origin}${urlLoginPausa(destino, { erro: falha })}`);
}

// Destino do link de login enviado por e-mail.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const erroCodigo = searchParams.get("error_code") ?? searchParams.get("error");
  const erroDescricao = searchParams.get("error_description");
  const cookies = request.cookies.getAll();
  const verificador = temVerificadorPkce(cookies);
  const destino = destinoPausa(cookies.find(({ name }) => name === COOKIE_DESTINO_PAUSA)?.value);

  if (!code) {
    const falha = classificarErroCallback(
      erroCodigo || erroDescricao
        ? { code: erroCodigo ?? undefined, message: erroDescricao ?? undefined }
        : null,
    );
    return voltarAoLogin(origin, falha, destino);
  }

  if (!verificador) return voltarAoLogin(origin, "navegador", destino);

  const supabase = await createClienteLogin();
  const { error } = await supabase.exchangeCodeForSession(code);
  if (!error) {
    await limparConfirmacao();
    return NextResponse.redirect(`${origin}${destino ?? "/acesso-confirmado"}`);
  }

  return voltarAoLogin(
    origin,
    classificarErroCallback(error, { temCodigo: true, temVerificador: verificador }),
    destino,
  );
}
