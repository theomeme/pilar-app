import { cookies } from "next/headers";
import Image from "next/image";
import caixas from "@/assets/caixas-login.png";
import { campo, titulo } from "@/components/estilos";
import { IconeCadeado, IconeEmail } from "@/components/icones";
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
    <div className="flex min-h-dvh flex-col lg:grid lg:grid-cols-2">
      <aside className="relative flex flex-col overflow-hidden bg-painel px-6 py-8 text-white sm:px-10 lg:min-h-dvh lg:px-14 lg:py-12">
        <Marca clara />
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-8 lg:py-0">
          <Image
            src={caixas}
            alt=""
            priority
            className="mx-auto h-auto w-full max-w-[22rem] lg:max-w-[26rem]"
          />
          <h2 className="mt-8 text-4xl leading-tight font-bold tracking-tight lg:text-[2.75rem]">
            Estoque em
            <br />
            vários canais
          </h2>
          <p className="mt-4 max-w-sm text-base leading-relaxed text-white/80">
            Vincule os anúncios do Mercado Livre e do Enjoei e evite vender a mesma peça duas vezes.
          </p>
        </div>
      </aside>
      <main className="flex flex-1 flex-col justify-center bg-superficie px-6 py-10 lg:px-16">
        <div className="mx-auto w-full max-w-[24rem]">
          {mostrarConfirmacao ? (
            <>
              <div className="mb-6 inline-flex size-12 items-center justify-center rounded-full bg-[#e8f1f8] text-primaria dark:bg-nevoa">
                <IconeEmail className="size-6" />
              </div>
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
              <div className="mb-6 inline-flex size-12 items-center justify-center rounded-full bg-[#e8f1f8] text-primaria dark:bg-nevoa">
                <IconeEmail className="size-6" />
              </div>
              <h1 className={titulo}>Entrar no Pilar</h1>
              <p className="mt-3 text-suave">O Pilar vai enviar um link para o seu e-mail.</p>
              {mensagemErro && (
                <p id="email-erro" role="alert" className="mt-5 rounded-lg bg-[#fdecee] px-3 py-2 text-sm text-erro dark:bg-nevoa">
                  {mensagemErro}
                </p>
              )}
              <form action={enviarLink} className="mt-8 flex flex-col">
                <div className="relative">
                  <input
                    id="email"
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="voce@exemplo.com"
                    aria-describedby={mensagemErro ? "email-erro email-ajuda" : "email-ajuda"}
                    className={`${campo} pt-5 pb-2`}
                  />
                  <label
                    htmlFor="email"
                    className="pointer-events-none absolute top-1.5 left-3 text-xs font-medium text-primaria"
                  >
                    E-mail
                  </label>
                </div>
                <BotaoEnviarLink />
                <p id="email-ajuda" className="mt-4 flex items-center justify-center gap-2 text-sm text-suave">
                  <IconeCadeado className="size-4" />
                  Use o link para entrar sem senha.
                </p>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
