import { LockKeyhole, Mail } from "lucide-react";
import { cookies } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { botaoSecundario, botaoTexto } from "@/components/estilos";
import { Marca } from "@/components/marca";
import {
  COOKIE_EMAIL_LOGIN,
  COOKIE_REENVIO_LOGIN,
  emailDoCookie,
  loginComCodigo,
  mensagemErroLogin,
  segundosParaReenvio,
} from "@/lib/login";
import { destinoPausa, urlLoginPausa } from "@/lib/destino-pausa";
import { createClient } from "@/lib/supabase/server";
import { entrarComCodigo, enviarLink, usarOutroEmail } from "./actions";
import { BotaoEnviarLink } from "./botao-enviar";
import { ConfirmacaoLogin } from "./confirmacao-login";
import { FormCodigo } from "./form-codigo";

export const metadata = { title: "Entrar · Pilar" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ enviado?: string; codigo?: string; erro?: string; voltar?: string }>;
}) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { enviado, codigo, erro, voltar } = await searchParams;
  const destino = destinoPausa(voltar);
  if (user) redirect(destino ?? "/painel");
  const cookieStore = await cookies();
  const email = emailDoCookie(cookieStore.get(COOKIE_EMAIL_LOGIN)?.value);
  const enviadoEm = Number(cookieStore.get(COOKIE_REENVIO_LOGIN)?.value ?? 0);
  const comCodigo = loginComCodigo();
  if (codigo === "1" && !comCodigo) redirect(urlLoginPausa(destino));

  const mostrarConfirmacao = enviado === "1" && Boolean(email);
  const mensagemErro = mostrarConfirmacao ? null : mensagemErroLogin(erro);

  return (
    <div className="min-h-dvh bg-superficie lg:grid lg:grid-cols-[43fr_47fr]">
      <div className="flex flex-col bg-painel px-6 py-5 text-white lg:px-[clamp(2rem,5vw,4.5rem)] lg:pt-[clamp(2rem,6dvh,4rem)] lg:pb-14">
        <Marca />
        <div className="my-auto hidden flex-col py-12 lg:flex">
          <Image
            src="/figma/armazem.svg"
            width={554}
            height={393}
            alt=""
            priority
            unoptimized
            className="mx-auto h-auto max-h-[40dvh] w-full object-contain"
          />
          <p className="mt-[clamp(2rem,8dvh,5.25rem)] text-[clamp(2rem,3.33vw,3rem)] leading-tight">
            Estoque em<br /><strong>vários canais</strong>
          </p>
          <p className="mt-5 max-w-[43ch] text-base leading-relaxed text-[#d7e7f8] lg:text-lg">
            Vincule os anúncios do Mercado Livre e do Enjoei e evite vender a mesma peça duas vezes.
          </p>
        </div>
      </div>
      <main className="grid min-h-[calc(100dvh-72px)] place-items-center px-6 py-10 lg:min-h-dvh lg:px-12">
        <div className="w-full max-w-[444px] pb-4">
          <span className="mb-6 grid size-14 place-items-center rounded-full bg-nevoa text-destaque md:size-16" aria-hidden="true">
            <Mail size={27} />
          </span>
          {mostrarConfirmacao ? (
            <>
              <h1 className="text-3xl leading-tight font-bold md:text-[42px]">Confira seu e-mail</h1>
              <ConfirmacaoLogin
                email={email}
                destino={destino}
                enviadoEm={enviadoEm}
                segundosIniciais={segundosParaReenvio(enviadoEm)}
                comCodigo={comCodigo}
                entrar={entrarComCodigo}
                reenviar={enviarLink}
                usarOutroEmail={usarOutroEmail}
              />
            </>
          ) : codigo === "1" ? (
            <>
              <h1 className="text-3xl leading-tight font-bold md:text-[42px]">Entrar com código</h1>
              <p className="mt-3 mb-10 text-sm leading-relaxed text-suave md:text-base">
                Informe o e-mail em que você recebeu o código.
              </p>
              <FormCodigo entrar={entrarComCodigo} destino={destino} />
              <Link href={urlLoginPausa(destino)} className={`${botaoSecundario} mt-3 w-full`}>Pedir outro e-mail</Link>
            </>
          ) : (
            <>
              <h1 className="text-3xl leading-tight font-bold md:text-[42px]">Entrar no Pilar</h1>
              <p className="mt-3 text-sm leading-relaxed text-suave md:text-base">O Pilar vai enviar um link para o seu e-mail.</p>
              <form action={enviarLink} className="mt-10 flex flex-col gap-5">
                {destino && <input type="hidden" name="voltar" value={destino} />}
                <label className="campo-contornado">
                  <span>E-mail</span>
                  <input
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="voce@exemplo.com"
                    aria-describedby={mensagemErro ? "email-erro email-ajuda" : "email-ajuda"}
                  />
                </label>
                {mensagemErro && (
                  <p id="email-erro" role="alert" className="text-sm text-erro">{mensagemErro}</p>
                )}
                <BotaoEnviarLink />
                <p id="email-ajuda" className="mt-1 flex items-center justify-center gap-2 text-center text-xs text-suave md:text-sm">
                  <LockKeyhole size={15} aria-hidden="true" />
                  Use o link para entrar sem senha.
                </p>
              </form>
              {comCodigo ? (
                <Link href={urlLoginPausa(destino, { codigo: "1" })} className={`${botaoTexto} mt-3 w-full`}>Já tenho um código</Link>
              ) : null}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
