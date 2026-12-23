import { cookies } from "next/headers";
import Image from "next/image";
import arco from "@/assets/arco.jpg";
import { campo, titulo } from "@/components/estilos";
import { Marca } from "@/components/marca";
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
    <div className="flex min-h-dvh flex-col lg:grid lg:grid-cols-[minmax(28rem,2fr)_3fr]">
      <div className="relative h-52 shrink-0 sm:h-72 lg:order-last lg:h-auto">
        <Image
          src={arco}
          alt=""
          fill
          priority
          sizes="(min-width: 1024px) 60vw, 100vw"
          className="object-cover object-[72%_60%] lg:object-[74%_50%] dark:brightness-[.54] dark:saturate-[1.4]"
        />
      </div>
      <main className="flex flex-1 flex-col px-6 py-8 lg:px-12">
        <div className="mx-auto w-full max-w-[23rem]">
          <Marca />
        </div>
        <div className="mx-auto w-full max-w-[23rem] py-10 lg:my-auto">
          {mostrarConfirmacao ? (
            <>
              <h1 className={titulo}>Confira seu e-mail</h1>
              <ConfirmacaoLogin
                email={email}
                segundosIniciais={segundosParaReenvio(enviadoEm)}
                reenviar={enviarLink}
                usarOutroEmail={usarOutroEmail}
              />
            </>
          ) : (
            <>
              <h1 className={titulo}>Entre na sua conta</h1>
              <p className="mt-3 text-suave">Nunca venda a mesma peça duas vezes.</p>
              <form action={enviarLink} className="mt-8 flex flex-col">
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
                  aria-describedby={mensagemErro ? "email-erro email-ajuda" : "email-ajuda"}
                  className={`mt-2 ${campo}`}
                />
                {mensagemErro && (
                  <p id="email-erro" role="alert" className="mt-2 text-sm text-erro">
                    {mensagemErro}
                  </p>
                )}
                <p id="email-ajuda" className="mt-2 mb-6 text-sm text-suave">
                  Você entra pelo link que enviamos, sem senha.
                </p>
                <BotaoEnviarLink />
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
