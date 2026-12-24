import { cookies } from "next/headers";
import { COOKIE_EMAIL_LOGIN, COOKIE_REENVIO_LOGIN, opcoesCookieLogin } from "@/lib/login";

const UMA_HORA = 60 * 60;

/** Guarda para quem o e-mail de acesso foi enviado, e quando, para a tela de confirmação. */
export async function gravarConfirmacao(email: string) {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_EMAIL_LOGIN, email, opcoesCookieLogin(UMA_HORA));
  cookieStore.set(COOKIE_REENVIO_LOGIN, String(Date.now()), opcoesCookieLogin(UMA_HORA));
}

/** Esquece o e-mail ao entrar, ao sair e ao trocar de e-mail. */
export async function limparConfirmacao() {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_EMAIL_LOGIN, "", opcoesCookieLogin(0));
  cookieStore.set(COOKIE_REENVIO_LOGIN, "", opcoesCookieLogin(0));
}
