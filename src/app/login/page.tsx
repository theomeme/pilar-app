import { cookies } from "next/headers";
import { campo } from "@/components/estilos";
import {
  COOKIE_EMAIL_LOGIN,
  COOKIE_REENVIO_LOGIN,
  emailDoCookie,
  mensagemErroLogin,
  segundosParaReenvio,
} from "@/lib/login";
import { enviarLink, usarOutroEmail } from "./actions";
import { BotaoEnviarLink } from "./botao-enviar";
import { ConfirmacaoLogin } from "./confirmacao-login";

export const metadata = { title: "Entrar · Pilar" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ enviado?: string; erro?: string }>;
}) {
  const { enviado, erro } = await searchParams;
  const cookieStore = await cookies();
  const email = emailDoCookie(cookieStore.get(COOKIE_EMAIL_LOGIN)?.value);
  const enviadoEm = Number(cookieStore.get(COOKIE_REENVIO_LOGIN)?.value ?? 0);
  const mostrarConfirmacao = enviado === "1" && Boolean(email);
  const mensagemErro = mostrarConfirmacao ? null : mensagemErroLogin(erro);

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4">
      <h1 className="text-3xl font-semibold tracking-tight">Pilar</h1>
      <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-400">
        Nunca venda a mesma peça duas vezes.
      </p>

      {mostrarConfirmacao ? (
        <ConfirmacaoLogin
          email={email}
          segundosIniciais={segundosParaReenvio(enviadoEm)}
          reenviar={enviarLink}
          usarOutroEmail={usarOutroEmail}
        />
      ) : (
        <>
          {mensagemErro && (
            <p className="mt-8 text-sm text-red-600 dark:text-red-400">{mensagemErro}</p>
          )}
          <form action={enviarLink} className={`${mensagemErro ? "mt-4" : "mt-8"} flex flex-col gap-3`}>
            <label htmlFor="email" className="text-sm font-medium">
              E-mail
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              placeholder="voce@exemplo.com"
              className={campo}
            />
            <BotaoEnviarLink />
          </form>
        </>
      )}
    </main>
  );
}
