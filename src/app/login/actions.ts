"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  COOKIE_EMAIL_LOGIN,
  COOKIE_REENVIO_LOGIN,
  classificarErroEnvio,
  emailDoCookie,
  opcoesCookieLogin,
} from "@/lib/login";
import { createClient } from "@/lib/supabase/server";
import { urlRetornoAuth } from "@/lib/url-retorno-auth";

const UMA_HORA = 60 * 60;

async function gravarConfirmacao(email: string) {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_EMAIL_LOGIN, email, opcoesCookieLogin(UMA_HORA));
  cookieStore.set(COOKIE_REENVIO_LOGIN, String(Date.now()), opcoesCookieLogin(UMA_HORA));
}

async function limparConfirmacao() {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_EMAIL_LOGIN, "", opcoesCookieLogin(0));
  cookieStore.set(COOKIE_REENVIO_LOGIN, "", opcoesCookieLogin(0));
}

export async function enviarLink(formData: FormData) {
  const cookieStore = await cookies();
  const emailForm = String(formData.get("email") ?? "").trim();
  const email = emailForm || emailDoCookie(cookieStore.get(COOKIE_EMAIL_LOGIN)?.value);
  if (!email) redirect("/login?erro=email");

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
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

export async function usarOutroEmail() {
  await limparConfirmacao();
  redirect("/login");
}
