"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { gravarConfirmacao, limparConfirmacao } from "@/lib/confirmacao-login";
import {
  COOKIE_EMAIL_LOGIN,
  MENSAGEM_CODIGO_FORMATO,
  MENSAGEM_CODIGO_INDISPONIVEL,
  MENSAGEM_EMAIL_VAZIO,
  classificarErroCodigo,
  classificarErroEnvio,
  emailDoCookie,
  lerCodigo,
  loginComCodigo,
  mensagemErroCodigo,
} from "@/lib/login";
import { createClienteLogin } from "@/lib/supabase/server";
import { urlRetornoAuth } from "@/lib/url-retorno-auth";

export type EstadoCodigo = { erro: string } | undefined;

export async function enviarLink(formData: FormData) {
  const cookieStore = await cookies();
  const emailForm = String(formData.get("email") ?? "").trim();
  const email = emailForm || emailDoCookie(cookieStore.get(COOKIE_EMAIL_LOGIN)?.value);
  if (!email) redirect("/login?erro=email");

  const supabase = await createClienteLogin();
  const { error } = await supabase.signInWithOtp({
    email,
    options: {
      emailRedirectTo: urlRetornoAuth(),
    },
  });

  if (error) {
    const falha = classificarErroEnvio(error);
    // A espera de ~60 s significa que o link anterior já saiu: trata como enviado.
    if (falha === "espera") {
      await gravarConfirmacao(email);
      revalidatePath("/login");
      redirect("/login?enviado=1");
    }
    if (falha === "limite") redirect("/login?erro=limite");
    redirect("/login?erro=envio");
  }

  await gravarConfirmacao(email);
  revalidatePath("/login");
  redirect("/login?enviado=1");
}

// O código não depende do navegador que fez o pedido, ao contrário do link (PKCE).
export async function entrarComCodigo(_: EstadoCodigo, formData: FormData): Promise<EstadoCodigo> {
  if (!loginComCodigo()) return { erro: MENSAGEM_CODIGO_INDISPONIVEL };

  const email = emailDoCookie(String(formData.get("email") ?? ""));
  if (!email) return { erro: MENSAGEM_EMAIL_VAZIO };

  // Código incompleto nem vai ao Supabase: as verificações têm limite por endereço IP,
  // e a chamada sai do servidor, com o mesmo IP para vários vendedores.
  const token = lerCodigo(String(formData.get("codigo") ?? ""));
  if (!token) return { erro: MENSAGEM_CODIGO_FORMATO };

  const supabase = await createClienteLogin();
  const { error } = await supabase.verifyOtp({ email, token, type: "email" });
  if (error) {
    const enviadoEm = Number(formData.get("enviado_em") ?? 0);
    return { erro: mensagemErroCodigo(classificarErroCodigo(error, enviadoEm)) };
  }

  await limparConfirmacao();
  revalidatePath("/", "layout");
  redirect("/painel");
}

export async function usarOutroEmail() {
  await limparConfirmacao();
  redirect("/login");
}
